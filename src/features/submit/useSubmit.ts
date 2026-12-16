// État de l'envoi pour le récapitulatif (architecture §4.2, `useSubmit()` → { status, error,
// submit }). Double appui ignoré tant qu'un envoi est en cours ; rien ne célèbre avant la réponse
// du serveur (RG-VAL-07). La page fournit le brouillon et décide de la suite après un succès.
import { useCallback, useRef, useState } from 'react'
import type { SubmitResponse } from '../../../shared/api-types.ts'
import { apiPost, type ApiError } from '../../lib/api.ts'
import { reportError } from '../../lib/observability.ts'
import { SUBMIT_TIMEOUT_MS, sendSubmission, type DraftContent } from './submit.ts'

export type SubmitStatus = 'idle' | 'sending' | 'error'

export type SubmitOptions = {
  getDraft: () => DraftContent
  markKeyUsed: () => void
  getToken: () => Promise<string>
  /** Après la confirmation du serveur : effacer le brouillon, afficher la confirmation. */
  onSuccess: (code: string, draft: DraftContent) => void
  /** Après un refus, avec le brouillon envoyé (pour savoir quel pseudo a été refusé). */
  onError?: (error: ApiError, draft: DraftContent) => void
}

const post = (body: unknown) =>
  apiPost<SubmitResponse>('/api/submit', body, { timeoutMs: SUBMIT_TIMEOUT_MS })

export function useSubmit({ getDraft, markKeyUsed, getToken, onSuccess, onError }: SubmitOptions) {
  const [status, setStatus] = useState<SubmitStatus>('idle')
  const [error, setError] = useState<ApiError | null>(null)
  const busy = useRef(false)

  const submit = useCallback(
    async ({
      noticeVersion,
      website,
      challengeId = null,
    }: {
      noticeVersion: string
      website: string
      /** Défi affiché au moment d'envoyer (ADR-011). */
      challengeId?: number | null
    }) => {
      if (busy.current) return
      busy.current = true
      setStatus('sending')
      setError(null)
      const draft = getDraft()
      const result = await sendSubmission({
        draft,
        noticeVersion,
        website,
        challengeId,
        now: Date.now,
        getToken,
        markKeyUsed,
        post,
      })
      busy.current = false
      if (result.ok) {
        setStatus('idle')
        onSuccess(result.value.code, draft)
        return
      }
      // Pannes techniques seulement, sans donnée personnelle (architecture §5.5.2).
      if (result.error.code === 'internal' || result.error.code === 'unavailable') {
        reportError(new Error(`submit_${result.error.code}`), {
          status: String(result.error.status),
          ...(result.error.requestId ? { requestId: result.error.requestId } : {}),
        })
      }
      setError(result.error)
      setStatus('error')
      onError?.(result.error, draft)
    },
    [getDraft, getToken, markKeyUsed, onSuccess, onError],
  )

  const clearError = useCallback(() => {
    setError(null)
    setStatus('idle')
  }, [])

  return { status, error, submit, clearError }
}
