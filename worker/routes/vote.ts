// POST /api/challenges/:id/responses (ADR-014, ADR-016, docs/api/defis-votes.md §2) : un vote à
// un duel de guests ou à une chanson d'entrée. Même enchaînement que /api/submit : gardes (type,
// origine, débit par IP, taille, champ piège) → Turnstile (action « vote ») → schéma Zod →
// submit_challenge_response avec la clé secrète. La base vérifie le défi et l'option.
import type { VoteResponse } from '../../shared/api-types.ts'
import { VoteSchema } from '../../shared/schemas.ts'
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
    const onOption = parsed.error.issues.some((issue) => issue.path[0] === 'optionId')
    throw new AppError('validation', onOption ? { fields: { optionId: 'invalid' } } : {})
  }

  const result = await rpc<{ optionId: number; created: boolean }>(
    env,
    'submit_challenge_response',
    {
      p_challenge_id: challengeId,
      p_option_id: parsed.data.optionId,
      p_idempotency_key: parsed.data.idempotencyKey,
    },
  )
  if (!result || !Number.isInteger(result.optionId) || typeof result.created !== 'boolean') {
    throw new AppError('internal', {}, { cause: new Error('db_unexpected_result') })
  }
  const payload: VoteResponse = { optionId: result.optionId }
  // 201 pour un nouveau vote, 200 pour une répétition de la même clé (ADR-016).
  return {
    response: json(payload, result.created ? 201 : 200, { 'x-request-id': requestId }),
    created: result.created,
  }
}
