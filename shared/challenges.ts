// Règles des défis quotidiens partagées par le navigateur et l'admin (ADR-010).
// La base reste la référence : `private.challenge_status` décide de l'état, `admin_save_challenge`
// valide la saisie. Ces fonctions servent l'affichage (bascule à l'heure dite sans attendre le
// cache) et la validation de confort du formulaire.
import type { ChallengeInput, ChallengeState, ChallengeStatus } from './admin-contracts.ts'
import { CHALLENGE_DESCRIPTION_MAX, CHALLENGE_TITLE_MAX, CHALLENGE_TITLE_MIN } from './constants.ts'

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

export type ChallengeInputField = 'title' | 'description' | 'startsAt' | 'endsAt' | 'focus'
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

  return issues
}
