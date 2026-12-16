import type { Env } from './env.ts'
import { AppError, toResponse } from './errors.ts'
import { logRequest } from './log.ts'
import { health } from './routes/health.ts'
import { playlistOg } from './routes/playlist-og.ts'
import {
  challengeReadOf,
  challengeReadResponse,
  publicReadResponse,
  type PublicReadName,
} from './routes/public-read.ts'
import { share } from './routes/share.ts'
import { casting } from './routes/casting.ts'
import { submit } from './routes/submit.ts'
import { vote, voteChallengeId } from './routes/vote.ts'

type Route =
  | 'submit'
  | 'casting'
  | 'share'
  | 'vote'
  | PublicReadName
  | 'challenge-stats'
  | 'challenge-options'
  | 'unknown'

function routeOf(pathname: string): Route {
  if (pathname === '/api/submit') return 'submit'
  if (pathname === '/api/casting') return 'casting'
  if (pathname === '/api/share') return 'share'
  if (pathname === '/api/catalog') return 'catalog'
  if (pathname === '/api/stats') return 'stats'
  if (pathname === '/api/challenges') return 'challenges'
  const read = challengeReadOf(pathname)
  if (read) return read.name === 'stats' ? 'challenge-stats' : 'challenge-options'
  if (voteChallengeId(pathname) !== null) return 'vote'
  return 'unknown'
}

function methodNotAllowed(allow: string, requestId: string): Response {
  const response = toResponse(new AppError('not_found'), requestId, {
    allow,
    'x-request-id': requestId,
  })
  return new Response(response.body, { status: 405, headers: response.headers })
}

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
      const route = routeOf(pathname)
      try {
        if (
          route === 'catalog' ||
          route === 'stats' ||
          route === 'challenges' ||
          route === 'challenge-stats' ||
          route === 'challenge-options'
        ) {
          if (request.method !== 'GET') return methodNotAllowed('GET', requestId)
          const read = challengeReadOf(pathname)
          const { response, cache } =
            route === 'challenge-stats' || route === 'challenge-options'
              ? await challengeReadResponse(read ?? { name: 'stats', id: 0 }, env, requestId)
              : await publicReadResponse(route, env, requestId)
          // Les lectures servies depuis la mémoire ne sont pas journalisées : à plusieurs centaines
          // par seconde, elles épuiseraient le quota de Workers Logs sans rien apprendre.
          if (cache !== 'hit') {
            logRequest({
              requestId,
              method: request.method,
              route,
              status: response.status,
              durationMs: Date.now() - started,
              cache,
            })
          }
          return response
        }
        if (route === 'submit') {
          if (request.method !== 'POST') return methodNotAllowed('POST', requestId)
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
        if (route === 'casting') {
          if (request.method !== 'POST') return methodNotAllowed('POST', requestId)
          const { response, created } = await casting(request, env, requestId)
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
        if (route === 'vote') {
          if (request.method !== 'POST') return methodNotAllowed('POST', requestId)
          const { response, created } = await vote(
            request,
            env,
            requestId,
            voteChallengeId(pathname) ?? 0,
          )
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
        if (route === 'share') {
          if (request.method !== 'POST') return methodNotAllowed('POST', requestId)
          // Les partages réussis ne sont pas journalisés (volume) ; les refus et pannes, si.
          return await share(request, env, requestId)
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
