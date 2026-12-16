// Réponses fictives de get_challenges (contrat Challenges, ADR-010) pour les tests unitaires, E2E
// et le mode maquette. Dates relatives à l'instant donné. Pas un test.
import type {
  ChallengeOptions,
  ChallengeStats,
  ChallengeSummary,
  Challenges,
} from '../../shared/api-types.ts'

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

// ---- Défis de vote (ADR-013 à ADR-016) ----

export const DUEL_TITLE = 'Qui doit monter sur scène ?'
export const ENTRANCE_TITLE = "La chanson d'entrée"

/** Un défi de set-list en cours, un duel de guests (id 4) et une chanson d'entrée (id 5) ouverts. */
export const challengesWithVotes = (now = Date.now()): Challenges => {
  const setlist = challengeAt(now, { status: 'active', kind: 'setlist' })
  const duel = challengeAt(now, {
    status: 'active',
    id: 4,
    kind: 'guest_duel',
    title: DUEL_TITLE,
    description: 'Deux guests, un seul choix : un souhait de fan.',
    participations: 42,
  })
  const entrance = challengeAt(now, {
    status: 'active',
    id: 5,
    kind: 'entrance_song',
    title: ENTRANCE_TITLE,
    description: 'Le titre qui doit lancer le concert.',
    participations: 8,
  })
  return {
    computedAt: iso(now),
    current: setlist,
    next: null,
    history: [],
    active: [setlist, duel, entrance],
    upcoming: [],
  }
}

export const duelOptions = (): ChallengeOptions => ({
  challengeId: 4,
  kind: 'guest_duel',
  options: [
    { id: 41, position: 1, guestId: 1, trackId: null, label: 'Artiste Test Alpha', detail: null },
    { id: 42, position: 2, guestId: 2, trackId: null, label: 'Artiste Test Bêta', detail: null },
  ],
})

export const entranceOptions = (): ChallengeOptions => ({
  challengeId: 5,
  kind: 'entrance_song',
  options: ['Gaffer au sol', 'Éclaté', 'Nuit de stade'].map((label, i) => ({
    id: 51 + i,
    position: i + 1,
    guestId: null,
    trackId: i + 1,
    label,
    detail: 'Projet test',
  })),
})

/** Duel publié : 42 participations, 61,9 % / 38,1 %. */
export const duelStatsFull = (now = Date.now()): ChallengeStats => ({
  challengeId: 4,
  computedAt: iso(now),
  kind: 'guest_duel',
  totals: { participations: 42, trackSelections: 0 },
  top: null,
  ranking: null,
  guests: null,
  options: [
    { optionId: 41, label: 'Artiste Test Alpha', responses: 26, percent: 61.9 },
    { optionId: 42, label: 'Artiste Test Bêta', responses: 16, percent: 38.1 },
  ],
})

/** Chanson d'entrée sous le seuil : 8 participations, pas de répartition. */
export const entranceStatsWaiting = (now = Date.now()): ChallengeStats => ({
  challengeId: 5,
  computedAt: iso(now),
  kind: 'entrance_song',
  totals: { participations: 8, trackSelections: 0 },
  top: null,
  ranking: null,
  guests: null,
  options: null,
})

// ---- Questions des Ultras (ADR-017, ADR-018) ----

export const POLL_TITLE = 'Trois guests pour le stade'

const pollRule = {
  answerSource: 'guests' as const,
  minSelections: 2,
  maxSelections: 3,
  selectionMode: 'multiple' as const,
}

/** Les votes de `challengesWithVotes`, plus une question sur les guests (id 6) : 2 à 3 choix. */
export const challengesWithPoll = (now = Date.now()): Challenges => {
  const data = challengesWithVotes(now)
  const poll = challengeAt(now, {
    status: 'active',
    id: 6,
    kind: 'poll',
    title: POLL_TITLE,
    description: 'Choisis de 2 à 3 guests que tu veux voir avec Himra.',
    participations: 12,
    ...pollRule,
  })
  return { ...data, active: [...(data.active ?? []), poll] }
}

export const pollOptions = (): ChallengeOptions => ({
  challengeId: 6,
  kind: 'poll',
  ...pollRule,
  options: [
    'Artiste Test Alpha',
    'Artiste Test Bêta',
    'Artiste Test Gamma',
    'Artiste Test Delta',
  ].map((label, i) => ({
    id: 61 + i,
    position: i + 1,
    guestId: i + 1,
    trackId: null,
    label,
    detail: null,
  })),
})

/** 12 participations, 30 choix : la somme des pourcentages dépasse 100 (DEF-18). */
export const pollStatsFull = (now = Date.now()): ChallengeStats => ({
  challengeId: 6,
  computedAt: iso(now),
  kind: 'poll',
  ...pollRule,
  totals: { participations: 12, trackSelections: 0, selections: 30 },
  top: null,
  ranking: null,
  guests: null,
  options: [
    { optionId: 61, label: 'Artiste Test Alpha', responses: 10, percent: 83.3 },
    { optionId: 62, label: 'Artiste Test Bêta', responses: 9, percent: 75 },
    { optionId: 63, label: 'Artiste Test Gamma', responses: 7, percent: 58.3 },
    { optionId: 64, label: 'Artiste Test Delta', responses: 4, percent: 33.3 },
  ],
})
