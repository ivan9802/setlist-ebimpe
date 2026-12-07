import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SubmitRequest } from '../../shared/api-types.ts'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import {
  buildRequest,
  composeDuration,
  sendSubmission,
  type DraftContent,
  type SendDeps,
} from '../../src/features/submit/submit.ts'
import {
  TURNSTILE_SRC,
  createVerifier,
  loadTurnstile,
  type TurnstileApi,
} from '../../src/features/submit/turnstile.ts'

const draft: DraftContent = {
  trackIds: [3, 1, 2],
  guestIds: [5],
  nickname: '  Ultra   Yop ',
  idempotencyKey: '3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b',
  startedAt: 1_000_000,
}

function deps(patch: Partial<SendDeps> = {}) {
  const calls: string[] = []
  const base: SendDeps = {
    draft,
    noticeVersion: '1.0',
    website: '',
    challengeId: null,
    now: () => 1_095_400,
    getToken: vi.fn(() => {
      calls.push('token')
      return Promise.resolve('XXXX.DUMMY.TOKEN.XXXX')
    }),
    markKeyUsed: vi.fn(() => calls.push('markKeyUsed')),
    post: vi.fn((body: SubmitRequest) => {
      calls.push('post')
      void body
      return Promise.resolve({ ok: true as const, value: { code: FIXTURE_CODE } })
    }),
  }
  return { deps: { ...base, ...patch }, calls }
}

describe('construction de la requête', () => {
  it('compte la durée de composition en secondes (D-2), ou null sans début connu', () => {
    expect(composeDuration(0, 5_000)).toBeNull()
    expect(composeDuration(1_000, 500)).toBeNull()
    expect(composeDuration(1_000_000, 1_095_400)).toBe(95)
    expect(composeDuration(0 + 1, 10_000_000)).toBe(3600)
  })

  it('envoie le pseudo nettoyé et une copie des identifiants dans l’ordre', () => {
    const body = buildRequest(
      draft,
      { noticeVersion: '1.0', website: '', now: 1_095_400, challengeId: null },
      'jeton',
    )
    expect(body).toEqual({
      nickname: 'Ultra Yop',
      trackIds: [3, 1, 2],
      guestIds: [5],
      noticeVersion: '1.0',
      idempotencyKey: draft.idempotencyKey,
      composeDurationS: 95,
      turnstileToken: 'jeton',
      website: '',
      challengeId: null,
    })
  })

  it('duos (ADR-012) : absents sans duo, sinon dans l’ordre des guests et seulement valides', () => {
    const opts = { noticeVersion: '1.0', website: '', now: 1_095_400, challengeId: null }
    expect('duos' in buildRequest({ ...draft, duos: [] }, opts, 'jeton')).toBe(false)
    const body = buildRequest(
      {
        ...draft,
        guestIds: [5, 6],
        duos: [
          { guestId: 6, trackId: 1 },
          { guestId: 5, trackId: 3 },
          { guestId: 9, trackId: 2 },
          { guestId: 5, trackId: 99 },
        ],
      },
      opts,
      'jeton',
    )
    expect(body.duos).toEqual([
      { guestId: 5, trackId: 3 },
      { guestId: 6, trackId: 1 },
    ])
  })

  it('transmet le défi affiché (ADR-011)', () => {
    const body = buildRequest(
      draft,
      { noticeVersion: '1.0', website: '', now: 1_095_400, challengeId: 7 },
      'jeton',
    )
    expect(body.challengeId).toBe(7)
  })
})

describe('sendSubmission (architecture §8.1)', () => {
  it('vérifie, obtient le jeton, marque la clé, puis poste, dans cet ordre', async () => {
    const { deps: d, calls } = deps()
    const result = await sendSubmission(d)
    expect(result).toEqual({ ok: true, value: { code: FIXTURE_CODE } })
    expect(calls).toEqual(['token', 'markKeyUsed', 'post'])
    expect(vi.mocked(d.post).mock.calls[0]?.[0].turnstileToken).toBe('XXXX.DUMMY.TOKEN.XXXX')
  })

  it('refuse un pseudo invalide sans solliciter Turnstile ni le serveur', async () => {
    const { deps: d, calls } = deps({ draft: { ...draft, nickname: '07 07 07 07 07' } })
    const result = await sendSubmission(d)
    expect(result).toEqual({
      ok: false,
      error: { code: 'validation', status: null, fields: { nickname: 'phone' } },
    })
    expect(calls).toEqual([])
  })

  it('refuse une set-list vide (CA-04) sans rien envoyer', async () => {
    const { deps: d, calls } = deps({ draft: { ...draft, trackIds: [] } })
    const result = await sendSubmission(d)
    expect(result.ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('traite le champ piège rempli comme un échec de vérification', async () => {
    const { deps: d, calls } = deps({ website: 'http://spam' })
    expect(await sendSubmission(d)).toEqual({
      ok: false,
      error: { code: 'verification', status: null },
    })
    expect(calls).toEqual([])
  })

  it('sans jeton, ne marque pas la clé et ne poste pas (6d)', async () => {
    const { deps: d, calls } = deps({ getToken: () => Promise.reject(new Error('x')) })
    expect(await sendSubmission(d)).toEqual({
      ok: false,
      error: { code: 'verification', status: null },
    })
    expect(calls).toEqual([])
  })

  it('rend l’erreur du serveur telle quelle (campagne close, 6c)', async () => {
    const error = { code: 'closed' as const, status: 409 }
    const { deps: d } = deps({ post: () => Promise.resolve({ ok: false, error }) })
    expect(await sendSubmission(d)).toEqual({ ok: false, error })
  })

  it('n’accepte pas un code mal formé comme un succès', async () => {
    const { deps: d } = deps({
      post: () => Promise.resolve({ ok: true, value: { code: 'pas-un-code' } }),
    })
    expect(await sendSubmission(d)).toEqual({
      ok: false,
      error: { code: 'internal', status: null },
    })
  })
})

describe('Turnstile', () => {
  afterEach(() => {
    delete window.turnstile
    document.head.querySelectorAll('script').forEach((s) => s.remove())
  })

  function fakeTurnstile(behaviour: 'token' | 'error' = 'token') {
    const log: string[] = []
    let options: Parameters<TurnstileApi['render']>[1] | undefined
    const api: TurnstileApi = {
      render: (_container, o) => {
        options = o
        log.push(`render:${o.action}:${o.appearance}`)
        return 'w1'
      },
      execute: () => {
        log.push('execute')
        queueMicrotask(() => {
          if (behaviour === 'token') options?.callback('jeton-neuf')
          else options?.['error-callback']()
        })
      },
      reset: () => log.push('reset'),
      remove: () => log.push('remove'),
    }
    window.turnstile = api
    return log
  }

  it('rend le widget une fois, le réinitialise avant chaque jeton, et le retire', async () => {
    const log = fakeTurnstile()
    const verifier = createVerifier(document.createElement('div'), '1x00000000000000000000AA')
    expect(await verifier.token()).toBe('jeton-neuf')
    expect(await verifier.token()).toBe('jeton-neuf')
    verifier.dispose()
    expect(log).toEqual([
      'render:submit:interaction-only',
      'reset',
      'execute',
      'reset',
      'execute',
      'remove',
    ])
  })

  it('rejette si Turnstile signale une erreur ou si la clé du site manque', async () => {
    fakeTurnstile('error')
    const verifier = createVerifier(document.createElement('div'), 'cle')
    await expect(verifier.token()).rejects.toThrow('turnstile_error')
    await expect(createVerifier(document.createElement('div'), '').token()).rejects.toThrow(
      'turnstile_config',
    )
  })

  it('charge le script une seule fois et permet un nouvel essai après un échec', async () => {
    const first = loadTurnstile()
    const script = document.head.querySelector('script')
    expect(script?.getAttribute('src')).toBe(TURNSTILE_SRC)
    expect(loadTurnstile()).toBe(first)
    script?.dispatchEvent(new Event('error'))
    await expect(first).rejects.toThrow('turnstile_load')
    const second = loadTurnstile()
    expect(second).not.toBe(first)
    window.turnstile = {} as TurnstileApi
    document.head.querySelector('script')?.dispatchEvent(new Event('load'))
    await expect(second).resolves.toBe(window.turnstile)
  })
})
