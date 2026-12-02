// Lecture des classements précalculés (get_stats, ADR-004). L'accueil lit une fois ; la page
// Résultats sonde toutes les 60 s tant que l'onglet est visible (UC-09, RG-RES-06).
import { useEffect } from 'react'
import type { Stats } from '../../../shared/api-types.ts'
import { STATS_POLL_INTERVAL_MS } from '../../../shared/constants.ts'
import { readPublic } from '../../lib/api.ts'
import { useResource, type Fetcher } from '../../lib/useResource.ts'

const fetchStats: Fetcher<Stats> = (signal) => readPublic<Stats>('get_stats', { signal })

export function useStats() {
  return useResource('stats', fetchStats, { staleTime: STATS_POLL_INTERVAL_MS })
}

/** Part entière, en pourcentage, de `part` sur `total` (0 si le total est nul). */
export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0
}

/**
 * UC-09 (2) : relit les résultats toutes les `intervalMs` tant que l'onglet est visible, et dès
 * qu'il le redevient si la dernière lecture est trop ancienne. Rien ne tourne en arrière-plan.
 */
export function usePolling(
  reload: () => void,
  updatedAt: number,
  intervalMs: number = STATS_POLL_INTERVAL_MS,
): void {
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') reload()
    }
    const timer = setInterval(tick, intervalMs)
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - updatedAt >= intervalMs) reload()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [reload, updatedAt, intervalMs])
}
