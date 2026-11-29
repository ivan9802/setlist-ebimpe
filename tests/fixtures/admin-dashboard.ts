// admin_dashboard du faux Supabase (migration 20261129000100_admin_lot4) : même réponse que la base,
// calculée sur les tableaux du faux. Jours et heures en heure d'Abidjan (= UTC).
import type { AdminDashboard } from '../../shared/admin-contracts.ts'
import type { ShareChannel } from '../../shared/api-types.ts'

type Row = Record<string, unknown>

/** Partages fictifs, dans les proportions de la maquette A2. */
export const FAKE_SHARES: Record<ShareChannel, number> = {
  whatsapp: 71,
  download: 10,
  native: 14,
  copy: 5,
}

const quantile = (sorted: number[], q: number): number | null => {
  if (!sorted.length) return null
  // percentile_cont : interpolation linéaire.
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return Math.round((sorted[lo] ?? 0) + ((sorted[hi] ?? 0) - (sorted[lo] ?? 0)) * (pos - lo))
}

export function fakeDashboard(input: {
  now: number
  playlists: Row[]
  tracks: Row[]
  guests: Row[]
  campaign: Row
  trackStats: Row[]
  guestStats: Row[]
  shares: Record<ShareChannel, number>
}): AdminDashboard {
  const { playlists } = input
  const valid = playlists.filter((p) => p.status === 'valid')
  const days = new Map<string, { participations: number; excluded: number }>()
  const hours = Array.from({ length: 24 }, () => 0)
  for (const p of playlists) {
    const at = new Date(String(p.created_at))
    const day = at.toISOString().slice(0, 10)
    const entry = days.get(day) ?? { participations: 0, excluded: 0 }
    if (p.status === 'valid') {
      entry.participations++
      hours[at.getUTCHours()] = (hours[at.getUTCHours()] ?? 0) + 1
    } else entry.excluded++
    days.set(day, entry)
  }
  const durations = valid
    .map((p) => p.compose_duration_s)
    .filter((d): d is number => typeof d === 'number')
    .sort((x, y) => x - y)
  const title = (id: unknown) => String(input.tracks.find((t) => t.id === id)?.title ?? '')
  const name = (id: unknown) => String(input.guests.find((g) => g.id === id)?.artist_name ?? '')
  const c = input.campaign
  return {
    computedAt: new Date(input.now).toISOString(),
    timezone: 'Africa/Abidjan',
    campaign: {
      isOpen: Boolean(c.is_open),
      opensAt: (c.opens_at as string | null) ?? null,
      closesAt: (c.closes_at as string | null) ?? null,
    },
    totals: {
      participations: valid.length,
      excluded: playlists.length - valid.length,
      pending: 0,
      shares: Object.values(input.shares).reduce((s, n) => s + n, 0),
    },
    byDay: [...days].sort(([x], [y]) => x.localeCompare(y)).map(([day, v]) => ({ day, ...v })),
    byHour: hours.map((participations, hour) => ({ hour, participations })),
    composeDuration: {
      samples: durations.length,
      median: quantile(durations, 0.5),
      q1: quantile(durations, 0.25),
      q3: quantile(durations, 0.75),
    },
    shares: input.shares,
    topTracks: [...input.trackStats]
      .filter((s) => (s.selections as number) > 0)
      .sort(
        (x, y) =>
          (y.selections as number) - (x.selections as number) ||
          (y.first_positions as number) - (x.first_positions as number),
      )
      .slice(0, 10)
      .map((s) => ({
        id: s.track_id as number,
        title: title(s.track_id),
        selections: s.selections as number,
        firstPositions: s.first_positions as number,
      })),
    topGuests: [...input.guestStats]
      .filter((s) => (s.selections as number) > 0)
      .sort((x, y) => (y.selections as number) - (x.selections as number))
      .slice(0, 5)
      .map((s) => ({
        id: s.guest_id as number,
        name: name(s.guest_id),
        selections: s.selections as number,
      })),
  }
}
