// Défis quotidiens, écran admin (ADR-010, contrats-defis.md §4) : uniquement par les procédures
// admin_*_challenge, qui vérifient is_admin() et sont journalisées par audit_row. Aucune écriture
// directe sur la table. Les codes HUTE_CHALLENGE_* deviennent des clés de message.
import type { PostgrestError } from '@supabase/supabase-js'
import {
  CHALLENGE_SQL_ERRORS,
  type AdminChallenge,
  type ChallengeFailure,
  type ChallengeInput,
} from '../../../shared/admin-contracts.ts'
import type { ChallengeInputField } from '../../../shared/challenges.ts'
import { adminClient } from './client.ts'
import { failureOf, type AdminFailure, type Db } from './data.ts'

export type { AdminChallenge, ChallengeInput }

/** Échec d'une procédure de défi : échec général, ou règle propre aux défis. */
export type ChallengeError = {
  failure: AdminFailure | Exclude<ChallengeFailure, 'forbidden' | 'not_found'>
  /** Champ visé quand la base le précise (détail JSON de HUTE_CHALLENGE_INVALID ou _LOCKED). */
  field?: ChallengeInputField
}

export type ChallengeResult<T> = { ok: true; value: T } | { ok: false; error: ChallengeError }

const FIELDS: readonly ChallengeInputField[] = [
  'title',
  'description',
  'startsAt',
  'endsAt',
  'focus',
]

function fieldOf(details: string | null | undefined): ChallengeInputField | undefined {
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
    }),
  )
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
export function availableActions(c: Pick<AdminChallenge, 'status' | 'participations'>): {
  edit: boolean
  publish: boolean
  close: boolean
  cancel: boolean
} {
  const entries = c.participations.valid + c.participations.excluded
  return {
    edit: c.status === 'draft' || c.status === 'scheduled' || c.status === 'active',
    publish: c.status === 'draft',
    close: c.status === 'active',
    // Un défi publié par erreur se retire tant qu'il n'a reçu aucune set-list.
    cancel:
      (c.status === 'draft' || c.status === 'scheduled' || c.status === 'active') && entries === 0,
  }
}
