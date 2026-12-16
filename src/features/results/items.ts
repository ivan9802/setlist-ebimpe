// Lignes des classements de la tribune (titres et guests), partagées par /resultats et par le
// résumé de la confirmation d'une set-list.
import type { Stats } from '../../../shared/api-types.ts'
import type { RankItem } from '../../components/results/RankList.tsx'
import { formatNumber } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'
import { percentOf } from './useStats.ts'

function percentLabel(percent: number): string {
  return `${Math.round(percent)}\u00a0%`
}

export function trackItems(stats: Stats): RankItem[] {
  const total = stats.totals.participations
  return (stats.topTracks ?? []).map((track) => {
    const count = formatNumber(track.selections)
    const percent = percentLabel(percentOf(track.selections, total))
    return {
      id: track.trackId,
      label: track.title,
      value: t.results.line(count, percent),
      valueSr: t.results.lineSr(count, track.selections, percent),
      amount: track.selections,
    }
  })
}

export function guestItems(stats: Stats): RankItem[] {
  return (stats.guests ?? []).map((guest) => {
    const count = formatNumber(guest.selections)
    const percent = percentLabel(guest.percent)
    return {
      id: guest.guestId,
      label: guest.name,
      value: t.results.line(count, percent),
      valueSr: t.results.guestLineSr(count, guest.selections, percent),
      amount: guest.selections,
    }
  })
}
