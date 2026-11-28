// Lecture d'une set-list publique par son code (get_public_playlist, architecture §5.7.2).
// Sert à la confirmation ouverte sans brouillon (autre appareil, rechargement) et à /t/:code.
// `null` veut dire inconnue ou exclue (RG-PUB-02) : la page le dit, sans erreur technique.
import { useMemo } from 'react'
import { PUBLIC_CODE_PATTERN, type PublicPlaylist } from '../../../shared/api-types.ts'
import { rpc } from '../../lib/api.ts'
import { useResource, type Fetcher } from '../../lib/useResource.ts'

/** Une set-list validée ne change plus (RG-VAL-06) ; seule une exclusion peut la retirer. */
const STALE_MS = 60_000

export function isPublicCode(code: string | undefined): code is string {
  return code !== undefined && PUBLIC_CODE_PATTERN.test(code)
}

/** `code` à null : rien n'est demandé (la page a déjà la set-list en main). */
export function usePublicPlaylist(code: string | null) {
  const key = code ? `playlist:${code}` : 'playlist:aucune'
  const fetcher = useMemo<Fetcher<PublicPlaylist | null>>(
    () => (signal) =>
      code
        ? rpc<PublicPlaylist | null>('get_public_playlist', { p_code: code }, { signal })
        : Promise.resolve({ ok: true, value: null }),
    [code],
  )
  return useResource(key, fetcher, { staleTime: STALE_MS })
}
