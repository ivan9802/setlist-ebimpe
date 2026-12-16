// Défis quotidiens (ADR-010) : état calculé à l'heure, validation de la saisie admin.
import { describe, expect, it } from 'vitest'
import type { ChallengeInput } from '../../shared/admin-contracts.ts'
import { challengeInputIssues, challengeStatusAt } from '../../shared/challenges.ts'
import { CHALLENGE_DESCRIPTION_MAX, CHALLENGE_TITLE_MAX } from '../../shared/constants.ts'
import { SQL_ERROR_MAP } from '../../shared/errors.ts'
import { messageFor } from '../../src/lib/messages.fr.ts'

// Abidjan est en UTC+0 toute l'année : l'heure affichée est l'heure UTC.
const day = { startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-11T00:00:00Z' }
const at = (iso: string) => new Date(iso)

describe('challengeStatusAt (même règle que private.challenge_status)', () => {
  it.each([
    ['2026-12-09T23:59:59Z', 'scheduled'],
    ['2026-12-10T00:00:00Z', 'active'],
    ['2026-12-10T23:59:59Z', 'active'],
    ['2026-12-11T00:00:00Z', 'completed'],
  ] as const)('défi publié, à %s → %s', (now, expected) => {
    expect(challengeStatusAt({ state: 'scheduled', ...day }, at(now))).toBe(expected)
  })

  it('un brouillon ou un défi annulé ne dépend pas de l’heure', () => {
    const now = at('2026-12-10T12:00:00Z')
    expect(challengeStatusAt({ state: 'draft', ...day }, now)).toBe('draft')
    expect(challengeStatusAt({ state: 'cancelled', ...day }, now)).toBe('cancelled')
  })

  it('un défi publié sans dates est traité comme un brouillon', () => {
    expect(challengeStatusAt({ state: 'scheduled', startsAt: null, endsAt: null })).toBe('draft')
  })
})

describe('challengeInputIssues', () => {
  const valid: ChallengeInput = {
    id: null,
    title: 'Ton set de 5 titres pour ouvrir le concert',
    description: 'Cinq titres, dans l’ordre où tu veux les entendre en entrant dans la salle.',
    ...day,
  }

  it('accepte une saisie complète', () => {
    expect(challengeInputIssues(valid, { forPublish: true })).toEqual({})
  })

  it('un brouillon peut rester sans dates, pas une publication', () => {
    const undated = { ...valid, startsAt: null, endsAt: null }
    expect(challengeInputIssues(undated, { forPublish: false })).toEqual({})
    expect(challengeInputIssues(undated, { forPublish: true })).toEqual({
      startsAt: 'required',
      endsAt: 'required',
    })
  })

  it('refuse une fin avant ou égale au début', () => {
    const issues = challengeInputIssues({ ...valid, endsAt: day.startsAt }, { forPublish: true })
    expect(issues).toEqual({ endsAt: 'before_start' })
  })

  it('contrôle les longueurs après nettoyage des espaces', () => {
    expect(challengeInputIssues({ ...valid, title: '   ' }, { forPublish: false }).title).toBe(
      'required',
    )
    expect(challengeInputIssues({ ...valid, title: ' ab ' }, { forPublish: false }).title).toBe(
      'too_short',
    )
    expect(
      challengeInputIssues(
        { ...valid, title: 'x'.repeat(CHALLENGE_TITLE_MAX + 1) },
        {
          forPublish: false,
        },
      ).title,
    ).toBe('too_long')
    expect(
      challengeInputIssues(
        { ...valid, description: 'x'.repeat(CHALLENGE_DESCRIPTION_MAX + 1) },
        { forPublish: false },
      ).description,
    ).toBe('too_long')
  })

  it('signale une date illisible', () => {
    expect(
      challengeInputIssues({ ...valid, startsAt: 'demain' }, { forPublish: true }).startsAt,
    ).toBe('invalid')
  })
})

describe('défi clôturé : du code SQL au message (ADR-008, ADR-011)', () => {
  it('HUTE_CHALLENGE_CLOSED devient challenge_closed, avec une action proposée', () => {
    expect(SQL_ERROR_MAP.HUTE_CHALLENGE_CLOSED).toBe('challenge_closed')
    expect(messageFor('challenge_closed')).toMatch(/défi en cours/)
  })
})
