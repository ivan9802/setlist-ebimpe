// GET /api/catalog et /api/stats : copie en mémoire du Worker, une relecture à la fois,
// dernière copie servie si la base est injoignable. PostgREST est simulé.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../worker/env.ts'
import worker from '../../worker/index.ts'
import {
  CATALOG_TTL_MS,
  STALE_MAX_MS,
  STATS_TTL_MS,
  publicRead,
  resetPublicReadCache,
} from '../../worker/routes/public-read.ts'

const ORIGIN = 'https://hute.test'
const SUPABASE = 'https://projet.supabase.test'

const env = {
  APP_VERSION: 'test',
  SUPABASE_URL: SUPABASE,
  ALLOWED_ORIGINS: '',
  SUPABASE_SECRET_KEY: 'sb_secret_cle_de_test',
  TURNSTILE_SECRET_KEY: 'x',
  ASSETS: { fetch: async () => new Response('statique') },
} as unknown as Env

let version: number
let dbFails: boolean
let dbCalls: string[]
let release: (() => void) | null

beforeEach(() => {
  resetPublicReadCache()
  version = 1
  dbFails = false
  dbCalls = []
  release = null
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input)
    if (!url.startsWith(SUPABASE)) throw new Error(`appel inattendu : ${url}`)
    const fn = url.split('/').pop() ?? ''
    dbCalls.push(fn)
    if (release === null && dbFails) return new Response(null, { status: 503 })
    if (release !== null) await new Promise<void>((resolve) => (release = resolve))
    return Response.json({ fn, version })
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const get = (path: string, method = 'GET') =>
  worker.fetch(new Request(`${ORIGIN}${path}`, { method }), env)

describe('GET /api/catalog et /api/stats', () => {
  it('GET /api/challenges lit get_challenges, puis sert sa copie (ADR-010)', async () => {
    await get('/api/challenges')
    const res = await get('/api/challenges')
    expect(await res.json()).toEqual({ fn: 'get_challenges', version: 1 })
    expect(res.headers.get('x-cache')).toBe('hit')
    expect(dbCalls).toEqual(['get_challenges'])
  })

  it('renvoie la lecture de la base en JSON, jamais mise en cache par le navigateur', async () => {
    const res = await get('/api/catalog')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ fn: 'get_catalog', version: 1 })
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-cache')).toBe('miss')
    expect(dbCalls).toEqual(['get_catalog'])
  })

  it('sert la copie en mémoire sans relire la base', async () => {
    await get('/api/stats')
    version = 2
    const res = await get('/api/stats')
    expect(await res.json()).toEqual({ fn: 'get_stats', version: 1 })
    expect(res.headers.get('x-cache')).toBe('hit')
    expect(dbCalls).toEqual(['get_stats'])
  })

  it('garde une copie par lecture', async () => {
    await get('/api/catalog')
    const res = await get('/api/stats')
    expect(await res.json()).toEqual({ fn: 'get_stats', version: 1 })
    expect(dbCalls).toEqual(['get_catalog', 'get_stats'])
  })

  it('refuse toute autre méthode que GET (405)', async () => {
    const res = await get('/api/catalog', 'POST')
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET')
    expect(dbCalls).toEqual([])
  })

  it('répond 503 normalisé si la base est injoignable et qu’aucune copie n’existe', async () => {
    dbFails = true
    const res = await get('/api/stats')
    expect(res.status).toBe(503)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('unavailable')
  })
})

describe('publicRead', () => {
  it('relit la base une fois la durée de validité passée', async () => {
    let t = 1_000_000
    const now = () => t
    await publicRead('stats', env, now)
    version = 2
    t += STATS_TTL_MS
    const { body, cache } = await publicRead('stats', env, now)
    expect(cache).toBe('miss')
    expect(JSON.parse(body)).toEqual({ fn: 'get_stats', version: 2 })
    expect(dbCalls).toEqual(['get_stats', 'get_stats'])
  })

  it('une seule relecture pour des requêtes simultanées', async () => {
    release = () => {}
    const reads = Array.from({ length: 50 }, () => publicRead('catalog', env))
    await vi.waitFor(() => expect(dbCalls).toHaveLength(1))
    release()
    const results = await Promise.all(reads)
    expect(dbCalls).toEqual(['get_catalog'])
    expect(new Set(results.map((r) => r.body)).size).toBe(1)
  })

  it('pendant une relecture, sert aussitôt la copie expirée', async () => {
    let t = 1_000_000
    const now = () => t
    await publicRead('catalog', env, now)
    t += CATALOG_TTL_MS
    version = 2
    release = () => {}
    const first = publicRead('catalog', env, now)
    await vi.waitFor(() => expect(dbCalls).toHaveLength(2))
    const second = await publicRead('catalog', env, now)
    expect(second.cache).toBe('stale')
    expect(JSON.parse(second.body)).toEqual({ fn: 'get_catalog', version: 1 })
    release()
    expect(JSON.parse((await first).body)).toEqual({ fn: 'get_catalog', version: 2 })
  })

  it('base injoignable : sert la dernière copie tant qu’elle a moins de STALE_MAX_MS', async () => {
    let t = 1_000_000
    const now = () => t
    await publicRead('stats', env, now)
    dbFails = true
    t += STALE_MAX_MS - 1
    const { body, cache } = await publicRead('stats', env, now)
    expect(cache).toBe('stale')
    expect(JSON.parse(body)).toEqual({ fn: 'get_stats', version: 1 })
    t += 1
    await expect(publicRead('stats', env, now)).rejects.toMatchObject({ code: 'unavailable' })
  })
})
