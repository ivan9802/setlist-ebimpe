// POST /api/share (RG-PAR-03, audit de sécurité du 02/12) : comptage anonyme d'un partage.
// Passait par increment_share, ouverte à anon : n'importe quel script pouvait gonfler les
// compteurs sans limite. La fonction est désormais réservée à service_role et le Worker limite
// les appels par adresse IP. Réponse 204 sans corps ; le navigateur n'attend ni ne signale rien.
import type { ShareChannel } from '../../shared/api-types.ts'
import { rpc } from '../db.ts'
import type { Env } from '../env.ts'
import { AppError } from '../errors.ts'
import { assertAllowedOrigin, assertJsonContentType, readBody } from '../guards.ts'
import { assertRateLimit } from '../rate-limit.ts'

const CHANNELS: ReadonlySet<ShareChannel> = new Set(['whatsapp', 'native', 'download', 'copy'])
const MAX_SHARE_BODY_BYTES = 256

function channelOf(text: string): ShareChannel {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null && 'channel' in value) {
      const channel: unknown = value.channel
      if (typeof channel === 'string' && CHANNELS.has(channel as ShareChannel)) {
        return channel as ShareChannel
      }
    }
  } catch {
    // corps illisible : traité comme une requête invalide
  }
  throw new AppError('validation')
}

export async function share(request: Request, env: Env, requestId: string): Promise<Response> {
  assertJsonContentType(request)
  assertAllowedOrigin(request, env)
  await assertRateLimit(request, env, 'SHARE_LIMITER')
  const channel = channelOf(await readBody(request, MAX_SHARE_BODY_BYTES))
  await rpc<null>(env, 'increment_share', { p_channel: channel })
  return new Response(null, { status: 204, headers: { 'x-request-id': requestId } })
}
