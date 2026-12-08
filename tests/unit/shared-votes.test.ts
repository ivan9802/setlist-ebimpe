// Défis de vote (ADR-013 à 016) : règles des options, clé de série, schéma du vote.
import { describe, expect, it } from 'vitest'
import type { ChallengeInput } from '../../shared/admin-contracts.ts'
import { challengeInputIssues, optionsIssue } from '../../shared/challenges.ts'
import { VoteSchema } from '../../shared/schemas.ts'

const guest = (guestId: number) => ({ guestId, trackId: null })
const track = (trackId: number) => ({ guestId: null, trackId })

describe('optionsIssue (ADR-015)', () => {
  it('duel : exactement deux guests distincts', () => {
    expect(optionsIssue('guest_duel', [guest(1), guest(2)])).toBeNull()
    expect(optionsIssue('guest_duel', [guest(1)])).toBe('too_few')
    expect(optionsIssue('guest_duel', [guest(1), guest(2), guest(3)])).toBe('too_many')
    expect(optionsIssue('guest_duel', [guest(1), guest(1)])).toBe('duplicate')
    expect(optionsIssue('guest_duel', [guest(1), track(2)])).toBe('wrong_target')
  })

  it("chanson d'entrée : de 2 à 20 titres", () => {
    expect(optionsIssue('entrance_song', [track(1), track(2)])).toBeNull()
    expect(optionsIssue('entrance_song', [track(1)])).toBe('too_few')
    const many = Array.from({ length: 21 }, (_, i) => track(i + 1))
    expect(optionsIssue('entrance_song', many)).toBe('too_many')
    expect(optionsIssue('entrance_song', many.slice(0, 20))).toBeNull()
    expect(optionsIssue('entrance_song', [track(1), guest(2)])).toBe('wrong_target')
  })

  it('set-list : aucune option', () => {
    expect(optionsIssue('setlist', [])).toBeNull()
    expect(optionsIssue('setlist', [track(1)])).toBe('wrong_target')
  })
})

describe('clé de série (ADR-013)', () => {
  const base: ChallengeInput = {
    id: null,
    title: 'Le duel du soir',
    description: 'Qui avec Himra ?',
    startsAt: null,
    endsAt: null,
  }
  const issue = (input: Partial<ChallengeInput>) =>
    challengeInputIssues({ ...base, ...input }, { forPublish: false }).seriesKey

  it('vaut le type par défaut', () => {
    expect(issue({})).toBeUndefined()
    expect(issue({ kind: 'guest_duel' })).toBeUndefined()
  })
  it('accepte une série propre à un vote', () => {
    expect(issue({ kind: 'guest_duel', seriesKey: 'duel-soir' })).toBeUndefined()
  })
  it('refuse un format invalide et une autre série pour la set-list', () => {
    expect(issue({ kind: 'guest_duel', seriesKey: 'Duel Soir' })).toBe('invalid')
    expect(issue({ kind: 'guest_duel', seriesKey: '' })).toBe('invalid')
    expect(issue({ kind: 'setlist', seriesKey: 'autre' })).toBe('invalid')
  })
})

describe('VoteSchema (ADR-014)', () => {
  const vote = {
    optionId: 12,
    idempotencyKey: '7b0e6a1e-3c1f-4c55-9a51-1f3d2e4b5c6d',
    turnstileToken: 'jeton',
    website: '',
  }
  it('accepte un vote complet', () => {
    expect(VoteSchema.safeParse(vote).success).toBe(true)
  })
  it.each([
    ['option nulle', { optionId: 0 }],
    ['option décimale', { optionId: 1.5 }],
    ['option hors integer', { optionId: 2_147_483_648 }],
    ['clé qui n’est pas un UUID v4', { idempotencyKey: 'abc' }],
    ['jeton vide', { turnstileToken: '' }],
    ['champ piège rempli', { website: 'x' }],
    ['champ en trop', { nickname: 'ULTRA' }],
  ])('refuse : %s', (_, change) => {
    expect(VoteSchema.safeParse({ ...vote, ...change }).success).toBe(false)
  })
})
