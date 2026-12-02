// Set-lists déposées depuis cet appareil : le fan les retrouve depuis l'accueil, et la page
// publique lui rend ses actions de partage (image, story). Seuls le code public et l'instant du
// dépôt sont gardés, jamais le pseudo : le code est déjà public (/t/:code).
import { PUBLIC_CODE_PATTERN } from '../../../shared/api-types.ts'
import { safeStorage, type SafeStorage } from '../../lib/storage.ts'

export const MY_SETLISTS_KEY = 'hute:mes-set-lists:v1'
/** Les plus récentes d'abord ; au-delà, les plus anciennes sont oubliées. */
export const MY_SETLISTS_MAX = 5

export type MySetlist = { code: string; at: number }

function isEntry(value: unknown): value is MySetlist {
  if (typeof value !== 'object' || value === null) return false
  const { code, at } = value as Record<string, unknown>
  return typeof code === 'string' && PUBLIC_CODE_PATTERN.test(code) && Number.isFinite(at)
}

export function readMySetlists(storage: SafeStorage = safeStorage): MySetlist[] {
  try {
    const parsed: unknown = JSON.parse(storage.get(MY_SETLISTS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isEntry).slice(0, MY_SETLISTS_MAX) : []
  } catch {
    return []
  }
}

function write(list: MySetlist[], storage: SafeStorage): void {
  if (list.length === 0) storage.remove(MY_SETLISTS_KEY)
  else storage.set(MY_SETLISTS_KEY, JSON.stringify(list.slice(0, MY_SETLISTS_MAX)))
}

export function rememberSetlist(
  code: string,
  storage: SafeStorage = safeStorage,
  now: number = Date.now(),
): void {
  if (!PUBLIC_CODE_PATTERN.test(code)) return
  write([{ code, at: now }, ...readMySetlists(storage).filter((s) => s.code !== code)], storage)
}

/** Set-list retirée par la modération ou par son auteur : plus rien à retrouver. */
export function forgetSetlist(code: string, storage: SafeStorage = safeStorage): void {
  const list = readMySetlists(storage)
  if (list.some((s) => s.code === code)) {
    write(
      list.filter((s) => s.code !== code),
      storage,
    )
  }
}

export function isMySetlist(code: string, storage: SafeStorage = safeStorage): boolean {
  return readMySetlists(storage).some((s) => s.code === code)
}
