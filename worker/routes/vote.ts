// POST /api/challenges/:id/responses (ADR-014, ADR-016, ADR-018, docs/api/defis-votes.md §2) : une
// participation à un vote, d'un ou plusieurs choix. Même enchaînement que /api/submit : gardes
// (type, origine, débit par IP, taille, champ piège) → Turnstile (action « vote ») → schéma Zod →
// submit_challenge_response_v2 avec la clé secrète. La base vérifie le défi, ses bornes et les
// options dans une transaction (DEF-25).
import type { VoteResponse } from '../../shared/api-types.ts'
import { VoteSchema, voteOptionIds } from '../../shared/schemas.ts'
import { rpc } from '../db.ts'
import type { Env } from '../env.ts'
import { AppError } from '../errors.ts'
import { assertAllowedOrigin, assertJsonContentType, readBody } from '../guards.ts'
import { json } from '../http.ts'
import { assertRateLimit } from '../rate-limit.ts'
import { TURNSTILE_VOTE_ACTION, verifyTurnstile } from '../turnstile.ts'
import { allowedHostnames, parseJson, type SubmitOutcome } from './submit.ts'

/** `/api/challenges/:id/responses` → identifiant du défi, ou null. */
export function voteChallengeId(pathname: string): number | null {
  const match = /^\/api\/challenges\/([1-9][0-9]{0,4})\/responses$/.exec(pathname)
  return match ? Number(match[1]) : null
}

export async function vote(
  request: Request,
  env: Env,
  requestId: string,
  challengeId: number,
): Promise<SubmitOutcome> {
  assertJsonContentType(request)
  assertAllowedOrigin(request, env)
  await assertRateLimit(request, env, 'VOTE_LIMITER')
  const body = parseJson(await readBody(request))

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
    action: TURNSTILE_VOTE_ACTION,
  })

  const parsed = VoteSchema.safeParse(body)
  if (!parsed.success) {
    const onOption = parsed.error.issues.some(
      (issue) => issue.path[0] === 'optionIds' || issue.path[0] === 'optionId',
    )
    throw new AppError(
      'validation',
      onOption ? { fields: { optionIds: 'invalid', optionId: 'invalid' } } : {},
    )
  }

  const result = await rpc<{ optionIds: number[]; created: boolean }>(
    env,
    'submit_challenge_response_v2',
    {
      p_challenge_id: challengeId,
      p_option_ids: voteOptionIds(parsed.data),
      p_idempotency_key: parsed.data.idempotencyKey,
    },
  )
  const optionIds = result?.optionIds
  if (
    !Array.isArray(optionIds) ||
    optionIds.length === 0 ||
    !optionIds.every(Number.isInteger) ||
    typeof result?.created !== 'boolean'
  ) {
    throw new AppError('internal', {}, { cause: new Error('db_unexpected_result') })
  }
  const payload: VoteResponse = { optionIds, optionId: optionIds[0] as number }
  // 201 pour un nouveau vote, 200 pour une répétition de la même clé (ADR-016).
  return {
    response: json(payload, result.created ? 201 : 200, { 'x-request-id': requestId }),
    created: result.created,
  }
}
