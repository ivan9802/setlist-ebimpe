// POST /api/challenges/:id/responses (ADR-014, ADR-016, ADR-018, docs/api/defis-votes.md §2).
// Turnstile (siteverify) et PostgREST sont simulés : aucun appel réseau.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../worker/env.ts'
import worker from '../../worker/index.ts'
import { SITEVERIFY_URL } from '../../worker/turnstile.ts'

const ORIGIN = 'https://hute.test'
const SUPABASE = 'https://projet.supabase.test'

const baseEnv = {
  APP_VERSION: 'test',
  SUPABASE_URL: SUPABASE,
  ALLOWED_ORIGINS: '',
  SUPABASE_SECRET_KEY: 'sb_secret_cle_de_test',
  TURNSTILE_SECRET_KEY: 'turnstile_secret_de_test',
  ASSETS: { fetch: async () => new Response('spa') },
} as unknown as Env

const validBody = () => ({
  optionIds: [12, 15, 18],
  idempotencyKey: '7f4c5f0e-3b8a-4c1d-9e2f-6a7b8c9d0e1f',
  turnstileToken: 'jeton-turnstile',
  website: '',
})

let siteverify: { success: boolean; action?: string; hostname?: string }
let db: { status: number; body: unknown }
let calls: { url: string; body: unknown }[]

beforeEach(() => {
  siteverify = { success: true, action: 'vote', hostname: 'hute.test' }
  db = { status: 200, body: { optionIds: [12, 15, 18], created: true } }
  calls = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, body: typeof init.body === 'string' ? JSON.parse(init.body) : null })
    if (url === SITEVERIFY_URL) return Response.json(siteverify)
    if (url.startsWith(SUPABASE))
      return new Response(JSON.stringify(db.body), { status: db.status })
    throw new Error(`appel inattendu : ${url}`)
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function post(body: unknown, { path = '/api/challenges/7/responses', env = baseEnv } = {}) {
  return worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify(body),
    }),
    env,
  )
}

const errorOf = async (res: Response) =>
  ((await res.json()) as { error: { code: string; fields?: Record<string, string> } }).error

const dbCalls = () => calls.filter((c) => c.url.startsWith(SUPABASE))

describe('POST /api/challenges/:id/responses', () => {
  it('participation à trois choix : 201 et les choix, via submit_challenge_response_v2', async () => {
    const res = await post(validBody())
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ optionIds: [12, 15, 18], optionId: 12 })
    expect(dbCalls()).toEqual([
      {
        url: `${SUPABASE}/rest/v1/rpc/submit_challenge_response_v2`,
        body: {
          p_challenge_id: 7,
          p_option_ids: [12, 15, 18],
          p_idempotency_key: '7f4c5f0e-3b8a-4c1d-9e2f-6a7b8c9d0e1f',
        },
      },
    ])
  })

  it('corps d’avant le moteur (optionId seul) : accepté comme un choix unique', async () => {
    db = { status: 200, body: { optionIds: [12], created: true } }
    const rest: Partial<ReturnType<typeof validBody>> = validBody()
    delete rest.optionIds
    const res = await post({ ...rest, optionId: 12 })
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ optionIds: [12], optionId: 12 })
    expect(dbCalls()[0]?.body).toMatchObject({ p_option_ids: [12] })
  })

  it('même clé répétée : 200 et les choix de la première requête', async () => {
    db = { status: 200, body: { optionIds: [9], created: false } }
    const res = await post(validBody())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ optionIds: [9], optionId: 9 })
  })

  it('réponse inattendue de la base : 500', async () => {
    db = { status: 200, body: { optionIds: [], created: true } }
    expect((await post(validBody())).status).toBe(500)
  })

  it('jeton Turnstile d’un dépôt de set-list : refusé (action « vote » exigée)', async () => {
    siteverify = { success: true, action: 'submit', hostname: 'hute.test' }
    const res = await post(validBody())
    expect(res.status).toBe(403)
    expect((await errorOf(res)).code).toBe('verification')
    expect(dbCalls()).toEqual([])
  })

  it('champ piège rempli : refusé sans appeler Turnstile ni la base', async () => {
    const res = await post({ ...validBody(), website: 'http://spam' })
    expect(res.status).toBe(403)
    expect(calls).toEqual([])
  })

  it.each([
    ['option invalide', { optionIds: [0] }, { optionIds: 'invalid', optionId: 'invalid' }],
    [
      'la même option deux fois',
      { optionIds: [12, 12] },
      { optionIds: 'invalid', optionId: 'invalid' },
    ],
    ['aucun choix', { optionIds: [] }, { optionIds: 'invalid', optionId: 'invalid' }],
    [
      'plus de 60 choix',
      { optionIds: Array.from({ length: 61 }, (_, i) => i + 1) },
      { optionIds: 'invalid', optionId: 'invalid' },
    ],
    [
      'optionId et optionIds ensemble',
      { optionId: 12 },
      { optionIds: 'invalid', optionId: 'invalid' },
    ],
    ['clé qui n’est pas un UUID v4', { idempotencyKey: 'abc' }, undefined],
    ['champ en trop', { nickname: 'Ultra' }, undefined],
  ])('%s : 400 validation', async (_, change, fields) => {
    const res = await post({ ...validBody(), ...change })
    expect(res.status).toBe(400)
    const error = await errorOf(res)
    expect(error.code).toBe('validation')
    expect(error.fields).toEqual(fields)
    expect(dbCalls()).toEqual([])
  })

  it('défi clos ou de type setlist (HUTE_CHALLENGE_CLOSED) : 409 challenge_closed', async () => {
    db = { status: 400, body: { code: 'P0001', message: 'HUTE_CHALLENGE_CLOSED' } }
    const res = await post(validBody())
    expect(res.status).toBe(409)
    expect((await errorOf(res)).code).toBe('challenge_closed')
  })

  it('option d’un autre défi (HUTE_OPTION_INVALID) : 400, champ optionIds', async () => {
    db = {
      status: 400,
      body: { code: 'P0001', message: 'HUTE_OPTION_INVALID', details: '{"field": "optionIds"}' },
    }
    const res = await post(validBody())
    expect(res.status).toBe(400)
    expect(await errorOf(res)).toMatchObject({
      code: 'validation',
      fields: { optionIds: 'invalid', optionId: 'invalid' },
    })
  })

  it('nombre de choix hors des bornes du défi (HUTE_SELECTION_COUNT) : 400, champ optionIds', async () => {
    db = {
      status: 400,
      body: {
        code: 'P0001',
        message: 'HUTE_SELECTION_COUNT',
        details: '{"field": "optionIds", "min": 3, "max": 3}',
      },
    }
    const res = await post(validBody())
    expect(res.status).toBe(400)
    expect(await errorOf(res)).toMatchObject({ code: 'validation', fields: { optionIds: 'count' } })
  })

  it('débit dépassé : 429 avant Turnstile', async () => {
    const env = { ...baseEnv, VOTE_LIMITER: { limit: async () => ({ success: false }) } } as Env
    const res = await post(validBody(), { env })
    expect(res.status).toBe(429)
    expect(calls).toEqual([])
  })

  it('GET refusé (405)', async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/api/challenges/7/responses`), baseEnv)
    expect(res.status).toBe(405)
  })

  it.each(['/api/challenges/0/responses', '/api/challenges/abc/responses'])(
    '%s : 404 sans appeler la base',
    async (path) => {
      const res = await post(validBody(), { path })
      expect(res.status).toBe(404)
      expect(calls).toEqual([])
    },
  )
})
