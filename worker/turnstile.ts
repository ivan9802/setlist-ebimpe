// Vérification anti-robot (RG-VAL-04, ADR-005) : appel à siteverify avec un délai de 3 s, puis
// contrôle de l'action et du nom d'hôte, pour qu'un jeton obtenu ailleurs ne serve pas ici.
// L'adresse IP du fan n'est pas transmise : elle est facultative pour siteverify.
import { AppError } from './errors.ts'

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
export const TURNSTILE_ACTION = 'submit'
/** ADR-016 : un jeton obtenu pour un vote ne sert pas à déposer une set-list, et inversement. */
export const TURNSTILE_VOTE_ACTION = 'vote'
/** DEF-36 : casting sans set-list. */
export const TURNSTILE_CASTING_ACTION = 'casting'
export const TURNSTILE_TIMEOUT_MS = 3000

type SiteverifyResponse = {
  success?: boolean
  action?: string
  hostname?: string
  'error-codes'?: string[]
}

export type TurnstileCheck = {
  token: string
  secret: string
  /** Noms d'hôte admis pour le jeton (celui du Worker et ceux de ALLOWED_ORIGINS). */
  hostnames: ReadonlySet<string>
  /** Action attendue du widget ; `submit` par défaut (dépôt d'une set-list). */
  action?: string
}

export async function verifyTurnstile({
  token,
  secret,
  hostnames,
  action = TURNSTILE_ACTION,
}: TurnstileCheck): Promise<void> {
  const form = new FormData()
  form.set('secret', secret)
  form.set('response', token)

  let result: SiteverifyResponse
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`siteverify_status_${res.status}`)
    result = (await res.json()) as SiteverifyResponse
  } catch (cause) {
    // Turnstile injoignable : on ne laisse rien passer, mais le fan peut réessayer.
    throw new AppError('unavailable', {}, { cause })
  }

  if (result.success !== true) throw new AppError('verification')
  if (result.action !== action) throw new AppError('verification')
  if (!result.hostname || !hostnames.has(result.hostname)) throw new AppError('verification')
}
