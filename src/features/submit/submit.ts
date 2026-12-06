// Envoi d'une set-list (architecture §8.1, UC-06, RG-VAL-01 à 08), sans React : construire la
// requête, la vérifier avec le schéma partagé, obtenir le jeton anti-robot, marquer la clé
// d'idempotence comme utilisée, puis poster. Chaque échec devient une ApiError traduisible ;
// le brouillon n'est jamais touché par un échec (RG-VAL-07).
import {
  PUBLIC_CODE_PATTERN,
  type Duo,
  type SubmitRequest,
  type SubmitResponse,
} from '../../../shared/api-types.ts'
import { COMPOSE_DURATION_MAX_S } from '../../../shared/constants.ts'
import { nicknameIssue, normalizeNickname } from '../../../shared/nickname.ts'
import { SubmissionSchema } from '../../../shared/schemas.ts'
import type { ApiError, Result } from '../../lib/api.ts'

/**
 * Ce que l'envoi lit du brouillon. Une feature n'importe pas une autre (architecture §9) :
 * la page passe le brouillon de features/draft, qui a cette forme.
 */
export type DraftContent = {
  trackIds: readonly number[]
  guestIds: readonly number[]
  /** ADR-012 ; absent ou vide : aucun duo, la requête est celle d'avant le sprint G5. */
  duos?: readonly Duo[] | undefined
  nickname: string
  idempotencyKey: string
  startedAt: number
}

/** Un envoi attend plus longtemps qu'une lecture : Turnstile, Worker puis base (OT-3). */
export const SUBMIT_TIMEOUT_MS = 15_000

/** Jeton fictif utilisé pour valider le reste de la requête avant de solliciter Turnstile. */
const TOKEN_PLACEHOLDER = 'pending'

/** D-2 : secondes depuis l'entrée dans /composer ; la base arrondit et plafonne. */
export function composeDuration(startedAt: number, now: number): number | null {
  if (startedAt <= 0 || now < startedAt) return null
  return Math.min(Math.round((now - startedAt) / 1000), COMPOSE_DURATION_MAX_S)
}

export type RequestOptions = {
  noticeVersion: string
  website: string
  now: number
  /** Défi affiché (ADR-011) ; null : la base rattache au défi actif s'il y en a un. */
  challengeId: number | null
}

export function buildRequest(
  draft: DraftContent,
  { noticeVersion, website, now, challengeId }: RequestOptions,
  turnstileToken: string,
): SubmitRequest {
  return {
    // Le pseudo part nettoyé : la base reçoit la forme que le fan a vue validée.
    nickname: normalizeNickname(draft.nickname),
    trackIds: [...draft.trackIds],
    guestIds: [...draft.guestIds],
    noticeVersion,
    idempotencyKey: draft.idempotencyKey,
    composeDurationS: composeDuration(draft.startedAt, now),
    turnstileToken,
    website,
    challengeId,
    // Seulement les duos d'un guest encore choisi, dans l'ordre des guests.
    ...duosOf(draft),
  }
}

function duosOf(draft: DraftContent): { duos?: Duo[] } {
  const duos = draft.guestIds.flatMap((guestId) => {
    const duo = draft.duos?.find((d) => d.guestId === guestId)
    return duo && draft.trackIds.includes(duo.trackId) ? [{ guestId, trackId: duo.trackId }] : []
  })
  return duos.length > 0 ? { duos } : {}
}

/** Ce que le navigateur sait refuser avant l'envoi, traduit dans le vocabulaire du serveur. */
export function localRejection(request: SubmitRequest): ApiError | null {
  const parsed = SubmissionSchema.safeParse(request)
  if (parsed.success) return null
  const fields = new Set(parsed.error.issues.map((issue) => issue.path[0]))
  // Champ piège rempli : un robot, ou un remplissage automatique ; même réponse que le Worker.
  if (fields.has('website')) return { code: 'verification', status: null }
  const issue = nicknameIssue(request.nickname)
  return {
    code: 'validation',
    status: null,
    ...(issue ? { fields: { nickname: issue } } : {}),
  }
}

export type SendDeps = {
  draft: DraftContent
  noticeVersion: string
  website: string
  challengeId: number | null
  now: () => number
  /** Jeton Turnstile neuf ; une erreur vaut un échec de vérification. */
  getToken: () => Promise<string>
  /** Appelé juste avant le POST : la clé a peut-être été enregistrée (Draft.keyUsed). */
  markKeyUsed: () => void
  post: (body: SubmitRequest) => Promise<Result<SubmitResponse>>
}

export async function sendSubmission(deps: SendDeps): Promise<Result<SubmitResponse>> {
  const options: RequestOptions = {
    noticeVersion: deps.noticeVersion,
    website: deps.website,
    now: deps.now(),
    challengeId: deps.challengeId,
  }
  const rejected = localRejection(buildRequest(deps.draft, options, TOKEN_PLACEHOLDER))
  if (rejected) return { ok: false, error: rejected }

  let token: string
  try {
    token = await deps.getToken()
  } catch {
    return { ok: false, error: { code: 'verification', status: null } }
  }

  deps.markKeyUsed()
  const result = await deps.post(buildRequest(deps.draft, options, token))
  if (result.ok && !PUBLIC_CODE_PATTERN.test(result.value?.code ?? '')) {
    return { ok: false, error: { code: 'internal', status: null } }
  }
  return result
}
