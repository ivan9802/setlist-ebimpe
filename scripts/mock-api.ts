// Serveur de données fictives pour `npm run dev:mock` : le front avance sans Supabase, avec les
// mêmes contrats que la vraie API (shared/api-types.ts) et les données de tests/fixtures.
// Actif seulement en développement (`vite --mode mock`), jamais dans un build.
// HUTE_MOCK_ENVOI force un refus de /api/submit (maquette 05b) : bloque, verification, inactif,
// clos, notice, indisponible. Un pseudo qui contient « officiel » est refusé comme par la base.
import { randomInt } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import type { PublicPlaylist, SubmitRequest } from '../shared/api-types.ts'
import type { ApiErrorBody, ErrorCode } from '../shared/errors.ts'
import { HTTP_STATUS } from '../shared/errors.ts'
import { nicknameIssue } from '../shared/nickname.ts'
import { CastingSchema, SubmissionSchema } from '../shared/schemas.ts'
import { catalogClosed, catalogWithoutGuests, makeCatalog } from '../tests/fixtures/catalog.ts'
import {
  FIXTURE_CODE,
  publicPlaylist,
  statsBelowThreshold,
  statsFull,
} from '../tests/fixtures/stats.ts'
import { FakeSupabase } from '../tests/fixtures/admin.ts'
import {
  challengeStatsFull,
  challengesActive,
  challengesWithVotes,
  duelOptions,
  duelStatsFull,
  entranceOptions,
  entranceStatsWaiting,
} from '../tests/fixtures/challenges-public.ts'
import { FAKE_TURNSTILE_SCRIPT } from '../tests/fixtures/turnstile.ts'

export const MOCK_PREFIX = '/__mock__'

/** Scénarios choisis par la variable HUTE_MOCK. */
const SCENARIOS = {
  complet: { catalog: makeCatalog, stats: statsFull },
  attente: { catalog: makeCatalog, stats: statsBelowThreshold },
  clos: { catalog: catalogClosed, stats: statsFull },
  'sans-guests': { catalog: catalogWithoutGuests, stats: statsFull },
} as const

type Scenario = keyof typeof SCENARIOS

/** Refus forcés de /api/submit, et l'erreur que le Worker renverrait. */
const FORCED: Record<string, Omit<ApiErrorBody['error'], 'requestId'>> = {
  bloque: { code: 'nickname_blocked' },
  verification: { code: 'verification' },
  inactif: { code: 'inactive_items', items: { trackIds: [1] } },
  clos: { code: 'closed' },
  notice: { code: 'notice_outdated' },
  indisponible: { code: 'unavailable' },
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const publicCode = () => Array.from({ length: 10 }, () => CROCKFORD[randomInt(32)]).join('')

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (chunk: Buffer) => (raw += chunk.toString()))
    req.on('end', () => {
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {})
      } catch {
        resolve({})
      }
    })
  })
}

export function mockApi(): Plugin {
  const name = (process.env.HUTE_MOCK ?? 'complet') as Scenario
  const scenario = SCENARIOS[name] ?? SCENARIOS.complet
  const forced = FORCED[process.env.HUTE_MOCK_ENVOI ?? '']
  /** Idempotence (RG-VAL-03) : même clé, même code. */
  const codes = new Map<string, string>()
  /** Set-lists déposées pendant la session, relues par get_public_playlist (confirmation, /t/). */
  const deposits = new Map<string, SubmitRequest & { createdAt: string }>()
  const playlistOf = (code: string): PublicPlaylist | null => {
    if (code === FIXTURE_CODE) return publicPlaylist()
    const deposit = deposits.get(code)
    if (!deposit) return null
    const catalog = scenario.catalog()
    const project = (id: number | null) => catalog.projects.find((p) => p.id === id)?.name ?? null
    return {
      nickname: deposit.nickname,
      createdAt: deposit.createdAt,
      tracks: deposit.trackIds.flatMap((id, i) => {
        const track = catalog.tracks.find((tr) => tr.id === id)
        return track
          ? [
              {
                position: i + 1,
                title: track.title,
                projectName: project(track.projectId),
                featuredArtists: track.featuredArtists,
              },
            ]
          : []
      }),
      guests: deposit.guestIds.flatMap((id) => {
        const guest = catalog.guests.find((g) => g.id === id)
        return guest ? [{ name: guest.name }] : []
      }),
      challenge: challengeOf(deposit.challengeId ?? null),
    }
  }
  /** Défi d'une set-list déposée pendant la session (contrats-defis.md §3.4). */
  const challengeOf = (id: number | null) => {
    const { current, history } = challengesActive()
    const found = [current, ...history].find((c) => c?.id === id)
    return found ? { id: found.id, title: found.title } : null
  }

  return {
    name: 'hute-mock-api',
    apply: 'serve',
    // Turnstile factice : le vrai script n'est jamais chargé en mode maquette.
    transformIndexHtml: () => [
      { tag: 'script', children: FAKE_TURNSTILE_SCRIPT, injectTo: 'head' },
    ],
    configureServer(server) {
      // Espace /admin : faux Supabase (Auth, TOTP, tables). Comptes dans tests/fixtures/admin.ts.
      const admin = new FakeSupabase()
      server.middlewares.use(MOCK_PREFIX, (req: IncomingMessage, res: ServerResponse, next) => {
        const url = new URL(req.url ?? '/', 'http://mock')
        const publicRpc =
          /^\/rest\/v1\/rpc\/(get_catalog|get_stats|get_challenges|get_challenge_stats|get_challenge_options|get_public_playlist)$/
        if (publicRpc.test(url.pathname)) return next()
        void (async () => {
          const reply = admin.handle({
            method: req.method ?? 'GET',
            path: url.pathname,
            search: url.searchParams,
            headers: req.headers as Record<string, string | undefined>,
            body: req.method === 'GET' || req.method === 'DELETE' ? null : await readBody(req),
          })
          res.statusCode = reply.status
          for (const [key, value] of Object.entries(reply.headers ?? {})) res.setHeader(key, value)
          if (reply.body === undefined) return res.end()
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(reply.body))
        })()
      })
      // Comptage des partages (Worker, POST /api/share) : accepté sans rien retenir.
      server.middlewares.use('/api/share', (_req: IncomingMessage, res: ServerResponse) => {
        res.statusCode = 204
        res.end()
      })
      // Vote (ADR-014, ADR-018) : accepté, les choix envoyés reviennent ; même clé, même réponse en 200.
      const votes = new Map<string, number[]>()
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next) => {
        if (req.method !== 'POST' || !/^\/api\/challenges\/\d+\/responses$/.test(req.url ?? ''))
          return next()
        void (async () => {
          const body = await readBody(req)
          const key = String(body.idempotencyKey)
          const known = votes.get(key)
          const optionIds =
            known ??
            (Array.isArray(body.optionIds) ? body.optionIds.map(Number) : [Number(body.optionId)])
          votes.set(key, optionIds)
          res.statusCode = known === undefined ? 201 : 200
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ optionIds, optionId: optionIds[0] }))
        })()
      })
      // Casting sans set-list (DEF-36) : accepté ; même clé, 200. Aucun pseudo n'est attendu.
      const castings = new Set<string>()
      server.middlewares.use('/api/casting', (req: IncomingMessage, res: ServerResponse) => {
        void (async () => {
          const parsed = CastingSchema.safeParse(await readBody(req))
          res.setHeader('content-type', 'application/json')
          if (!parsed.success) {
            res.statusCode = 400
            return res.end(JSON.stringify({ error: { code: 'validation', requestId: 'mock' } }))
          }
          const known = castings.has(parsed.data.idempotencyKey)
          castings.add(parsed.data.idempotencyKey)
          res.statusCode = known ? 200 : 201
          res.end(JSON.stringify({ counted: true }))
        })()
      })
      server.middlewares.use('/api/submit', (req: IncomingMessage, res: ServerResponse) => {
        void (async () => {
          const body = await readBody(req)
          const fail = (error: Omit<ApiErrorBody['error'], 'requestId'>) => {
            res.statusCode = HTTP_STATUS[error.code as Exclude<ErrorCode, 'network'>]
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ error: { ...error, requestId: 'mock' } }))
          }
          // Une demi-seconde, pour voir le bouton « Envoi… ».
          await new Promise((resolve) => setTimeout(resolve, 500))
          if (scenario.catalog().campaign.isOpen === false) return fail({ code: 'closed' })
          if (forced) return fail(forced)
          const parsed = SubmissionSchema.safeParse(body)
          if (!parsed.success) {
            if (parsed.error.issues.some((i) => i.path[0] === 'website')) {
              return fail({ code: 'verification' })
            }
            const issue = nicknameIssue(String(body.nickname ?? ''))
            return fail({ code: 'validation', ...(issue ? { fields: { nickname: issue } } : {}) })
          }
          if (/officiel/i.test(parsed.data.nickname)) return fail({ code: 'nickname_blocked' })
          const known = codes.get(parsed.data.idempotencyKey)
          const code = known ?? publicCode()
          codes.set(parsed.data.idempotencyKey, code)
          if (!known) deposits.set(code, { ...parsed.data, createdAt: new Date().toISOString() })
          res.statusCode = known ? 200 : 201
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ code }))
        })()
      })
      server.middlewares.use(
        `${MOCK_PREFIX}/rest/v1/rpc`,
        (req: IncomingMessage, res: ServerResponse) => {
          void (async () => {
            const fn = (req.url ?? '').replace(/^\//, '').split('?')[0]
            const args = await readBody(req)
            const reply = (status: number, body: unknown) => {
              res.statusCode = status
              res.setHeader('content-type', 'application/json')
              res.end(body === undefined ? '' : JSON.stringify(body))
            }
            switch (fn) {
              case 'get_catalog':
                return reply(200, scenario.catalog())
              case 'get_stats':
                return reply(200, scenario.stats())
              // Un défi en cours, un à venir et un terminé (tests/fixtures/challenges-public.ts).
              case 'get_challenges':
                return reply(200, { ...challengesActive(), ...challengesWithVotes() })
              // Défis 1 (terminé) et 2 (en cours) ; les autres identifiants sont inconnus.
              case 'get_challenge_stats': {
                const id = Number(args.p_id)
                if (id === 4) return reply(200, duelStatsFull())
                if (id === 5) return reply(200, entranceStatsWaiting())
                return reply(200, id === 1 || id === 2 ? challengeStatsFull(id) : null)
              }
              // Votes 4 (duel) et 5 (chanson d'entrée).
              case 'get_challenge_options': {
                const id = Number(args.p_id)
                return reply(200, id === 4 ? duelOptions() : id === 5 ? entranceOptions() : null)
              }
              case 'get_public_playlist':
                return reply(200, playlistOf(String(args.p_code ?? '')))
              default:
                return reply(404, { code: 'PGRST202', message: 'fonction inconnue (mock)' })
            }
          })()
        },
      )
    },
  }
}
