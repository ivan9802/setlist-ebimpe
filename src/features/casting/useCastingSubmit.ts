// Envoi d'un casting sans set-list (DEF-36) : même enchaînement qu'un vote (schéma partagé, jeton
// Turnstile « casting », POST au Worker). Double appui ignoré ; la clé d'idempotence est gardée
// pour un nouvel essai après une panne (le casting est peut-être déjà compté), neuve sinon.
import { useCallback, useRef, useState } from 'react'
import type { CastingRequest, CastingResponse } from '../../../shared/api-types.ts'
import { CastingSchema } from '../../../shared/schemas.ts'
import { apiPost, type ApiError } from '../../lib/api.ts'
import { reportError } from '../../lib/observability.ts'
import { keepsKey, VOTE_TIMEOUT_MS } from '../votes/vote.ts'

export type CastingStatus = 'idle' | 'sending' | 'done' | 'error'

export function useCastingSubmit(getToken: () => Promise<string>) {
  const [status, setStatus] = useState<CastingStatus>('idle')
  const [error, setError] = useState<ApiError | null>(null)
  const key = useRef(crypto.randomUUID())
  const sentFor = useRef('')
  const busy = useRef(false)

  const send = useCallback(
    async (guestIds: number[], website: string): Promise<boolean> => {
      if (busy.current) return false
      // Un autre casting (guests changés) : une autre participation, donc une clé neuve.
      const signature = guestIds.join(',')
      if (sentFor.current !== signature) key.current = crypto.randomUUID()
      sentFor.current = signature
      const body = (turnstileToken: string): CastingRequest => ({
        guestIds,
        idempotencyKey: key.current,
        turnstileToken,
        website,
      })
      const fail = (e: ApiError) => {
        if (!keepsKey(e)) {
          key.current = crypto.randomUUID()
          sentFor.current = ''
        }
        if (e.code === 'internal' || e.code === 'unavailable') {
          reportError(new Error(`casting_${e.code}`), { status: String(e.status) })
        }
        setError(e)
        setStatus('error')
        return false
      }
      if (!CastingSchema.safeParse(body('pending')).success) {
        return fail({ code: website ? 'verification' : 'validation', status: null })
      }
      busy.current = true
      setStatus('sending')
      setError(null)
      let token: string
      try {
        token = await getToken()
      } catch {
        busy.current = false
        return fail({ code: 'verification', status: null })
      }
      const result = await apiPost<CastingResponse>('/api/casting', body(token), {
        timeoutMs: VOTE_TIMEOUT_MS,
      })
      busy.current = false
      if (!result.ok) return fail(result.error)
      setStatus('done')
      return true
    },
    [getToken],
  )

  return { status, error, send }
}
