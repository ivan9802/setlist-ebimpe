// Client PostgREST minimal (architecture §5.1.1) : appel d'une fonction SQL avec la clé secrète,
// délai de 5 s, traduction des codes HUTE_* en AppError (ADR-008). La clé ne quitte jamais le
// Worker et n'est jamais journalisée.
import { SQL_ERROR_MAP } from '../shared/errors.ts'
import type { Env } from './env.ts'
import { AppError, type AppErrorDetails } from './errors.ts'

export const DB_TIMEOUT_MS = 5000

/** Corps d'erreur de PostgREST pour un RAISE EXCEPTION : `message` porte le code HUTE_*. */
type PostgrestError = { code?: string; message?: string; details?: string | null }

function parseDetail(detail: string | null | undefined): Record<string, unknown> {
  if (!detail) return {}
  try {
    const value: unknown = JSON.parse(detail)
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const ids = (value: unknown): number[] =>
  Array.isArray(value) ? value.filter((v): v is number => Number.isInteger(v)) : []

/** Détail du refus, en clés de message et identifiants : jamais de texte venu de la base. */
function detailsFor(sqlCode: string, detail: Record<string, unknown>): AppErrorDetails {
  switch (sqlCode) {
    case 'HUTE_NICKNAME_INVALID':
      return { fields: { nickname: typeof detail.issue === 'string' ? detail.issue : 'invalid' } }
    case 'HUTE_TRACKS_INVALID':
      return { fields: { trackIds: 'invalid' } }
    case 'HUTE_GUESTS_INVALID':
      return { fields: { guestIds: 'invalid' } }
    // optionId reste renseigné pour une SPA d'avant le moteur, qui ne lit que lui.
    case 'HUTE_OPTION_INVALID':
      return { fields: { optionIds: 'invalid', optionId: 'invalid' } }
    case 'HUTE_SELECTION_COUNT':
      return { fields: { optionIds: 'count', optionId: 'invalid' } }
    case 'HUTE_INACTIVE_ITEMS': {
      const trackIds = ids(detail.trackIds)
      const guestIds = ids(detail.guestIds)
      return {
        items: {
          ...(trackIds.length > 0 ? { trackIds } : {}),
          ...(guestIds.length > 0 ? { guestIds } : {}),
        },
      }
    }
    default:
      return {}
  }
}

export function toAppError(status: number, body: unknown): AppError {
  const error = (typeof body === 'object' && body !== null ? body : {}) as PostgrestError
  const sqlCode = typeof error.message === 'string' ? error.message : ''
  const mapped = SQL_ERROR_MAP[sqlCode]
  if (mapped && mapped !== 'network') {
    return new AppError(mapped, detailsFor(sqlCode, parseDetail(error.details)))
  }
  // Base saturée, en maintenance ou passerelle en échec : le fan peut réessayer.
  if (status >= 500 || status === 429) {
    return new AppError('unavailable', {}, { cause: new Error(`db_status_${status}`) })
  }
  return new AppError(
    'internal',
    {},
    { cause: new Error(`db_status_${status}_${error.code ?? ''}`) },
  )
}

/** Les clés secrètes récentes (sb_secret_…) vont dans apikey seul ; l'ancienne clé JWT aussi en Bearer. */
function authHeaders(secret: string): Record<string, string> {
  return secret.startsWith('eyJ')
    ? { apikey: secret, authorization: `Bearer ${secret}` }
    : { apikey: secret }
}

export async function rpc<T>(env: Env, fn: string, args: Record<string, unknown>): Promise<T> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new AppError('unavailable', {}, { cause: new Error('db_not_configured') })
  }

  let res: Response
  try {
    res = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { ...authHeaders(env.SUPABASE_SECRET_KEY), 'content-type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(DB_TIMEOUT_MS),
    })
  } catch (cause) {
    throw new AppError('unavailable', {}, { cause })
  }

  const text = await res.text()
  let body: unknown = null
  try {
    body = text ? (JSON.parse(text) as unknown) : null
  } catch {
    body = null
  }
  if (!res.ok) throw toAppError(res.status, body)
  return body as T
}
