// Réponses fictives de get_challenges (contrat Challenges, ADR-010) pour les tests unitaires, E2E
// et le mode maquette. Dates relatives à l'instant donné. Pas un test.
import type { ChallengeSummary, Challenges } from '../../shared/api-types.ts'

const HOUR = 3600 * 1000
const iso = (ms: number) => new Date(ms).toISOString()

export const ACTIVE_CHALLENGE_TITLE = 'Cinq titres, pas un de plus'

export function challengeAt(
  now: number,
  patch: Partial<ChallengeSummary> & Pick<ChallengeSummary, 'status'>,
): ChallengeSummary {
  const base = {
    scheduled: { startsAt: iso(now + 10 * HOUR), endsAt: iso(now + 34 * HOUR) },
    active: { startsAt: iso(now - 2 * HOUR), endsAt: iso(now + 22 * HOUR) },
    completed: { startsAt: iso(now - 30 * HOUR), endsAt: iso(now - 6 * HOUR) },
  }[patch.status]
  return {
    id: patch.status === 'completed' ? 1 : patch.status === 'active' ? 2 : 3,
    title: ACTIVE_CHALLENGE_TITLE,
    description: 'Ta set-list idéale en cinq titres seulement.',
    participations: 137,
    ...base,
    ...patch,
  }
}

export const challengesNone = (now = Date.now()): Challenges => ({
  computedAt: iso(now),
  current: null,
  next: null,
  history: [],
})

export const challengesActive = (now = Date.now()): Challenges => ({
  computedAt: iso(now),
  current: challengeAt(now, { status: 'active' }),
  next: challengeAt(now, { status: 'scheduled', title: 'Le titre qui ferme le concert' }),
  history: [challengeAt(now, { status: 'completed', title: 'Le titre qui ouvre le concert' })],
})

export const challengesUpcoming = (now = Date.now()): Challenges => ({
  computedAt: iso(now),
  current: null,
  next: challengeAt(now, { status: 'scheduled', title: 'Le titre qui ferme le concert' }),
  history: [],
})

export const challengesCompleted = (now = Date.now()): Challenges => ({
  computedAt: iso(now),
  current: null,
  next: null,
  history: [challengeAt(now, { status: 'completed', title: 'Le titre qui ouvre le concert' })],
})
