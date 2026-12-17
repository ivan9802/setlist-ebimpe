// Résultats d'un vote sous la carte, juste après une participation (mission phase 4B) : nombre de
// participations, répartition à partir du seuil, heure du calcul. Relus toutes les 30 s, onglet
// visible seulement (ADR-019) ; un échec garde les derniers chiffres.
import { VOTE_STATS_POLL_INTERVAL_MS } from '../../../shared/constants.ts'
import { RankList } from '../../components/results/RankList.tsx'
import { ButtonLink } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { StatTile } from '../../components/ui/StatTile.tsx'
import { formatNumber, formatTime } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'
import { usePolling } from '../results/useStats.ts'
import { optionItems, useChallengeStats } from './results.ts'

const v = t.vote
const labelCaps = 'text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase'

export function VoteResultsSnapshot({ id, className }: { id: number; className?: string }) {
  const { data: stats, error, reload, updatedAt } = useChallengeStats(id)
  usePolling(reload, updatedAt, VOTE_STATS_POLL_INTERVAL_MS)
  const items = stats ? optionItems(stats) : []

  return (
    <section aria-labelledby="resultats-vote" className={className}>
      <h3 id="resultats-vote" className={labelCaps}>
        {v.resultsTitle}
      </h3>
      {!stats ? (
        error ? (
          <p className="mt-3 text-[0.875rem] text-muted">{t.challengeResults.loadError}</p>
        ) : (
          <div role="status" className="mt-3 flex flex-col gap-3">
            <span className="sr-only">{t.loading}</span>
            <Skeleton className="h-16" />
            <Skeleton className="h-11" />
          </div>
        )
      ) : (
        <>
          <StatTile
            value={stats.totals.participations}
            label={v.count('', stats.totals.participations).trim()}
            className="mt-3 rounded-paper bg-stage px-3.5 pt-3 pb-3.5"
          />
          {items.length === 0 ? (
            <p className="mt-4 text-[0.9375rem]">
              {stats.totals.participations === 0
                ? v.noEntries
                : v.waiting(formatNumber(stats.totals.participations), stats.totals.participations)}
            </p>
          ) : (
            <>
              <RankList label={v.resultsTitle} items={items} className="mt-4" />
              {(stats.maxSelections ?? 1) > 1 && (
                <p className="mt-3 text-[0.8125rem] text-muted">{v.multipleNote}</p>
              )}
            </>
          )}
          <p className="mt-4 text-[0.8125rem] text-muted">
            {error
              ? t.results.refreshFailed(formatTime(stats.computedAt))
              : t.results.updated(formatTime(stats.computedAt))}
          </p>
        </>
      )}
      <ButtonLink to={`/defis/${id}`} variant="secondary" fullWidth className="mt-4">
        {v.results}
      </ButtonLink>
    </section>
  )
}
