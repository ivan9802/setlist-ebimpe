// Réponses fictives de get_challenges (contrat Challenges, ADR-010) pour les tests unitaires, E2E
// et le mode maquette. Dates relatives à l'instant donné. Pas un test.
import type { ChallengeStats, ChallengeSummary, Challenges } from '../../shared/api-types.ts'

const HOUR = 3600 * 1000
const iso = (ms: number) => new Date(ms).toISOString()

export const ACTIVE_CHALLENGE_TITLE = 'Cinq titres, pas un de plus'
export const GUESTS_CHALLENGE_TITLE = 'Un seul guest, lequel ?'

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

/** Sprint G3 : défi en cours qui porte sur les guests. */
export const challengesGuestsActive = (now = Date.now()): Challenges => ({
  computedAt: iso(now),
  current: challengeAt(now, {
    status: 'active',
    title: GUESTS_CHALLENGE_TITLE,
    description: 'Garde un seul guest : celui que tu veux le plus voir sur scène.',
    focus: 'guests',
  }),
  next: null,
  history: [],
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

/** Résultats publiés (au moins 10 set-lists) : 7 titres classés, top 5 = 5 premiers. */
export const challengeStatsFull = (id = 2, now = Date.now()): ChallengeStats => {
  const ranking = [
    'Gaffer au sol',
    'Éclaté',
    'Nuit de stade',
    'Ebimpé debout',
    'Tribune nord',
    'Dernier rappel',
    'Lumière froide',
  ].map((title, i) => ({ trackId: i + 1, title, selections: 90 - i * 10, firstPositions: 7 - i }))
  return {
    challengeId: id,
    computedAt: iso(now),
    totals: { participations: 137, trackSelections: 420 },
    top: ranking.slice(0, 5),
    ranking,
    guests: [
      { guestId: 1, name: 'Artiste Test Alpha', selections: 82, percent: 59.9 },
      { guestId: 2, name: 'Artiste Test Bêta', selections: 41, percent: 29.9 },
      { guestId: 3, name: 'Artiste Test Gamma', selections: 9, percent: 6.6 },
    ],
  }
}

/** Moins de 10 set-lists : totaux seuls (DEF-3). */
export const challengeStatsWaiting = (id = 2, now = Date.now()): ChallengeStats => ({
  challengeId: id,
  computedAt: iso(now),
  totals: { participations: 4, trackSelections: 12 },
  top: null,
  ranking: null,
  guests: null,
})
