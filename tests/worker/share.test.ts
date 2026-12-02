// POST /api/share (RG-PAR-03, audit de sécurité du 02/12) : comptage des partages par le Worker,
// limité par adresse IP. PostgREST est simulé : aucun appel réseau.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../worker/env.ts'
import worker from '../../worker/index.ts'

const ORIGIN = 'https://hute.test'
const SUPABASE = 'https://projet.supabase.test'

const baseEnv = {
  APP_VERSION: 'test',
  SUPABASE_URL: SUPABASE,
  ALLOWED_ORIGINS: '',
  SUPABASE_SECRET_KEY: 'sb_secret_cle_de_test',
  ASSETS: { fetch: async () => new Response('spa') },
} as unknown as Env

let calls: { url: string; init: RequestInit }[]
let dbStatus: number

beforeEach(() => {
  calls = []
  dbStatus = 204
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    calls.push({ url: String(input), init })
    return new Response(null, { status: dbStatus })
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function post(
  body: unknown,
  { env = baseEnv, headers = {} }: { env?: Env; headers?: Record<string, string> } = {},
) {
  return worker.fetch(
    new Request(`${ORIGIN}/api/share`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
  )
}

describe('POST /api/share', () => {
  it('compte le canal avec la clé secrète : 204 sans corps', async () => {
    const res = await post({ channel: 'whatsapp' })
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    const [call] = calls
    expect(call?.url).toBe(`${SUPABASE}/rest/v1/rpc/increment_share`)
    expect(new Headers(call?.init.headers).get('apikey')).toBe('sb_secret_cle_de_test')
    expect(JSON.parse(String(call?.init.body))).toEqual({ p_channel: 'whatsapp' })
  })

  it.each([{ channel: 'inconnu' }, {}, 'pas du json', ['copy']])(
    'refuse un corps invalide (%j) sans appeler la base',
    async (body) => {
      expect((await post(body)).status).toBe(400)
      expect(calls).toHaveLength(0)
    },
  )

  it('refuse une autre origine et un appel hors navigateur', async () => {
    expect(
      (await post({ channel: 'copy' }, { headers: { origin: 'https://ailleurs.test' } })).status,
    ).toBe(403)
    const noOrigin = await worker.fetch(
      new Request(`${ORIGIN}/api/share`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"channel":"copy"}',
      }),
      baseEnv,
    )
    expect(noOrigin.status).toBe(403)
    expect(calls).toHaveLength(0)
  })

  it('refuse GET (405)', async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/api/share`), baseEnv)
    expect(res.status).toBe(405)
  })

  it('au-delà de la limite par adresse IP : 429, rien n’est compté', async () => {
    const limit = vi.fn(async () => ({ success: false }))
    const env = { ...baseEnv, SHARE_LIMITER: { limit } } as unknown as Env
    const res = await post(
      { channel: 'copy' },
      { env, headers: { 'cf-connecting-ip': '198.51.100.4' } },
    )
    expect(res.status).toBe(429)
    expect(limit).toHaveBeenCalledWith({ key: '198.51.100.4' })
    expect(calls).toHaveLength(0)
  })
})
