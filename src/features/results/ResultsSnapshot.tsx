// Les résultats des Ultras sous la carte, après un dépôt (DEF-32, mission phase 4) : nombre de
// set-lists, 5 premiers titres et 5 premiers guests, heure du calcul, lien vers la tribune.
// Mêmes chiffres précalculés et même seuil de publication que /resultats (ADR-004, RG-RES-04).
import { RankList } from '../../components/results/RankList.tsx'
import { ButtonLink } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { StatTile } from '../../components/ui/StatTile.tsx'
import { formatNumber, formatTime } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'
import { guestItems, trackItems } from './items.ts'
import { useStats } from './useStats.ts'

const TOP = 5
const r = t.results
const labelCaps = 'text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase'

export function ResultsSnapshot({ className }: { className?: string }) {
  const { data: stats, error } = useStats()

  let body
  if (!stats) {
    // Une panne n'empêche rien : la set-list est déposée, la tribune reste à un lien.
    body = error ? (
      <p className="mt-3 text-[0.875rem] text-muted">{r.loadError}</p>
    ) : (
      <div role="status" className="mt-3 flex flex-col gap-3">
        <span className="sr-only">{t.loading}</span>
        <Skeleton className="h-16" />
        <Skeleton className="h-40" />
      </div>
    )
  } else if (stats.topTracks == null) {
    body = (
      <p className="mt-3 text-[0.9375rem]">
        {r.waitingText(formatNumber(stats.totals.participations), stats.totals.participations)}
      </p>
    )
  } else {
    const tracks = trackItems(stats).slice(0, TOP)
    const guests = guestItems(stats).slice(0, TOP)
    body = (
      <>
        <StatTile
          value={stats.totals.participations}
          label={r.participations(stats.totals.participations)}
          className="mt-3 rounded-paper bg-stage px-3.5 pt-3 pb-3.5"
        />
        <h3 className={`mt-6 ${labelCaps}`}>{r.tracksList}</h3>
        <RankList label={r.tracksList} items={tracks} className="mt-3" />
        {guests.length > 0 && (
          <>
            <h3 className={`mt-6 ${labelCaps}`}>{r.guestsList}</h3>
            <RankList label={r.guestsList} items={guests} className="mt-3" />
            <p className="mt-3 text-[0.8125rem] text-muted">{r.guestsNote}</p>
          </>
        )}
        <p className="mt-4 text-[0.8125rem] text-muted">
          {r.updated(formatTime(stats.computedAt))}
        </p>
      </>
    )
  }

  return (
    <section aria-labelledby="resultats-ultras" className={className}>
      <h2
        id="resultats-ultras"
        className="font-display text-[1.75rem] leading-[1.05] font-black uppercase"
      >
        {t.confirmation.resultsTitle}
      </h2>
      {body}
      <ButtonLink to="/resultats" variant="secondary" fullWidth className="mt-5">
        {t.confirmation.allResults}
      </ButtonLink>
    </section>
  )
}
