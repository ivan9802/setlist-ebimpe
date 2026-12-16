// POST /api/casting (DEF-36) : un casting fait sans set-list, compté dans le top guests. Même
// enchaînement que /api/submit : gardes (type, origine, débit par IP, taille, champ piège) →
// Turnstile (action « casting ») → schéma Zod → submit_casting avec la clé secrète. La base
// revérifie la campagne, la limite de guests et les guests actifs. Ni pseudo ni donnée personnelle.
import type { CastingResponse } from '../../shared/api-types.ts'
import { CastingSchema } from '../../shared/schemas.ts'
import { rpc } from '../db.ts'
import type { Env } from '../env.ts'
import { AppError } from '../errors.ts'
import { assertAllowedOrigin, assertJsonContentType, readBody } from '../guards.ts'
import { json } from '../http.ts'
import { assertRateLimit } from '../rate-limit.ts'
import { TURNSTILE_CASTING_ACTION, verifyTurnstile } from '../turnstile.ts'
import { allowedHostnames, parseJson, type SubmitOutcome } from './submit.ts'

export async function casting(
  request: Request,
  env: Env,
  requestId: string,
): Promise<SubmitOutcome> {
  assertJsonContentType(request)
  assertAllowedOrigin(request, env)
  // Même limite par adresse IP que les set-lists : un casting est une participation.
  await assertRateLimit(request, env, 'SUBMIT_LIMITER')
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
    action: TURNSTILE_CASTING_ACTION,
  })

  const parsed = CastingSchema.safeParse(body)
  if (!parsed.success) {
    const onGuests = parsed.error.issues.some((issue) => issue.path[0] === 'guestIds')
    throw new AppError('validation', onGuests ? { fields: { guestIds: 'invalid' } } : {})
  }

  const result = await rpc<{ created: boolean }>(env, 'submit_casting', {
    p_guest_ids: parsed.data.guestIds,
    p_idempotency_key: parsed.data.idempotencyKey,
  })
  if (typeof result?.created !== 'boolean') {
    throw new AppError('internal', {}, { cause: new Error('db_unexpected_result') })
  }
  const payload: CastingResponse = { counted: true }
  return {
    response: json(payload, result.created ? 201 : 200, { 'x-request-id': requestId }),
    created: result.created,
  }
}
