// GET /t/:code (architecture §5.7.1, §5.8, §8.3 ; RG-PUB-03 et 04 ; CA-15).
// La page de la SPA et PostgREST sont simulés.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../../worker/env.ts'
import worker from '../../worker/index.ts'
import { codeFromPath, escapeHtml, injectPreview } from '../../worker/routes/playlist-og.ts'

const ORIGIN = 'https://hute.test'
const SUPABASE = 'https://projet.supabase.test'
const CODE = 'K7QM2XH9PA'
const SHELL = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="noindex" />
    <title>HIMRA ULTRA TRACKLIST EXPERIENCE</title>
  </head>
  <body><div id="root"></div></body>
</html>`

const env = {
  APP_VERSION: 'test',
  SUPABASE_URL: SUPABASE,
  ALLOWED_ORIGINS: '',
  SUPABASE_SECRET_KEY: 'sb_secret_cle_de_test',
  TURNSTILE_SECRET_KEY: 'x',
  ASSETS: {
    fetch: async () =>
      new Response(SHELL, {
        headers: { 'content-type': 'text/html; charset=utf-8', etag: '"abc"' },
      }),
  },
} as unknown as Env

let playlist: unknown
let dbFails: boolean
let dbCalls: { url: string; body: unknown; headers: Headers }[]

beforeEach(() => {
  playlist = { nickname: 'Ultra Fan', createdAt: '2026-12-01T10:00:00Z', tracks: [], guests: [] }
  dbFails = false
  dbCalls = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    if (!url.startsWith(SUPABASE)) throw new Error(`appel inattendu : ${url}`)
    dbCalls.push({ url, body: JSON.parse(String(init.body)), headers: new Headers(init.headers) })
    if (dbFails) return new Response(null, { status: 503 })
    return Response.json(playlist)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const get = (path: string, method = 'GET', ctx?: ExecutionContext) =>
  worker.fetch(new Request(`${ORIGIN}${path}`, { method }), env, ctx)

const meta = (html: string, property: string) =>
  new RegExp(`<meta property="${property}" content="([^"]*)" />`).exec(html)?.[1]

describe('GET /t/:code', () => {
  it('injecte le pseudo de l’auteur dans le titre et l’aperçu (CA-15, RG-PUB-04)', async () => {
    const res = await get(`/t/${CODE}`)
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>La set-list de Ultra Fan</title>')
    expect(meta(html, 'og:title')).toBe('La set-list de Ultra Fan')
    expect(meta(html, 'og:url')).toBe(`${ORIGIN}/t/${CODE}`)
    expect(meta(html, 'og:image')).toBe(`${ORIGIN}/og-default.png`)
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />')
    expect(html.match(/<title>/g)).toHaveLength(1)
  })

  it('n’indexe jamais la page et ne la met pas en cache navigateur (RG-PUB-03)', async () => {
    const res = await get(`/t/${CODE}`)
    expect(res.headers.get('x-robots-tag')).toBe('noindex')
    expect(res.headers.get('cache-control')).toBe('no-cache')
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(res.headers.get('etag')).toBeNull()
  })

  it('porte les en-têtes de sécurité même si la page statique ne les a pas', async () => {
    const res = await get(`/t/${CODE}`)
    const csp = res.headers.get('content-security-policy') ?? ''
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain(`connect-src 'self' ${SUPABASE}`)
    expect(res.headers.get('x-frame-options')).toBe('DENY')
  })

  it('lit la set-list avec get_public_playlist et la clé secrète', async () => {
    await get(`/t/${CODE}`)
    expect(dbCalls).toHaveLength(1)
    expect(dbCalls[0]?.url).toBe(`${SUPABASE}/rest/v1/rpc/get_public_playlist`)
    expect(dbCalls[0]?.body).toEqual({ p_code: CODE })
    expect(dbCalls[0]?.headers.get('apikey')).toBe('sb_secret_cle_de_test')
  })

  it('n’expose que le pseudo : aucun titre ni guest dans l’aperçu', async () => {
    playlist = {
      nickname: 'Ultra Fan',
      createdAt: '2026-12-01T10:00:00Z',
      tracks: [{ position: 1, title: 'Titre secret', projectName: null, featuredArtists: null }],
      guests: [{ name: 'Guest secret' }],
    }
    const html = await (await get(`/t/${CODE}`)).text()
    expect(html).not.toContain('Titre secret')
    expect(html).not.toContain('Guest secret')
  })

  it('reprend le titre du défi dans la description (contrats-defis.md §3.4)', async () => {
    playlist = {
      nickname: 'Ultra Fan',
      tracks: [],
      guests: [],
      challenge: { id: 2, title: 'Cinq titres <pas un de plus>' },
    }
    const html = await (await get(`/t/${CODE}`)).text()
    expect(meta(html, 'og:description')).toMatch(/^Défi : Cinq titres &lt;pas un de plus&gt;\. /)
    expect(html).toContain('<meta name="twitter:description" content="Défi : Cinq titres')
  })

  it('sans défi : description habituelle', async () => {
    playlist = { nickname: 'Ultra Fan', tracks: [], guests: [], challenge: null }
    const html = await (await get(`/t/${CODE}`)).text()
    expect(meta(html, 'og:description')).toMatch(/^Compose la set-list/)
  })

  it('échappe le pseudo dans le HTML', async () => {
    playlist = { nickname: "N'Cho <b>&", tracks: [], guests: [] }
    const html = await (await get(`/t/${CODE}`)).text()
    expect(html).toContain('<title>La set-list de N&#39;Cho &lt;b&gt;&amp;</title>')
    expect(html).not.toContain('<b>&')
  })

  it.each([
    ['inconnue ou exclue', () => (playlist = null)],
    ['base injoignable', () => (dbFails = true)],
  ])('set-list %s : page générique, toujours 200', async (_label, setup) => {
    setup()
    const res = await get(`/t/${CODE}`)
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>HIMRA ULTRA TRACKLIST EXPERIENCE</title>')
    expect(meta(html, 'og:url')).toBe(ORIGIN)
    expect(html).not.toContain('La set-list de')
  })

  it('code mal formé : page générique sans interroger la base', async () => {
    const res = await get('/t/pas-un-code')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('<title>HIMRA ULTRA TRACKLIST EXPERIENCE</title>')
    expect(dbCalls).toHaveLength(0)
  })

  it('HEAD : en-têtes sans corps', async () => {
    const res = await get(`/t/${CODE}`, 'HEAD')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('')
  })

  it('garde l’aperçu 60 s dans le cache du point de présence (§5.8)', async () => {
    const store = new Map<string, Response>()
    vi.stubGlobal('caches', {
      default: {
        match: async (req: Request) => store.get(req.url)?.clone(),
        put: async (req: Request, res: Response) => void store.set(req.url, res),
      },
    })
    const waitUntil = vi.fn()
    const ctx = { waitUntil, passThroughOnException: () => {} } as unknown as ExecutionContext

    await get(`/t/${CODE}`, 'GET', ctx)
    const second = await (await get(`/t/${CODE}`, 'GET', ctx)).text()

    expect(dbCalls).toHaveLength(1)
    expect(second).toContain('<title>La set-list de Ultra Fan</title>')
    expect(waitUntil).toHaveBeenCalledTimes(1)
    const cached = [...store.values()][0]
    expect(cached?.headers.get('cache-control')).toBe('max-age=60')
  })
})

describe('outils de la page /t/:code', () => {
  it('reconnaît un code public, avec ou sans barre finale', () => {
    expect(codeFromPath(`/t/${CODE}`)).toBe(CODE)
    expect(codeFromPath(`/t/${CODE}/`)).toBe(CODE)
    expect(codeFromPath('/t/K7QM2XH9PI')).toBeNull()
    expect(codeFromPath(`/t/${CODE}/autre`)).toBeNull()
  })

  it('échappe les caractères sensibles', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    )
  })

  it('insère les balises avant </head> et remplace le titre', () => {
    const html = injectPreview(SHELL, { origin: ORIGIN, code: CODE, nickname: 'Fan' })
    expect(html.indexOf('og:title')).toBeLessThan(html.indexOf('</head>'))
    expect(html).toContain('<title>La set-list de Fan</title>')
  })
})
