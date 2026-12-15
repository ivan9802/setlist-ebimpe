// Résultats d'un défi lus par le Worker (ADR-019) et lignes d'un vote au format de RankList.
// Partagés par /defis/:id et par la page de vote après une participation.
import { useCallback } from 'react'
import type { ChallengeStats } from '../../../shared/api-types.ts'
import { CHALLENGE_STATS_TTL_MS } from '../../../shared/constants.ts'
import type { RankItem } from '../../components/results/RankList.tsx'
import { readChallengeStats } from '../../lib/api.ts'
import { formatNumber, formatPercent } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'
import { useResource, type Fetcher } from '../../lib/useResource.ts'
import { rankResults } from './VoteCard.tsx'

export function useChallengeStats(id: number) {
  const fetcher = useCallback<Fetcher<ChallengeStats | null>>(
    (signal) => readChallengeStats<ChallengeStats | null>(id, { signal }),
    [id],
  )
  // ADR-019 : une lecture en cache n'est pas plus vieille que le cache du Worker.
  return useResource(`challenge-stats:${id}`, fetcher, { staleTime: CHALLENGE_STATS_TTL_MS })
}

/** ADR-015 : répartition d'un vote, au format de RankList (part des participations valides). */
export function optionItems(stats: ChallengeStats): RankItem[] {
  const options: unknown = stats.options
  if (!Array.isArray(options)) return []
  // Classement par participations (la base renvoie l'ordre de l'admin).
  return rankResults(options as NonNullable<ChallengeStats['options']>).map((option) => {
    const count = formatNumber(option.responses)
    const percent = formatPercent(option.percent)
    return {
      id: option.optionId,
      label: option.label,
      value: t.vote.line(percent, count),
      valueSr: t.vote.lineSr(percent, count, option.responses),
      amount: option.responses,
    }
  })
}
