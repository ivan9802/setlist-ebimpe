// État d'un vote pour la page de vote : double appui ignoré pendant l'envoi, clé d'idempotence
// gardée pour un nouvel essai après une panne, neuve pour chaque nouveau vote (ADR-016).
import { useCallback, useRef, useState } from 'react'
import type { VoteResponse } from '../../../shared/api-types.ts'
import { apiPost, type ApiError } from '../../lib/api.ts'
import { reportError } from '../../lib/observability.ts'
import { VOTE_TIMEOUT_MS, keepsKey, sendVote } from './vote.ts'

export type VoteStatus = 'idle' | 'sending' | 'done' | 'error'

export function useVote(challengeId: number, getToken: () => Promise<string>) {
  const [status, setStatus] = useState<VoteStatus>('idle')
  const [error, setError] = useState<ApiError | null>(null)
  /** Choix enregistrés par le serveur (ceux de la première requête en cas de répétition). */
  const [recorded, setRecorded] = useState<number[] | null>(null)
  const key = useRef(crypto.randomUUID())
  const busy = useRef(false)

  const vote = useCallback(
    async (optionIds: number[], website: string) => {
      if (busy.current) return
      busy.current = true
      setStatus('sending')
      setError(null)
      const result = await sendVote({
        optionIds,
        idempotencyKey: key.current,
        website,
        getToken,
        post: (body) =>
          apiPost<VoteResponse>(`/api/challenges/${challengeId}/responses`, body, {
            timeoutMs: VOTE_TIMEOUT_MS,
          }),
      })
      busy.current = false
      if (result.ok) {
        key.current = crypto.randomUUID()
        setRecorded(result.value.optionIds)
        setStatus('done')
        return
      }
      if (!keepsKey(result.error)) key.current = crypto.randomUUID()
      if (result.error.code === 'internal' || result.error.code === 'unavailable') {
        reportError(new Error(`vote_${result.error.code}`), {
          status: String(result.error.status),
          ...(result.error.requestId ? { requestId: result.error.requestId } : {}),
        })
      }
      setError(result.error)
      setStatus('error')
    },
    [challengeId, getToken],
  )

  /** « Voter encore » : retour au choix, avec une clé neuve déjà tirée. */
  const again = useCallback(() => {
    setRecorded(null)
    setError(null)
    setStatus('idle')
  }, [])

  return { status, error, recorded, vote, again }
}
