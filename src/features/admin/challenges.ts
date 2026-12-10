// Défis quotidiens, écran admin (ADR-010, contrats-defis.md §4) : uniquement par les procédures
// admin_*_challenge, qui vérifient is_admin() et sont journalisées par audit_row. Aucune écriture
// directe sur la table. Les codes HUTE_CHALLENGE_* deviennent des clés de message.
import type { PostgrestError } from '@supabase/supabase-js'
import {
  CHALLENGE_SQL_ERRORS,
  type AdminChallenge,
  type AdminChallengeOption,
  type AdminChallengeResponse,
  type AdminChallengeResults,
  type AdminChallengeTimeline,
  type ChallengeFailure,
  type ChallengeInput,
} from '../../../shared/admin-contracts.ts'
import type { ChallengeInputField } from '../../../shared/challenges.ts'
import { adminClient } from './client.ts'
import { failureOf, type AdminFailure, type Db } from './data.ts'

export type {
  AdminChallenge,
  AdminChallengeOption,
  AdminChallengeResponse,
  AdminChallengeResults,
  AdminChallengeTimeline,
  ChallengeInput,
}

/** Échec d'une procédure de défi : échec général, ou règle propre aux défis. */
export type ChallengeError = {
  failure: AdminFailure | Exclude<ChallengeFailure, 'forbidden' | 'not_found'>
  /** Champ visé quand la base le précise (détail JSON de HUTE_CHALLENGE_INVALID ou _LOCKED). */
  field?: ChallengeErrorField
}

/** Champs du formulaire, plus le type, les options et la règle d'un vote (ADR-015, ADR-017). */
export type ChallengeErrorField =
  ChallengeInputField | 'kind' | 'options' | 'answerSource' | 'minSelections' | 'maxSelections'

export type ChallengeResult<T> = { ok: true; value: T } | { ok: false; error: ChallengeError }

const FIELDS: readonly ChallengeErrorField[] = [
  'title',
  'description',
  'startsAt',
  'endsAt',
  'focus',
  'seriesKey',
  'kind',
  'options',
  'answerSource',
  'minSelections',
  'maxSelections',
]

function fieldOf(details: string | null | undefined): ChallengeErrorField | undefined {
  if (!details) return undefined
  try {
    const value: unknown = (JSON.parse(details) as { field?: unknown }).field
    return FIELDS.find((f) => f === value)
  } catch {
    return undefined
  }
}

export function challengeErrorOf(
  error: Pick<PostgrestError, 'code' | 'message' | 'details'> | null,
): ChallengeError {
  const known =
    error && error.message in CHALLENGE_SQL_ERRORS
      ? CHALLENGE_SQL_ERRORS[error.message as keyof typeof CHALLENGE_SQL_ERRORS]
      : null
  const failure = known ?? failureOf(error)
  const field = fieldOf(error?.details)
  return field ? { failure, field } : { failure }
}

async function call<T>(
  query: PromiseLike<{ data: unknown; error: PostgrestError | null }>,
): Promise<ChallengeResult<T>> {
  try {
    const { data, error } = await query
    if (error) return { ok: false, error: challengeErrorOf(error) }
    return { ok: true, value: data as T }
  } catch {
    return { ok: false, error: { failure: 'network' } }
  }
}

export function listChallenges(db: Db = adminClient()) {
  return call<AdminChallenge[]>(db.rpc('admin_list_challenges'))
}

export function saveChallenge(input: ChallengeInput, db: Db = adminClient()) {
  return call<AdminChallenge>(
    db.rpc('admin_save_challenge', {
      p_id: input.id,
      p_title: input.title,
      p_description: input.description,
      p_starts_at: input.startsAt,
      p_ends_at: input.endsAt,
      p_focus: input.focus ?? 'tracks',
      p_kind: input.kind ?? null,
      p_series_key: input.seriesKey?.trim() || null,
      p_answer_source: input.answerSource ?? null,
      p_min_selections: input.minSelections ?? null,
      p_max_selections: input.maxSelections ?? null,
    }),
  )
}

/** Options d'un brouillon de vote (ADR-015) : 2 guests, ou 2 à 20 morceaux, dans l'ordre. */
export function setChallengeOptions(
  id: number,
  options: readonly ({ guestId: number } | { trackId: number })[],
  db: Db = adminClient(),
) {
  return call<AdminChallenge>(
    db.rpc('admin_set_challenge_options', { p_id: id, p_options: options }),
  )
}

/** Participations d'un vote, les plus récentes d'abord (admin_list_responses). */
export function listResponses(id: number, db: Db = adminClient()) {
  return call<AdminChallengeResponse[]>(db.rpc('admin_list_responses', { p_id: id }))
}

/** Exclut une participation : elle sort aussitôt des compteurs ; action journalisée. */
export function excludeResponse(id: number, comment: string, db: Db = adminClient()) {
  return call<{ id: number; status: 'excluded' }>(
    db.rpc('admin_exclude_response', { p_id: id, p_comment: comment.trim() || null }),
  )
}

/** ADR-018 : choix d'une participation, y compris celles lues avant la migration du moteur. */
export const responseOptionIds = (r: AdminChallengeResponse): number[] =>
  r.optionIds ?? (r.optionId === null ? [] : [r.optionId])

/**
 * Export CSV des participations d'un vote : une ligne par participation, sans donnée personnelle.
 * Plusieurs choix : identifiants et libellés séparés par « | ».
 */
export function responsesCsvRows(
  responses: readonly AdminChallengeResponse[],
  options: readonly AdminChallengeOption[],
): (string | number)[][] {
  const label = new Map(options.map((o) => [o.id, o.label]))
  return [
    ['id', 'option_id', 'option', 'statut', 'date'],
    ...responses.map((r) => {
      const ids = responseOptionIds(r)
      return [
        r.id,
        ids.join('|'),
        ids.map((id) => label.get(id) ?? '').join(' | '),
        r.status,
        r.createdAt,
      ]
    }),
  ]
}

/** ADR-019 : résultats d'un vote pour l'admin, sans seuil. */
export function getChallengeResults(id: number, db: Db = adminClient()) {
  return call<AdminChallengeResults>(db.rpc('admin_challenge_results', { p_id: id }))
}

/** ADR-019 : participations valides par heure. */
export function getChallengeTimeline(id: number, db: Db = adminClient()) {
  return call<AdminChallengeTimeline>(db.rpc('admin_challenge_timeline', { p_id: id }))
}

/** Export CSV des résultats d'un vote : une ligne par option, dans l'ordre des options. */
export function resultsCsvRows(results: AdminChallengeResults): (string | number)[][] {
  return [
    ['position', 'option', 'participations', 'pourcentage', 'calcul'],
    ...results.options.map((o) => [
      o.position,
      o.label,
      o.responses,
      o.percent ?? '',
      results.computedAt,
    ]),
  ]
}

export type ChallengeTransition = 'publish' | 'close' | 'cancel'

const TRANSITION_RPC: Record<ChallengeTransition, string> = {
  publish: 'admin_publish_challenge',
  close: 'admin_close_challenge',
  cancel: 'admin_cancel_challenge',
}

export function transitionChallenge(
  id: number,
  transition: ChallengeTransition,
  db: Db = adminClient(),
) {
  return call<AdminChallenge>(db.rpc(TRANSITION_RPC[transition], { p_id: id }))
}

/** Actions proposées pour un défi, selon son état (mêmes règles que les procédures SQL). */
export function availableActions(
  c: Pick<AdminChallenge, 'status' | 'participations'> & Pick<Partial<AdminChallenge>, 'kind'>,
): {
  responses: boolean
  edit: boolean
  publish: boolean
  close: boolean
  cancel: boolean
} {
  const entries = c.participations.valid + c.participations.excluded
  return {
    // Un vote reçu par erreur peut être exclu ; la liste reste lisible après la clôture. Les
    // résultats détaillés suivent la même règle.
    responses: (c.kind ?? 'setlist') !== 'setlist' && c.status !== 'draft',
    edit: c.status === 'draft' || c.status === 'scheduled' || c.status === 'active',
    publish: c.status === 'draft',
    close: c.status === 'active',
    // Un défi publié par erreur se retire tant qu'il n'a reçu aucune set-list.
    cancel:
      (c.status === 'draft' || c.status === 'scheduled' || c.status === 'active') && entries === 0,
  }
}
