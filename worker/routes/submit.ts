// POST /api/submit (architecture §5.7.1 et §8.1, ADR-005) : seule écriture publique.
// Ordre : gardes (type, origine, débit par IP, taille, champ piège) → Turnstile → schéma Zod partagé →
// submit_playlist_v3 avec la clé secrète (ADR-012). La base revérifie toutes les règles (RG-VAL-01).
import type { SubmitResponse } from '../../shared/api-types.ts'
import type { ErrorField } from '../../shared/errors.ts'
import { nicknameIssue } from '../../shared/nickname.ts'
import { SubmissionSchema } from '../../shared/schemas.ts'
import { rpc } from '../db.ts'
import type { Env } from '../env.ts'
import { AppError } from '../errors.ts'
import { assertAllowedOrigin, assertJsonContentType, readBody } from '../guards.ts'
import { json } from '../http.ts'
import { assertRateLimit } from '../rate-limit.ts'
import { verifyTurnstile } from '../turnstile.ts'

type SubmitResult = { code: string; created: boolean }

export type SubmitOutcome = { response: Response; created: boolean }

const FIELDS: readonly ErrorField[] = ['nickname', 'trackIds', 'guestIds']

export function parseJson(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  } catch {
    // corps illisible : traité comme une requête invalide
  }
  throw new AppError('validation')
}

/** Noms d'hôte pour lesquels un jeton Turnstile est accepté. */
export function allowedHostnames(request: Request, env: Env): Set<string> {
  const hosts = new Set([new URL(request.url).hostname])
  for (const origin of (env.ALLOWED_ORIGINS ?? '').split(',')) {
    try {
      if (origin.trim()) hosts.add(new URL(origin.trim()).hostname)
    } catch {
      // origine mal écrite dans la configuration : ignorée
    }
  }
  return hosts
}

export async function submit(
  request: Request,
  env: Env,
  requestId: string,
): Promise<SubmitOutcome> {
  assertJsonContentType(request)
  assertAllowedOrigin(request, env)
  // Avant Turnstile : un script qui résout les défis ne dépasse pas la limite par adresse IP.
  await assertRateLimit(request, env, 'SUBMIT_LIMITER')
  const body = parseJson(await readBody(request))

  // Champ piège : un robot qui remplit tout le remplit aussi. Même réponse qu'un échec Turnstile.
  if (body.website !== '' && body.website !== undefined) throw new AppError('verification')

  const token = body.turnstileToken
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) {
    throw new AppError('verification')
  }
  if (!env.TURNSTILE_SECRET_KEY) {
    throw new AppError('unavailable', {}, { cause: new Error('turnstile_not_configured') })
  }
  await verifyTurnstile({
    token,
    secret: env.TURNSTILE_SECRET_KEY,
    hostnames: allowedHostnames(request, env),
  })

  const parsed = SubmissionSchema.safeParse(body)
  if (!parsed.success) {
    const fields: Partial<Record<ErrorField, string>> = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path[0]
      if (field === 'nickname') {
        fields.nickname =
          typeof body.nickname === 'string'
            ? (nicknameIssue(body.nickname) ?? 'invalid')
            : 'required'
      } else if (field === 'trackIds' || field === 'guestIds') {
        fields[field] = 'invalid'
      } else if (field === 'duos') {
        // Un duo incohérent porte sur les guests : même message pour le fan.
        fields.guestIds = 'invalid'
      }
    }
    const known = FIELDS.filter((field) => field in fields)
    throw new AppError('validation', known.length > 0 ? { fields } : {})
  }

  const submission = parsed.data
  // ADR-012 : la base reçoit un titre par guest, aligné sur guestIds (null sans duo). Aucun duo :
  // null, exactement comme la v2.
  const duoByGuest = new Map((submission.duos ?? []).map((d) => [d.guestId, d.trackId]))
  const duoTrackIds =
    duoByGuest.size > 0 ? submission.guestIds.map((g) => duoByGuest.get(g) ?? null) : null
  // ADR-011 : la participation est rattachée au défi demandé (refusé s'il n'est plus actif) ou,
  // sans défi demandé, au défi actif s'il y en a un.
  const result = await rpc<SubmitResult>(env, 'submit_playlist_v3', {
    p_nickname: submission.nickname,
    p_track_ids: submission.trackIds,
    p_guest_ids: submission.guestIds,
    p_notice_version: submission.noticeVersion,
    p_idempotency_key: submission.idempotencyKey,
    p_compose_duration_s: submission.composeDurationS,
    p_challenge_id: submission.challengeId ?? null,
    p_duo_track_ids: duoTrackIds,
  })

  if (!result || typeof result.code !== 'string') {
    throw new AppError('internal', {}, { cause: new Error('db_unexpected_result') })
  }
  const payload: SubmitResponse = { code: result.code }
  // 201 pour une création, 200 pour une répétition idempotente (CA-12, CA-13).
  return {
    response: json(payload, result.created ? 201 : 200, { 'x-request-id': requestId }),
    created: result.created,
  }
}
