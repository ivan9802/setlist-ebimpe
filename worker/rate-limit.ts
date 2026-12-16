// Limite de débit par adresse IP (audit de sécurité du 02/12, points 1 et 3), avec les limiteurs
// de Cloudflare ([[ratelimits]] dans wrangler.toml). Compteurs tenus par Cloudflare, par point de
// présence et approximatifs : un frein contre les scripts, pas un quota exact. L'adresse sert de
// clé de comptage et n'est ni journalisée ni transmise à la base (RGPD, journaux sans IP).
import type { Env } from './env.ts'
import { AppError } from './errors.ts'

export type LimiterName = 'SUBMIT_LIMITER' | 'SHARE_LIMITER' | 'VOTE_LIMITER'

export async function assertRateLimit(
  request: Request,
  env: Env,
  name: LimiterName,
): Promise<void> {
  const limiter = env[name]
  // Absent en local, dans les tests et sur un Worker déployé sans la liaison : pas de limite.
  if (!limiter) return
  const key = request.headers.get('cf-connecting-ip') ?? 'sans-ip'
  let success: boolean
  try {
    ;({ success } = await limiter.limit({ key }))
  } catch {
    // Panne du limiteur : on laisse passer. Turnstile et la base restent les vrais remparts.
    return
  }
  if (!success) throw new AppError('rate_limited')
}
