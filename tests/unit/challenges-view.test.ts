// Défi à afficher (ADR-010) : en cours d'abord, puis à venir, puis le dernier terminé ; une
// lecture un peu ancienne est corrigée par l'heure ; une réponse inattendue n'affiche rien.
import { describe, expect, it } from 'vitest'
import type { Challenges } from '../../shared/api-types.ts'
import {
  activeChallengeId,
  challengeView,
  nextChangeOf,
} from '../../src/features/challenges/useChallenges.ts'
import {
  challengesActive,
  challengesCompleted,
  challengesNone,
  challengesUpcoming,
} from '../fixtures/challenges-public.ts'

const NOW = Date.parse('2026-12-10T12:00:00Z')
const HOUR = 3600 * 1000

describe('challengeView', () => {
  it('aucun défi publié, ou pas encore de réponse : rien', () => {
    expect(challengeView(undefined, NOW)).toEqual({ kind: 'none' })
    expect(challengeView(challengesNone(NOW), NOW)).toEqual({ kind: 'none' })
  })

  it('le défi en cours passe avant le prochain et l’historique', () => {
    const view = challengeView(challengesActive(NOW), NOW)
    expect(view.kind).toBe('active')
    expect(view.kind !== 'none' && view.challenge.id).toBe(2)
  })

  it('sans défi en cours : le prochain, sinon le dernier terminé', () => {
    expect(challengeView(challengesUpcoming(NOW), NOW).kind).toBe('upcoming')
    expect(challengeView(challengesCompleted(NOW), NOW).kind).toBe('completed')
  })

  it('lecture ancienne corrigée par l’heure : la fin passée termine le défi, le début passé l’ouvre', () => {
    const data = challengesActive(NOW)
    // 23 h plus tard : le défi en cours est fini, le prochain (début à +10 h) est ouvert.
    const later = challengeView(data, NOW + 23 * HOUR)
    expect(later.kind).toBe('active')
    expect(later.kind !== 'none' && later.challenge.title).toBe('Le titre qui ferme le concert')
    // Le prochain seul, après son ouverture : en cours.
    expect(challengeView(challengesUpcoming(NOW), NOW + 11 * HOUR).kind).toBe('active')
    // Plus rien d'ouvert ni d'annoncé : le dernier terminé.
    expect(challengeView(challengesActive(NOW), NOW + 40 * HOUR).kind).toBe('completed')
  })

  it('réponse inattendue (champ manquant ou d’un autre type) : rien, sans erreur', () => {
    expect(challengeView({ campaign: {} } as unknown as Challenges, NOW)).toEqual({ kind: 'none' })
    expect(
      challengeView({ current: 'x', next: null, history: null } as unknown as Challenges, NOW),
    ).toEqual({ kind: 'none' })
  })
})

describe('échéances et défi transmis', () => {
  it('prochaine échéance : ouverture d’un défi à venir, fin d’un défi en cours', () => {
    const upcoming = challengeView(challengesUpcoming(NOW), NOW)
    expect(nextChangeOf(upcoming)).toBe(NOW + 10 * HOUR)
    const active = challengeView(challengesActive(NOW), NOW)
    expect(nextChangeOf(active)).toBe(NOW + 22 * HOUR)
    expect(nextChangeOf({ kind: 'none' })).toBeNull()
  })

  it('seul un défi en cours est transmis avec la set-list (ADR-011)', () => {
    expect(activeChallengeId(challengesActive(NOW), NOW)).toBe(2)
    expect(activeChallengeId(challengesUpcoming(NOW), NOW)).toBeNull()
    expect(activeChallengeId(challengesCompleted(NOW), NOW)).toBeNull()
  })
})
