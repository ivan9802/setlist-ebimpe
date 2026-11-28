import type { Env } from './env.ts'
import { AppError, toResponse } from './errors.ts'
import { logRequest } from './log.ts'
import { health } from './routes/health.ts'
import { playlistOg } from './routes/playlist-og.ts'
import { submit } from './routes/submit.ts'

/** Identifiant de corrélation : celui de Cloudflare (cf-ray) en production, sinon un UUID. */
function requestIdOf(request: Request): string {
  return request.headers.get('cf-ray') ?? crypto.randomUUID()
}

function causeOf(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined
  const cause: unknown = error.cause
  if (cause instanceof Error)
    return cause.name === 'TimeoutError' ? 'timeout' : cause.message.slice(0, 80)
  return undefined
}

function causeField(error: unknown): { cause?: string } {
  const cause = causeOf(error)
  return cause ? { cause } : {}
}

// Le Worker ne s'exécute que sur /api/* et /t/* (run_worker_first). Le reste est servi en statique.
export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (pathname === '/api/health' && request.method === 'GET') {
      return health(env)
    }

    if (pathname.startsWith('/api/')) {
      const started = Date.now()
      const requestId = requestIdOf(request)
      const route = pathname === '/api/submit' ? 'submit' : 'unknown'
      try {
        if (route === 'submit') {
          if (request.method !== 'POST') {
            const response = toResponse(new AppError('not_found'), requestId, {
              allow: 'POST',
              'x-request-id': requestId,
            })
            return new Response(response.body, { status: 405, headers: response.headers })
          }
          const { response, created } = await submit(request, env, requestId)
          logRequest({
            requestId,
            method: request.method,
            route,
            status: response.status,
            durationMs: Date.now() - started,
            created,
          })
          return response
        }
        throw new AppError('not_found')
      } catch (error) {
        const appError =
          error instanceof AppError ? error : new AppError('internal', {}, { cause: error })
        const response = toResponse(appError, requestId, { 'x-request-id': requestId })
        logRequest({
          requestId,
          method: request.method,
          route,
          status: response.status,
          durationMs: Date.now() - started,
          code: appError.code,
          ...causeField(appError),
        })
        return response
      }
    }

    // /t/:code : page de la SPA avec les balises d'aperçu (Open Graph) de la set-list.
    if (pathname.startsWith('/t/') && (request.method === 'GET' || request.method === 'HEAD')) {
      return playlistOg(request, env, ctx)
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
