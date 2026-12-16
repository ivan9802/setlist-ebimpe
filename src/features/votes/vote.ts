// Vote à un défi de vote (ADR-014, ADR-016, ADR-018 pour plusieurs choix), sans React : vérifier la
// requête avec le schéma partagé, obtenir un jeton Turnstile (action « vote »), puis poster.
// Chaque échec devient une ApiError traduisible.
import type { VoteRequest, VoteResponse } from '../../../shared/api-types.ts'
import { VoteSchema } from '../../../shared/schemas.ts'
import type { ApiError, Result } from '../../lib/api.ts'

/** Comme un dépôt : Turnstile, Worker puis base. */
export const VOTE_TIMEOUT_MS = 15_000

export type VoteDeps = {
  /** Les choix, dans l'ordre où le fan les a cochés. */
  optionIds: number[]
  idempotencyKey: string
  website: string
  /** Jeton Turnstile neuf ; une erreur vaut un échec de vérification. */
  getToken: () => Promise<string>
  post: (body: VoteRequest) => Promise<Result<VoteResponse>>
}

/** Ce que le navigateur sait refuser avant l'envoi, dans le vocabulaire du Worker. */
export function localVoteRejection(request: VoteRequest): ApiError | null {
  const parsed = VoteSchema.safeParse(request)
  if (parsed.success) return null
  const fields = new Set(parsed.error.issues.map((issue) => issue.path[0]))
  if (fields.has('website')) return { code: 'verification', status: null }
  return {
    code: 'validation',
    status: null,
    ...(fields.has('optionIds') || fields.has('optionId')
      ? { fields: { optionIds: 'invalid' } }
      : {}),
  }
}

export async function sendVote(deps: VoteDeps): Promise<Result<VoteResponse>> {
  const build = (turnstileToken: string): VoteRequest => ({
    optionIds: deps.optionIds,
    idempotencyKey: deps.idempotencyKey,
    turnstileToken,
    website: deps.website,
  })
  const rejected = localVoteRejection(build('pending'))
  if (rejected) return { ok: false, error: rejected }

  let token: string
  try {
    token = await deps.getToken()
  } catch {
    return { ok: false, error: { code: 'verification', status: null } }
  }
  const result = await deps.post(build(token))
  const ids: unknown = result.ok ? result.value?.optionIds : null
  if (result.ok && !(Array.isArray(ids) && ids.length > 0 && ids.every(Number.isInteger))) {
    return { ok: false, error: { code: 'internal', status: null } }
  }
  return result
}

/**
 * ADR-016 : la même clé n'est renvoyée qu'après une panne (le vote est peut-être déjà compté).
 * Après un vote confirmé ou un refus du serveur, le vote suivant reçoit une clé neuve.
 */
export function keepsKey(error: ApiError): boolean {
  return error.code === 'network' || error.code === 'unavailable' || error.code === 'internal'
}
