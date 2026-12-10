// Votes côté client (ADR-013 à ADR-016) : envoi, clé d'idempotence, votes ouverts à l'accueil.
import { describe, expect, it, vi } from 'vitest'
import {
  activeVotes,
  allChallenges,
  challengeView,
} from '../../src/features/challenges/useChallenges.ts'
import { keepsKey, localVoteRejection, sendVote } from '../../src/features/votes/vote.ts'
import { DUEL_TITLE, challengeAt, challengesWithVotes } from '../fixtures/challenges-public.ts'

const KEY = '7b0e6a1e-3c1f-4c55-9a51-1f3d2e4b5c6d'
const base = { optionIds: [41], idempotencyKey: KEY, website: '' }

describe('sendVote', () => {
  it('jeton Turnstile puis POST, réponse du serveur rendue telle quelle', async () => {
    const value = { optionIds: [41], optionId: 41 }
    const post = vi.fn().mockResolvedValue({ ok: true, value })
    const result = await sendVote({ ...base, getToken: () => Promise.resolve('jeton'), post })
    expect(result).toEqual({ ok: true, value })
    expect(post).toHaveBeenCalledWith({
      optionIds: [41],
      idempotencyKey: KEY,
      turnstileToken: 'jeton',
      website: '',
    })
  })

  it('champ piège rempli : refus local, ni Turnstile ni POST', async () => {
    const getToken = vi.fn()
    const post = vi.fn()
    const result = await sendVote({ ...base, website: 'x', getToken, post })
    expect(result).toEqual({ ok: false, error: { code: 'verification', status: null } })
    expect(getToken).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
  })

  it('Turnstile en échec : verification, rien n’est posté', async () => {
    const post = vi.fn()
    const result = await sendVote({ ...base, getToken: () => Promise.reject(new Error()), post })
    expect(result.ok || result.error.code).toBe('verification')
    expect(post).not.toHaveBeenCalled()
  })

  it('plusieurs choix envoyés dans l’ordre, rendus par le serveur', async () => {
    const value = { optionIds: [43, 41, 42], optionId: 43 }
    const post = vi.fn().mockResolvedValue({ ok: true, value })
    const result = await sendVote({
      ...base,
      optionIds: [43, 41, 42],
      getToken: () => Promise.resolve('j'),
      post,
    })
    expect(result).toEqual({ ok: true, value })
    expect(post.mock.calls[0]?.[0]).toMatchObject({ optionIds: [43, 41, 42] })
  })

  it.each([{}, { optionIds: [] }, { optionIds: [1.5] }, { optionId: 41 }])(
    'réponse sans liste de choix entiers (%o) : internal',
    async (value) => {
      const post = vi.fn().mockResolvedValue({ ok: true, value })
      const result = await sendVote({ ...base, getToken: () => Promise.resolve('j'), post })
      expect(result.ok || result.error.code).toBe('internal')
    },
  )

  it.each([[[0]], [[]], [[41, 41]]])('choix %o refusés localement avec fields.optionIds', (ids) => {
    expect(localVoteRejection({ ...base, optionIds: ids, turnstileToken: 'j' })).toEqual({
      code: 'validation',
      status: null,
      fields: { optionIds: 'invalid' },
    })
  })
})

describe('keepsKey (ADR-016)', () => {
  it('même clé après une panne, clé neuve après un refus', () => {
    expect(keepsKey({ code: 'network', status: null })).toBe(true)
    expect(keepsKey({ code: 'unavailable', status: 503 })).toBe(true)
    expect(keepsKey({ code: 'challenge_closed', status: 409 })).toBe(false)
    expect(keepsKey({ code: 'rate_limited', status: 429 })).toBe(false)
  })
})

describe('votes ouverts', () => {
  const now = Date.now()

  it('active : seuls les votes en cours, défi de set-list exclu', () => {
    const votes = activeVotes(challengesWithVotes(now), now)
    expect(votes.map((v) => v.id)).toEqual([4, 5])
  })

  it('un vote dont la fin est passée quitte la liste sans nouvelle lecture', () => {
    const data = challengesWithVotes(now)
    expect(activeVotes(data, now + 23 * 3600 * 1000)).toEqual([])
  })

  it('réponse ancienne sans active : aucun vote, pas d’erreur', () => {
    const old = challengesWithVotes(now)
    delete old.active
    delete old.upcoming
    expect(activeVotes(old, now)).toEqual([])
  })

  it('le défi du jour ignore les votes, même terminés dans history', () => {
    const vote = challengeAt(now, { status: 'completed', id: 9, kind: 'guest_duel' })
    const view = challengeView({ computedAt: '', current: null, next: null, history: [vote] }, now)
    expect(view.kind).toBe('none')
  })

  it('allChallenges retrouve un vote par son identifiant', () => {
    const found = allChallenges(challengesWithVotes(now)).find((c) => c.id === 4)
    expect(found?.title).toBe(DUEL_TITLE)
  })
})
