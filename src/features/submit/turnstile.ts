// Anti-robot Cloudflare Turnstile (architecture §4.2 et §8.1, RG-VAL-04), côté navigateur.
// Le script n'est chargé qu'au récapitulatif (chunk du parcours), une seule fois. Le widget est
// rendu en mode « exécution à la demande » et n'apparaît que si Cloudflare demande une action
// (`appearance: interaction-only`). Un jeton ne sert qu'une fois : il est réinitialisé après
// chaque tentative d'envoi.
// CSP attendue (shared/security-headers.ts, à écrire) : script-src et frame-src
// https://challenges.cloudflare.com.

export const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
/** Action vérifiée par le Worker avec le jeton (architecture §5.2, turnstile.ts). */
export const TURNSTILE_ACTION = 'submit'
/** ADR-016 : action d'un vote, vérifiée par le Worker (worker/routes/vote.ts). */
export const TURNSTILE_VOTE_ACTION = 'vote'
/** DEF-36 : casting sans set-list. */
export const TURNSTILE_CASTING_ACTION = 'casting'
const LOAD_TIMEOUT_MS = 10_000
const TOKEN_TIMEOUT_MS = 30_000

type RenderOptions = {
  sitekey: string
  action: string
  execution: 'execute'
  appearance: 'interaction-only'
  language: string
  'refresh-expired': 'manual'
  callback: (token: string) => void
  'error-callback': () => boolean
  'expired-callback': () => void
}

export type TurnstileApi = {
  render: (container: HTMLElement, options: RenderOptions) => string | undefined
  execute: (widgetId: string) => void
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let loading: Promise<TurnstileApi> | null = null

/** Charge le script une seule fois ; un échec permet un nouvel essai au prochain envoi. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SRC
    script.async = true
    const timer = setTimeout(() => fail(), LOAD_TIMEOUT_MS)
    const fail = () => {
      clearTimeout(timer)
      script.remove()
      loading = null
      reject(new Error('turnstile_load'))
    }
    script.onload = () => {
      clearTimeout(timer)
      if (window.turnstile) resolve(window.turnstile)
      else fail()
    }
    script.onerror = fail
    document.head.append(script)
  })
  return loading
}

/** Un widget lié à un conteneur de la page : `token()` en demande un neuf à chaque envoi. */
export type Verifier = {
  token: () => Promise<string>
  dispose: () => void
}

export function createVerifier(
  container: HTMLElement,
  siteKey: string,
  action: string = TURNSTILE_ACTION,
): Verifier {
  let api: TurnstileApi | null = null
  let widgetId: string | undefined
  let pending: { resolve: (token: string) => void; reject: (error: Error) => void } | null = null
  let disposed = false

  const settle = (outcome: { token: string } | { error: string }) => {
    const current = pending
    pending = null
    if (!current) return
    if ('token' in outcome) current.resolve(outcome.token)
    else current.reject(new Error(outcome.error))
  }

  return {
    async token() {
      if (!siteKey) throw new Error('turnstile_config')
      api ??= await loadTurnstile()
      if (disposed) throw new Error('turnstile_disposed')
      widgetId ??= api.render(container, {
        sitekey: siteKey,
        action,
        execution: 'execute',
        appearance: 'interaction-only',
        language: 'fr',
        'refresh-expired': 'manual',
        callback: (token) => settle({ token }),
        // true : l'erreur est traitée ici, Turnstile ne la relance pas dans la console.
        'error-callback': () => {
          settle({ error: 'turnstile_error' })
          return true
        },
        'expired-callback': () => settle({ error: 'turnstile_expired' }),
      })
      if (widgetId === undefined) throw new Error('turnstile_render')
      const id = widgetId
      const turnstile = api
      // Jeton à usage unique : on repart d'un widget neuf avant chaque demande.
      turnstile.reset(id)
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => settle({ error: 'turnstile_timeout' }), TOKEN_TIMEOUT_MS)
        pending = {
          resolve: (token) => {
            clearTimeout(timer)
            resolve(token)
          },
          reject: (error) => {
            clearTimeout(timer)
            reject(error)
          },
        }
        turnstile.execute(id)
      })
    },
    dispose() {
      disposed = true
      settle({ error: 'turnstile_disposed' })
      if (api && widgetId !== undefined) api.remove(widgetId)
      widgetId = undefined
    },
  }
}
