// Tableau de bord (maquette A2, UC-19, D-2) : admin_dashboard calcule tout côté base, en heure
// d'Abidjan (= UTC). Ici, seulement ce que la maquette affiche en plus : les 14 derniers jours (jours
// sans dépôt compris), l'évolution par rapport à la veille et les durées lisibles.
import type { AdminDashboard } from '../../../shared/admin-contracts.ts'
import { adminClient } from './client.ts'
import { run, type AdminResult, type Db } from './data.ts'

export type { AdminDashboard }

export function getDashboard(db: Db = adminClient()): Promise<AdminResult<AdminDashboard>> {
  return run(db.rpc('admin_dashboard'), (data) => data as AdminDashboard)
}

/** Nombre de jours du graphique « Set-lists par jour » (maquette A2). */
export const DAYS_SHOWN = 14

/** AAAA-MM-JJ à l'heure d'Abidjan (= UTC). */
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Les 14 derniers jours jusqu'à aujourd'hui, chacun avec ses set-lists valides (0 sans dépôt). */
export function lastDays(
  byDay: AdminDashboard['byDay'],
  now: number,
  count = DAYS_SHOWN,
): { day: string; participations: number }[] {
  const index = new Map(byDay.map((d) => [d.day, d.participations]))
  return Array.from({ length: count }, (_, i) => {
    const day = isoDay(now - (count - 1 - i) * 86_400_000)
    return { day, participations: index.get(day) ?? 0 }
  })
}

/** Set-lists d'aujourd'hui et évolution par rapport à hier, en % (null si hier est à 0). */
export function today(
  byDay: AdminDashboard['byDay'],
  now: number,
): { count: number; yesterday: number; change: number | null } {
  const [yesterday, current] = lastDays(byDay, now, 2)
  const count = current?.participations ?? 0
  const before = yesterday?.participations ?? 0
  return {
    count,
    yesterday: before,
    change: before > 0 ? Math.round(((count - before) / before) * 100) : null,
  }
}

/** 84 → « 1 min 24 s » ; 40 → « 40 s ». */
export function durationLong(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  if (m === 0) return `${s}\u00a0s`
  return s === 0 ? `${m}\u00a0min` : `${m}\u00a0min ${String(s).padStart(2, '0')}\u00a0s`
}

/** 58 → « 0:58 » ; 130 → « 2:10 ». */
export function durationShort(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
