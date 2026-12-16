// Règles des défis quotidiens partagées par le navigateur et l'admin (ADR-010).
// La base reste la référence : `private.challenge_status` décide de l'état, `admin_save_challenge`
// valide la saisie. Ces fonctions servent l'affichage (bascule à l'heure dite sans attendre le
// cache) et la validation de confort du formulaire.
import type { ChallengeInput, ChallengeState, ChallengeStatus } from './admin-contracts.ts'
import type { AnswerSource, ChallengeKind } from './api-types.ts'
import {
  CHALLENGE_DESCRIPTION_MAX,
  CHALLENGE_TITLE_MAX,
  CHALLENGE_TITLE_MIN,
  ENTRANCE_SONG_OPTIONS_MAX,
  ENTRANCE_SONG_OPTIONS_MIN,
  GUEST_DUEL_OPTIONS,
  MAX_SELECTIONS,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  SERIES_KEY_PATTERN,
} from './constants.ts'

type Timed = { state: ChallengeState; startsAt: string | null; endsAt: string | null }

/**
 * Même règle que `private.challenge_status` : début inclus, fin exclue. Un défi programmé sans
 * dates n'existe pas en base (contrainte) ; il est traité ici comme un brouillon.
 */
export function challengeStatusAt(challenge: Timed, now: Date = new Date()): ChallengeStatus {
  if (challenge.state !== 'scheduled') return challenge.state
  if (challenge.startsAt === null || challenge.endsAt === null) return 'draft'
  const t = now.getTime()
  if (t < Date.parse(challenge.startsAt)) return 'scheduled'
  if (t < Date.parse(challenge.endsAt)) return 'active'
  return 'completed'
}

export type ChallengeInputField =
  'title' | 'description' | 'startsAt' | 'endsAt' | 'focus' | 'seriesKey'
export type ChallengeInputIssue = 'required' | 'too_short' | 'too_long' | 'invalid' | 'before_start'

/** Erreurs de saisie, champ par champ. Les dates ne sont exigées que pour publier. */
export function challengeInputIssues(
  input: ChallengeInput,
  { forPublish }: { forPublish: boolean },
): Partial<Record<ChallengeInputField, ChallengeInputIssue>> {
  const issues: Partial<Record<ChallengeInputField, ChallengeInputIssue>> = {}
  const title = input.title.trim()
  const description = input.description.trim()

  if (title.length === 0) issues.title = 'required'
  else if (title.length < CHALLENGE_TITLE_MIN) issues.title = 'too_short'
  else if (title.length > CHALLENGE_TITLE_MAX) issues.title = 'too_long'

  if (description.length === 0) issues.description = 'required'
  else if (description.length > CHALLENGE_DESCRIPTION_MAX) issues.description = 'too_long'

  const start = input.startsAt === null ? null : Date.parse(input.startsAt)
  const end = input.endsAt === null ? null : Date.parse(input.endsAt)
  if (start === null) {
    if (forPublish) issues.startsAt = 'required'
  } else if (Number.isNaN(start)) issues.startsAt = 'invalid'
  if (end === null) {
    if (forPublish) issues.endsAt = 'required'
  } else if (Number.isNaN(end)) issues.endsAt = 'invalid'
  else if (start !== null && !Number.isNaN(start) && end <= start) issues.endsAt = 'before_start'

  const kind = input.kind ?? 'setlist'
  const series = input.seriesKey ?? kind
  if (!new RegExp(SERIES_KEY_PATTERN).test(series)) issues.seriesKey = 'invalid'
  else if (kind === 'setlist' && series !== 'setlist') issues.seriesKey = 'invalid'

  return issues
}

/**
 * ADR-015, ADR-017 : nombre et cible des options de chaque type. La cible d'une question (`poll`)
 * vient de sa source. La base applique les mêmes règles (`admin_publish_challenge`, déclencheur
 * de `challenge_options`).
 */
export const OPTION_RULES: Record<
  ChallengeKind,
  { min: number; max: number; target: 'guest' | 'track' | null }
> = {
  setlist: { min: 0, max: 0, target: null },
  guest_duel: { min: GUEST_DUEL_OPTIONS, max: GUEST_DUEL_OPTIONS, target: 'guest' },
  entrance_song: {
    min: ENTRANCE_SONG_OPTIONS_MIN,
    max: ENTRANCE_SONG_OPTIONS_MAX,
    target: 'track',
  },
  poll: { min: POLL_OPTIONS_MIN, max: POLL_OPTIONS_MAX, target: null },
}

export type OptionsIssue = 'too_few' | 'too_many' | 'wrong_target' | 'duplicate'

/** Erreur des options d'un défi avant publication, ou null si elles conviennent. */
export function optionsIssue(
  kind: ChallengeKind,
  options: readonly { guestId: number | null; trackId: number | null }[],
  source: AnswerSource | null = null,
): OptionsIssue | null {
  const rule = OPTION_RULES[kind]
  const target =
    rule.target ?? (source === 'guests' ? 'guest' : source === 'tracks' ? 'track' : null)
  const ok = (o: { guestId: number | null; trackId: number | null }) =>
    target === 'guest'
      ? o.guestId !== null && o.trackId === null
      : target === 'track' && o.trackId !== null && o.guestId === null
  if (!options.every(ok)) return 'wrong_target'
  const ids = options.map((o) => o.guestId ?? o.trackId)
  if (new Set(ids).size !== ids.length) return 'duplicate'
  if (options.length < rule.min) return 'too_few'
  if (options.length > rule.max) return 'too_many'
  return null
}

export type SelectionIssue = 'min_invalid' | 'max_below_min' | 'max_too_high' | 'max_over_options'

/**
 * ADR-017 : bornes d'une question, mêmes règles que `admin_save_challenge` et
 * `admin_publish_challenge`. `optionCount` : nombre d'options choisies, s'il est connu. Choix
 * unique : `min = max = 1`.
 */
export function selectionIssue(
  min: number,
  max: number,
  optionCount: number | null = null,
): SelectionIssue | null {
  if (!Number.isInteger(min) || min < 1 || min > MAX_SELECTIONS) return 'min_invalid'
  if (!Number.isInteger(max) || max < min) return 'max_below_min'
  if (max > MAX_SELECTIONS) return 'max_too_high'
  if (optionCount !== null && max > optionCount) return 'max_over_options'
  return null
}
