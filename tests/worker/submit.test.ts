// POST /api/submit (architecture §5.1, §5.5, §8.1, ADR-005, ADR-008).
// Turnstile (siteverify) et PostgREST sont simulés : aucun appel réseau.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../worker/env.ts'
import worker from '../../worker/index.ts'
import { MAX_BODY_BYTES } from '../../worker/guards.ts'
import { MAX_GUESTS, MAX_TRACKS, NICKNAME_MAX } from '../../shared/constants.ts'
import { COMPOSE_DURATION_ACCEPTED_MAX_S } from '../../shared/schemas.ts'
import { SITEVERIFY_URL } from '../../worker/turnstile.ts'

const ORIGIN = 'https://hute.test'
const SUPABASE = 'https://projet.supabase.test'

const baseEnv = {
  APP_VERSION: 'test',
  SUPABASE_URL: SUPABASE,
  ALLOWED_ORIGINS: 'https://himra-ultra.test',
  SUPABASE_SECRET_KEY: 'sb_secret_cle_de_test',
  TURNSTILE_SECRET_KEY: 'turnstile_secret_de_test',
  ASSETS: { fetch: async () => new Response('spa') },
} as unknown as Env

const validBody = () => ({
  nickname: 'Ultra Fan',
  trackIds: [3, 1, 2],
  guestIds: [4],
  noticeVersion: '1.0',
  idempotencyKey: '7f4c5f0e-3b8a-4c1d-9e2f-6a7b8c9d0e1f',
  composeDurationS: 62,
  turnstileToken: 'jeton-turnstile',
  website: '',
})

type Siteverify = { success: boolean; action?: string; hostname?: string }
type DbReply = { status: number; body: unknown }

let siteverify: Siteverify | Error
let db: DbReply | Error
let calls: { url: string; init: RequestInit }[]

beforeEach(() => {
  siteverify = { success: true, action: 'submit', hostname: 'hute.test' }
  db = { status: 200, body: { code: 'K7QM2XH9PA', created: true } }
  calls = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, init })
    if (url === SITEVERIFY_URL) {
      if (siteverify instanceof Error) throw siteverify
      return Response.json(siteverify)
    }
    if (url.startsWith(SUPABASE)) {
      if (db instanceof Error) throw db
      return new Response(JSON.stringify(db.body), { status: db.status })
    }
    throw new Error(`appel inattendu : ${url}`)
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
  {
    headers = {},
    env = baseEnv,
    raw,
  }: { headers?: Record<string, string>; env?: Env; raw?: BodyInit } = {},
) {
  return worker.fetch(
    new Request(`${ORIGIN}/api/submit`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGIN,
        'cf-ray': 'ray-123',
        ...headers,
      },
      body: raw ?? JSON.stringify(body),
    }),
    env,
  )
}

const dbCalls = () => calls.filter((c) => c.url.startsWith(SUPABASE))
const errorOf = async (res: Response) =>
  ((await res.json()) as { error: Record<string, unknown> }).error

describe('POST /api/submit : succès', () => {
  it('crée la participation : 201 { code }, sans cache', async () => {
    const res = await post(validBody())
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ code: 'K7QM2XH9PA' })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-request-id')).toBe('ray-123')
    expect(res.headers.get('content-security-policy')).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    )
  })

  it('appelle submit_playlist_v3 avec la clé secrète et les bons arguments', async () => {
    await post(validBody())
    const [call] = dbCalls()
    expect(call?.url).toBe(`${SUPABASE}/rest/v1/rpc/submit_playlist_v3`)
    const headers = new Headers(call?.init.headers)
    expect(headers.get('apikey')).toBe('sb_secret_cle_de_test')
    expect(headers.get('authorization')).toBeNull()
    expect(JSON.parse(String(call?.init.body))).toEqual({
      p_nickname: 'Ultra Fan',
      p_track_ids: [3, 1, 2],
      p_guest_ids: [4],
      p_notice_version: '1.0',
      p_idempotency_key: '7f4c5f0e-3b8a-4c1d-9e2f-6a7b8c9d0e1f',
      p_compose_duration_s: 62,
      p_challenge_id: null,
      p_duo_track_ids: null,
    })
  })

  it('transmet les duos alignés sur les guests, null pour un guest sans duo (ADR-012)', async () => {
    await post({ ...validBody(), guestIds: [4, 7], duos: [{ guestId: 7, trackId: 1 }] })
    expect(JSON.parse(String(dbCalls()[0]?.init.body))).toMatchObject({
      p_guest_ids: [4, 7],
      p_duo_track_ids: [null, 1],
    })
  })

  it('liste de duos vide : comme sans duo', async () => {
    await post({ ...validBody(), duos: [] })
    expect(JSON.parse(String(dbCalls()[0]?.init.body))).toMatchObject({ p_duo_track_ids: null })
  })

  it('transmet le défi affiché (ADR-011)', async () => {
    await post({ ...validBody(), challengeId: 12 })
    expect(JSON.parse(String(dbCalls()[0]?.init.body))).toMatchObject({ p_challenge_id: 12 })
  })

  it('refuse un identifiant de défi qui n’est pas un entier positif', async () => {
    const res = await post({ ...validBody(), challengeId: 'demain' })
    expect(res.status).toBe(400)
    expect(dbCalls()).toHaveLength(0)
  })

  it('envoie aussi la clé en Bearer quand c’est l’ancienne clé JWT service_role', async () => {
    await post(validBody(), { env: { ...baseEnv, SUPABASE_SECRET_KEY: 'eyJhbGciOi.test.jwt' } })
    const headers = new Headers(dbCalls()[0]?.init.headers)
    expect(headers.get('authorization')).toBe('Bearer eyJhbGciOi.test.jwt')
  })

  it('répétition idempotente : 200 avec le même code (CA-12, CA-13)', async () => {
    db = { status: 200, body: { code: 'K7QM2XH9PA', created: false } }
    const res = await post(validBody())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ code: 'K7QM2XH9PA' })
  })

  it('accepte une origine de ALLOWED_ORIGINS et un jeton émis pour son nom d’hôte', async () => {
    siteverify = { success: true, action: 'submit', hostname: 'himra-ultra.test' }
    const res = await post(validBody(), { headers: { origin: 'https://himra-ultra.test' } })
    expect(res.status).toBe(201)
  })
})

describe('POST /api/submit : gardes', () => {
  it('refuse une origine inconnue ou absente (403 forbidden_origin)', async () => {
    const foreign = await post(validBody(), { headers: { origin: 'https://pirate.test' } })
    expect(foreign.status).toBe(403)
    expect((await errorOf(foreign)).code).toBe('forbidden_origin')

    const req = new Request(`${ORIGIN}/api/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validBody()),
    })
    const missing = await worker.fetch(req, baseEnv)
    expect((await errorOf(missing)).code).toBe('forbidden_origin')
    expect(calls).toHaveLength(0)
  })

  it('refuse un corps qui n’est pas du JSON déclaré (400)', async () => {
    const res = await post(validBody(), { headers: { 'content-type': 'text/plain' } })
    expect(res.status).toBe(400)
    expect((await errorOf(res)).code).toBe('validation')
  })

  it('refuse un JSON illisible (400)', async () => {
    const res = await post(null, { raw: '{"nickname":' })
    expect(res.status).toBe(400)
  })

  it('accepte la plus grosse soumission valide sous 4 Ko : 30 titres, 10 guests et duos (DEF-29)', async () => {
    const trackIds = Array.from({ length: MAX_TRACKS }, (_, i) => 32_767 - i)
    const guestIds = Array.from({ length: MAX_GUESTS }, (_, i) => 32_000 - i)
    const body = {
      ...validBody(),
      nickname: 'É'.repeat(NICKNAME_MAX),
      trackIds,
      guestIds,
      duos: guestIds.map((guestId, i) => ({ guestId, trackId: trackIds[i] ?? 1 })),
      challengeId: 32_767,
      composeDurationS: COMPOSE_DURATION_ACCEPTED_MAX_S,
      turnstileToken: 'x'.repeat(2048),
    }
    expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThan(MAX_BODY_BYTES)
    const res = await post(body)
    expect(res.status).toBe(201)
  })

  it('refuse un corps de plus de 4 Ko, même sans Content-Length fiable (413)', async () => {
    const big = JSON.stringify({ ...validBody(), padding: 'x'.repeat(MAX_BODY_BYTES) })
    const res = await post(null, { raw: big })
    expect(res.status).toBe(413)
    expect((await errorOf(res)).code).toBe('payload_too_large')

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(big))
        controller.close()
      },
    })
    const streamed = await worker.fetch(
      new Request(`${ORIGIN}/api/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: stream,
        duplex: 'half',
      } as RequestInit),
      baseEnv,
    )
    expect(streamed.status).toBe(413)
    expect(calls).toHaveLength(0)
  })

  it('champ piège rempli : 403 verification, sans appeler Turnstile ni la base', async () => {
    const res = await post({ ...validBody(), website: 'http://spam.test' })
    expect(res.status).toBe(403)
    expect((await errorOf(res)).code).toBe('verification')
    expect(calls).toHaveLength(0)
  })

  it('jeton Turnstile absent : 403 verification', async () => {
    const res = await post({ ...validBody(), turnstileToken: '' })
    expect((await errorOf(res)).code).toBe('verification')
    expect(calls).toHaveLength(0)
  })

  it('GET /api/submit : 405', async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/api/submit`), baseEnv)
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('POST')
  })
})

describe('POST /api/submit : Turnstile', () => {
  it.each([
    ['refusé par Cloudflare', { success: false }],
    ['action différente', { success: true, action: 'login', hostname: 'hute.test' }],
    ['autre nom d’hôte', { success: true, action: 'submit', hostname: 'ailleurs.test' }],
  ])('jeton %s : 403 verification, la base n’est pas appelée', async (_label, reply) => {
    siteverify = reply
    const res = await post(validBody())
    expect(res.status).toBe(403)
    expect((await errorOf(res)).code).toBe('verification')
    expect(dbCalls()).toHaveLength(0)
  })

  it('Turnstile injoignable : 503 unavailable, le fan peut réessayer', async () => {
    siteverify = new Error('réseau')
    const res = await post(validBody())
    expect(res.status).toBe(503)
    expect((await errorOf(res)).code).toBe('unavailable')
    expect(dbCalls()).toHaveLength(0)
  })

  it('n’envoie pas l’adresse IP du fan à siteverify', async () => {
    await post(validBody(), { headers: { 'cf-connecting-ip': '203.0.113.7' } })
    const form = calls.find((c) => c.url === SITEVERIFY_URL)?.init.body as FormData
    expect(form.get('remoteip')).toBeNull()
    expect(form.get('secret')).toBe('turnstile_secret_de_test')
    expect(form.get('response')).toBe('jeton-turnstile')
  })
})

describe('POST /api/submit : schéma partagé', () => {
  it('pseudo trop court : 400 avec la règle enfreinte, sans appeler la base', async () => {
    const res = await post({ ...validBody(), nickname: 'A' })
    expect(res.status).toBe(400)
    expect(await errorOf(res)).toEqual({
      code: 'validation',
      fields: { nickname: 'too_short' },
      requestId: 'ray-123',
    })
    expect(dbCalls()).toHaveLength(0)
  })

  it('31 titres ou titre en double : 400 sur trackIds', async () => {
    const many = await post({
      ...validBody(),
      trackIds: Array.from({ length: MAX_TRACKS + 1 }, (_, i) => i + 1),
    })
    expect((await errorOf(many)).fields).toEqual({ trackIds: 'invalid' })
    const duplicate = await post({ ...validBody(), trackIds: [1, 1] })
    expect((await errorOf(duplicate)).fields).toEqual({ trackIds: 'invalid' })
  })

  it('11 guests : 400 sur guestIds', async () => {
    const res = await post({
      ...validBody(),
      guestIds: Array.from({ length: MAX_GUESTS + 1 }, (_, i) => i + 1),
    })
    expect((await errorOf(res)).fields).toEqual({ guestIds: 'invalid' })
  })

  it('duo incohérent (guest non choisi, titre absent, deux duos pour un guest) : 400 sur guestIds', async () => {
    for (const duos of [
      [{ guestId: 9, trackId: 1 }],
      [{ guestId: 4, trackId: 99 }],
      [
        { guestId: 4, trackId: 1 },
        { guestId: 4, trackId: 2 },
      ],
    ]) {
      const res = await post({ ...validBody(), duos })
      expect(res.status).toBe(400)
      expect((await errorOf(res)).fields).toEqual({ guestIds: 'invalid' })
    }
    expect(dbCalls()).toHaveLength(0)
  })

  it('clé d’idempotence mal formée ou champ en trop : 400', async () => {
    expect((await post({ ...validBody(), idempotencyKey: 'pas-un-uuid' })).status).toBe(400)
    expect((await post({ ...validBody(), admin: true })).status).toBe(400)
    expect(dbCalls()).toHaveLength(0)
  })
})

describe('POST /api/submit : refus de la base (ADR-008)', () => {
  const raise = (message: string, details: string | null = null): DbReply => ({
    status: 400,
    body: { code: 'P0001', message, details, hint: null },
  })

  it.each([
    ['HUTE_CLOSED', 409, 'closed'],
    ['HUTE_CHALLENGE_CLOSED', 409, 'challenge_closed'],
    ['HUTE_NOTICE_OUTDATED', 409, 'notice_outdated'],
    ['HUTE_NICKNAME_BLOCKED', 400, 'nickname_blocked'],
  ])('%s → %i %s', async (sqlCode, status, code) => {
    db = raise(sqlCode)
    const res = await post(validBody())
    expect(res.status).toBe(status)
    expect(await errorOf(res)).toEqual({ code, requestId: 'ray-123' })
  })

  it('HUTE_INACTIVE_ITEMS → 409 avec les identifiants en cause', async () => {
    db = raise('HUTE_INACTIVE_ITEMS', '{"trackIds": [3], "guestIds": []}')
    const res = await post(validBody())
    expect(res.status).toBe(409)
    expect(await errorOf(res)).toEqual({
      code: 'inactive_items',
      items: { trackIds: [3] },
      requestId: 'ray-123',
    })
  })

  it('HUTE_NICKNAME_INVALID → 400 avec la règle donnée par la base', async () => {
    db = raise('HUTE_NICKNAME_INVALID', '{"field": "nickname", "issue": "phone"}')
    const res = await post(validBody())
    expect((await errorOf(res)).fields).toEqual({ nickname: 'phone' })
  })

  it('erreur SQL inconnue : 500 internal, sans rien révéler de la base', async () => {
    db = {
      status: 400,
      body: { code: '42P01', message: 'relation "public.playlists" does not exist' },
    }
    const res = await post(validBody())
    expect(res.status).toBe(500)
    const text = await res.text()
    expect(text).not.toContain('playlists')
    expect(JSON.parse(text)).toEqual({ error: { code: 'internal', requestId: 'ray-123' } })
  })

  it('base saturée, injoignable ou trop lente : 503 unavailable', async () => {
    db = { status: 503, body: null }
    expect((await post(validBody())).status).toBe(503)
    db = new Error('réseau')
    expect((await post(validBody())).status).toBe(503)
  })

  it('secrets absents de la configuration : 503, sans appel externe', async () => {
    const res = await post(validBody(), {
      env: { ...baseEnv, TURNSTILE_SECRET_KEY: undefined } as unknown as Env,
    })
    expect(res.status).toBe(503)
    const noDb = await post(validBody(), {
      env: { ...baseEnv, SUPABASE_SECRET_KEY: undefined } as unknown as Env,
    })
    expect(noDb.status).toBe(503)
  })
})

describe('POST /api/submit : journaux (ADR-005, CA-NF-06)', () => {
  it('une ligne JSON par requête, sans pseudo, sans IP, sans corps ni secret', async () => {
    const log = vi.mocked(console.log)
    await post(validBody(), { headers: { 'cf-connecting-ip': '203.0.113.7' } })
    expect(log).toHaveBeenCalledTimes(1)
    const line = String(log.mock.calls[0]?.[0])
    expect(JSON.parse(line)).toMatchObject({
      requestId: 'ray-123',
      route: 'submit',
      status: 201,
      created: true,
    })
    for (const secret of ['Ultra Fan', '203.0.113.7', 'jeton-turnstile', 'sb_secret', '7f4c5f0e']) {
      expect(line).not.toContain(secret)
    }
  })

  it('journalise une erreur serveur en niveau error, avec sa cause technique', async () => {
    db = { status: 503, body: null }
    await post(validBody())
    const line = JSON.parse(String(vi.mocked(console.error).mock.calls[0]?.[0])) as Record<
      string,
      unknown
    >
    expect(line).toMatchObject({
      level: 'error',
      status: 503,
      code: 'unavailable',
      cause: 'db_status_503',
    })
  })
})

describe('POST /api/submit : limite de débit par adresse IP', () => {
  const limiter = (success: boolean | Error) => {
    const limit = vi.fn(async () => {
      if (success instanceof Error) throw success
      return { success }
    })
    return { limit, env: { ...baseEnv, SUBMIT_LIMITER: { limit } } as unknown as Env }
  }

  it('compte par adresse IP, avant Turnstile', async () => {
    const { limit, env } = limiter(true)
    const res = await post(validBody(), { env, headers: { 'cf-connecting-ip': '203.0.113.7' } })
    expect(res.status).toBe(201)
    expect(limit).toHaveBeenCalledWith({ key: '203.0.113.7' })
  })

  it('au-delà : 429 rate_limited, sans appel à Turnstile ni à la base', async () => {
    const { env } = limiter(false)
    const res = await post(validBody(), { env, headers: { 'cf-connecting-ip': '203.0.113.7' } })
    expect(res.status).toBe(429)
    expect((await errorOf(res)).code).toBe('rate_limited')
    expect(calls).toHaveLength(0)
  })

  it('limiteur en panne : la participation passe quand même', async () => {
    const { env } = limiter(new Error('panne'))
    expect((await post(validBody(), { env })).status).toBe(201)
  })
})
