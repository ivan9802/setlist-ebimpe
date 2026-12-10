// Défis de vote (ADR-013 à 016) : règles des options, clé de série, schéma du vote.
import { describe, expect, it } from 'vitest'
import type { ChallengeInput } from '../../shared/admin-contracts.ts'
import { challengeInputIssues, optionsIssue, selectionIssue } from '../../shared/challenges.ts'
import { VoteSchema, voteOptionIds } from '../../shared/schemas.ts'
import { responsesCsvRows } from '../../src/features/admin/challenges.ts'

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

describe('moteur de défis configurables (ADR-017, ADR-018)', () => {
  const vote = { idempotencyKey: crypto.randomUUID(), turnstileToken: 'jeton', website: '' }

  it("options d'une question : cible fixée par la source, de 2 à 60", () => {
    const tracks = Array.from({ length: 60 }, (_, i) => track(i + 1))
    expect(optionsIssue('poll', tracks.slice(0, 2), 'tracks')).toBeNull()
    expect(optionsIssue('poll', tracks, 'tracks')).toBeNull()
    expect(optionsIssue('poll', [...tracks, track(61)], 'tracks')).toBe('too_many')
    expect(optionsIssue('poll', [track(1)], 'tracks')).toBe('too_few')
    expect(optionsIssue('poll', [guest(1), guest(2)], 'tracks')).toBe('wrong_target')
    expect(optionsIssue('poll', [guest(1), guest(2)], 'guests')).toBeNull()
    expect(optionsIssue('poll', [guest(1), guest(2)])).toBe('wrong_target')
  })

  it('bornes : choix unique, multiple fixe, multiple borné', () => {
    expect(selectionIssue(1, 1, 5)).toBeNull()
    expect(selectionIssue(3, 3, 5)).toBeNull()
    expect(selectionIssue(1, 5, 6)).toBeNull()
    expect(selectionIssue(0, 1)).toBe('min_invalid')
    expect(selectionIssue(1.5, 2)).toBe('min_invalid')
    expect(selectionIssue(3, 2)).toBe('max_below_min')
    expect(selectionIssue(1, 61)).toBe('max_too_high')
    expect(selectionIssue(3, 3, 2)).toBe('max_over_options')
  })

  it('participation : 1 à 60 choix sans doublon, ou l’ancien optionId seul', () => {
    const ok = (body: object) => VoteSchema.safeParse({ ...vote, ...body }).success
    expect(ok({ optionIds: [12, 15, 18] })).toBe(true)
    expect(ok({ optionId: 12 })).toBe(true)
    expect(ok({ optionIds: [12, 12] })).toBe(false)
    expect(ok({ optionIds: [] })).toBe(false)
    expect(ok({ optionIds: Array.from({ length: 61 }, (_, i) => i + 1) })).toBe(false)
    expect(ok({ optionIds: [12], optionId: 12 })).toBe(false)
    expect(ok({})).toBe(false)
  })

  it('voteOptionIds : les choix quel que soit le corps reçu', () => {
    const parse = (body: object) => VoteSchema.parse({ ...vote, ...body })
    expect(voteOptionIds(parse({ optionIds: [3, 1] }))).toEqual([3, 1])
    expect(voteOptionIds(parse({ optionId: 7 }))).toEqual([7])
  })

  it('export CSV : une ligne par participation, choix séparés par « | »', () => {
    const options = [
      { id: 1, position: 1, guestId: null, trackId: 11, label: 'Un' },
      { id: 2, position: 2, guestId: null, trackId: 12, label: 'Deux' },
    ]
    const rows = responsesCsvRows(
      [
        { id: 9, optionId: null, optionIds: [1, 2], status: 'valid', createdAt: 'd' },
        { id: 8, optionId: 2, status: 'excluded', createdAt: 'd' },
      ],
      options,
    )
    expect(rows.slice(1)).toEqual([
      [9, '1|2', 'Un | Deux', 'valid', 'd'],
      [8, '2', 'Deux', 'excluded', 'd'],
    ])
  })
})
