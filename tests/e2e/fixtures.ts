// Fixture Playwright : les appels à Supabase (build `npm run build:mock`, URL relative /__mock__)
// sont interceptés et servis avec les données fictives de tests/fixtures. Un test peut changer
// les réponses avec `mockApi(page, { get_stats: … })` : la dernière interception l'emporte.
// Le script Turnstile est remplacé par un widget factice, et /api/submit (Worker, pas encore
// écrit) répond un code fictif ; `mockSubmit(page, …)` change cette réponse.
import { test as base, expect, type Page, type Request } from '@playwright/test'
import type { CastingRequest, SubmitRequest, VoteRequest } from '../../shared/api-types.ts'
import type { ApiErrorBody } from '../../shared/errors.ts'
import { FakeSupabase } from '../fixtures/admin.ts'
import { makeCatalog } from '../fixtures/catalog.ts'
import { challengesNone } from '../fixtures/challenges-public.ts'
import { FIXTURE_CODE, publicPlaylist, statsFull } from '../fixtures/stats.ts'
import { FAKE_TURNSTILE_SCRIPT } from '../fixtures/turnstile.ts'

type Rpc =
  | 'get_catalog'
  | 'get_stats'
  | 'get_challenges'
  | 'get_challenge_stats'
  | 'get_challenge_options'
  | 'get_public_playlist'
type Answers = Partial<Record<Rpc, unknown>>

/** Réponse par défi : `get_challenge_stats` et `get_challenge_options` acceptent `(id) => …`. */
const perId = (answer: unknown, id: number): unknown =>
  typeof answer === 'function' ? (answer as (id: number) => unknown)(id) : answer

export async function mockApi(page: Page, overrides: Answers = {}): Promise<void> {
  const answers: Answers = {
    get_catalog: makeCatalog(),
    get_stats: statsFull(),
    // Sans défi par défaut : les parcours existants restent ceux d'avant les défis.
    get_challenges: challengesNone(),
    ...overrides,
  }
  await page.route('**/__mock__/rest/v1/rpc/*', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop() as Rpc
    if (fn === 'get_public_playlist' && !('get_public_playlist' in overrides)) {
      const code = (route.request().postDataJSON() as { p_code?: string } | null)?.p_code
      return route.fulfill({ json: code === FIXTURE_CODE ? publicPlaylist() : null })
    }
    const pId = (route.request().postDataJSON() as { p_id?: number } | null)?.p_id ?? 0
    const answer = perId(answers[fn], pId)
    if (answer instanceof Error) return route.fulfill({ status: 503, body: '' })
    return route.fulfill({ json: answer ?? null })
  })
  // Résultats et options d'un défi par le Worker : 404 si null.
  await page.route(/\/api\/challenges\/\d+\/(stats|options)$/, async (route) => {
    const [, id = '0', name] =
      /\/(\d+)\/(stats|options)$/.exec(new URL(route.request().url()).pathname) ?? []
    const fn = name === 'stats' ? 'get_challenge_stats' : 'get_challenge_options'
    const answer = perId(answers[fn], Number(id))
    if (answer instanceof Error)
      return route.fulfill({ status: 503, json: { error: { code: 'unavailable' } } })
    if (answer === null || answer === undefined)
      return route.fulfill({ status: 404, json: { error: { code: 'not_found' } } })
    return route.fulfill({ json: answer })
  })
  // Comptage des partages par le Worker.
  await page.route('**/api/share', (route) => route.fulfill({ status: 204 }))
  // Lectures servies par le Worker (/api/catalog, /api/stats) : mêmes réponses. Une panne y répond
  // 503, puis le secours PostgREST ci-dessus répond 503 aussi.
  await page.route(/\/api\/(catalog|stats|challenges)$/, async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()
    const answer = answers[`get_${name}` as Rpc]
    if (answer instanceof Error)
      return route.fulfill({ status: 503, json: { error: { code: 'unavailable' } } })
    return route.fulfill({ json: answer ?? null })
  })
}

const DRAFT_KEY = 'hute:draft:v1'

/** Brouillon déjà commencé (reprise, UC-08), posé une seule fois avant le premier chargement. */
export async function seedDraft(
  page: Page,
  {
    trackIds,
    guestIds = [],
    nickname = '',
  }: { trackIds: number[]; guestIds?: number[]; nickname?: string },
): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (window.sessionStorage.getItem('graine')) return
      window.sessionStorage.setItem('graine', '1')
      window.localStorage.setItem(key, value)
    },
    [
      DRAFT_KEY,
      JSON.stringify({
        v: 1,
        trackIds,
        guestIds,
        nickname,
        idempotencyKey: '3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b',
        startedAt: 1,
        updatedAt: 1,
        keyUsed: false,
      }),
    ] as const,
  )
}

export type SubmitAnswer =
  | { status: 200 | 201; code: string }
  | { status: number; error: Omit<ApiErrorBody['error'], 'requestId'> }
  | 'abort'

/**
 * Réponses successives de /api/submit (la dernière se répète), et corps reçus.
 * `delayMs` retarde chaque réponse, pour voir le bouton « Envoi… » ou tester le double appui.
 */
export async function mockSubmit(
  page: Page,
  answers: SubmitAnswer[] = [{ status: 201, code: FIXTURE_CODE }],
  { delayMs = 0 }: { delayMs?: number } = {},
): Promise<{ bodies: () => SubmitRequest[] }> {
  const requests: Request[] = []
  await page.route('**/api/submit', async (route) => {
    requests.push(route.request())
    const answer = answers[Math.min(requests.length - 1, answers.length - 1)] ?? 'abort'
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs))
    if (answer === 'abort') return route.abort('internetdisconnected')
    if ('code' in answer)
      return route.fulfill({ status: answer.status, json: { code: answer.code } })
    return route.fulfill({
      status: answer.status,
      json: { error: { ...answer.error, requestId: 'e2e' } },
    })
  })
  return { bodies: () => requests.map((r) => r.postDataJSON() as SubmitRequest) }
}

/** POST /api/casting (DEF-36) : succès, ou l'erreur donnée ; corps reçus. */
export async function mockCasting(
  page: Page,
  answer:
    { status: 200 | 201 } | { status: number; error: Omit<ApiErrorBody['error'], 'requestId'> } = {
    status: 201,
  },
): Promise<{ bodies: () => CastingRequest[] }> {
  const requests: Request[] = []
  await page.route('**/api/casting', async (route) => {
    requests.push(route.request())
    if ('error' in answer)
      return route.fulfill({
        status: answer.status,
        json: { error: { ...answer.error, requestId: 'e2e' } },
      })
    return route.fulfill({ status: answer.status, json: { counted: true } })
  })
  return { bodies: () => requests.map((r) => r.postDataJSON() as CastingRequest) }
}

export type VoteAnswer =
  | { status: 200 | 201 }
  | { status: number; error: Omit<ApiErrorBody['error'], 'requestId'> }
  | 'abort'

/**
 * Réponses successives de POST /api/challenges/:id/responses (la dernière se répète), et corps
 * reçus. Un succès renvoie l'option envoyée, comme le Worker.
 */
export async function mockVote(
  page: Page,
  answers: VoteAnswer[] = [{ status: 201 }],
): Promise<{ bodies: () => VoteRequest[]; urls: () => string[] }> {
  const requests: Request[] = []
  await page.route(/\/api\/challenges\/\d+\/responses$/, async (route) => {
    requests.push(route.request())
    const answer = answers[Math.min(requests.length - 1, answers.length - 1)] ?? 'abort'
    if (answer === 'abort') return route.abort('internetdisconnected')
    if ('error' in answer)
      return route.fulfill({
        status: answer.status,
        json: { error: { ...answer.error, requestId: 'e2e' } },
      })
    const body = route.request().postDataJSON() as VoteRequest
    const optionIds = body.optionIds ?? (body.optionId === undefined ? [] : [body.optionId])
    return route.fulfill({
      status: answer.status,
      json: { optionIds, optionId: optionIds[0] },
    })
  })
  return {
    bodies: () => requests.map((r) => r.postDataJSON() as VoteRequest),
    urls: () => requests.map((r) => new URL(r.url()).pathname),
  }
}

/**
 * Espace /admin : Auth et PostgREST servis par le faux Supabase (comptes et code TOTP dans
 * tests/fixtures/admin.ts). Renvoie le faux, pour lire ou changer ses données pendant le test.
 */
export async function mockAdmin(page: Page, fake = new FakeSupabase()): Promise<FakeSupabase> {
  await page.route(/\/__mock__\/(auth|rest)\/v1\//, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^\/__mock__/, '')
    if (
      /^\/rest\/v1\/rpc\/(get_catalog|get_stats|get_challenges|get_challenge_stats|get_challenge_options|get_public_playlist)$/.test(
        path,
      )
    )
      return route.fallback()
    const raw = request.postData()
    const reply = fake.handle({
      method: request.method(),
      path,
      search: url.searchParams,
      headers: await request.allHeaders(),
      body: raw ? (JSON.parse(raw) as unknown) : null,
    })
    return route.fulfill({
      status: reply.status,
      headers: reply.headers ?? {},
      ...(reply.body === undefined ? { body: '' } : { json: reply.body }),
    })
  })
  return fake
}

/**
 * `test` avec les données fictives, Turnstile factice et un dépôt qui réussit, d'office.
 * Chaque test échoue si le navigateur bloque quoi que ce soit au nom de la CSP (plan, tâche 3.4) :
 * la page servie par `wrangler dev` porte les en-têtes de `_headers`, comme en production.
 */
export const test = base.extend<{ api: undefined }>({
  api: [
    async ({ page }, use) => {
      const violations: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) {
          violations.push(message.text())
        }
      })
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          console.error(
            `Content Security Policy : ${event.effectiveDirective} a bloqué ${event.blockedURI || 'inline'}`,
          )
        })
      })
      await page.route('https://challenges.cloudflare.com/**', (route) =>
        route.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE_SCRIPT }),
      )
      await mockApi(page)
      await mockSubmit(page)
      await mockCasting(page)
      await use(undefined)
      expect(violations, 'aucune ressource bloquée par la CSP').toEqual([])
    },
    { auto: true },
  ],
})

export { expect } from '@playwright/test'
