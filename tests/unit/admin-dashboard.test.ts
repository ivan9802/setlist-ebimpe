// Tableau de bord (maquette A2, UC-19) : jours sans dépôt, évolution sur la veille, durées lisibles,
// et réponse de admin_dashboard sur le faux Supabase.
import { describe, expect, it } from 'vitest'
import {
  durationLong,
  durationShort,
  getDashboard,
  lastDays,
  today,
} from '../../src/features/admin/dashboard.ts'
import { FakeSupabase } from '../fixtures/admin.ts'
import { adminSession } from './admin-client.ts'

const NOW = Date.parse('2026-12-10T12:00:00Z')

describe('calculs du tableau de bord', () => {
  const byDay = [
    { day: '2026-12-01', participations: 50, excluded: 0 },
    { day: '2026-12-09', participations: 200, excluded: 3 },
    { day: '2026-12-10', participations: 230, excluded: 1 },
  ]

  it('les 14 derniers jours, jours sans dépôt à 0, jusqu’à aujourd’hui', () => {
    const days = lastDays(byDay, NOW)
    expect(days).toHaveLength(14)
    expect(days[0]).toEqual({ day: '2026-11-27', participations: 0 })
    expect(days.at(-1)).toEqual({ day: '2026-12-10', participations: 230 })
    expect(days.find((d) => d.day === '2026-12-01')?.participations).toBe(50)
  })

  it('aujourd’hui et l’évolution sur la veille ; pas de pourcentage si hier est à 0', () => {
    expect(today(byDay, NOW)).toEqual({ count: 230, yesterday: 200, change: 15 })
    expect(today(byDay, Date.parse('2026-12-02T08:00:00Z'))).toEqual({
      count: 0,
      yesterday: 50,
      change: -100,
    })
    expect(today([], NOW)).toEqual({ count: 0, yesterday: 0, change: null })
  })

  it('durées comme la maquette : « 1 min 24 s » et « 0:58 »', () => {
    expect(durationLong(84)).toBe('1 min 24 s')
    expect(durationLong(40)).toBe('40 s')
    expect(durationLong(120)).toBe('2 min')
    expect(durationShort(58)).toBe('0:58')
    expect(durationShort(130)).toBe('2:10')
  })
})

describe('admin_dashboard sur le faux Supabase', () => {
  it('totaux, 24 heures, partages et tops', async () => {
    const fake = new FakeSupabase(() => NOW)
    const result = await getDashboard(await adminSession(fake))
    if (!result.ok) throw new Error(result.failure)
    const d = result.value
    expect(d.totals.participations + d.totals.excluded).toBe(fake.playlists.length)
    expect(d.byHour).toHaveLength(24)
    expect(d.byHour.reduce((s, h) => s + h.participations, 0)).toBe(d.totals.participations)
    expect(Object.keys(d.shares).sort()).toEqual(['copy', 'download', 'native', 'whatsapp'])
    expect(d.topTracks[0]?.title).toBe('Éclaté')
    expect(d.composeDuration.median).toBeGreaterThan(0)
  })
})
