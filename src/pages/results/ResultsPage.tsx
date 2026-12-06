// Résultats, /resultats (maquettes 08, 08b et 11 ; DA §7.7 ; UC-09 ; RG-RES-01 à 07).
// Objectif : montrer la voix collective et faire revenir. Les classements sont précalculés
// (ADR-004) et relus toutes les 60 s tant que l'onglet est visible. Sous 10 set-lists, seuls les
// totaux sont publiés ; sous 50, le classement par projet est masqué (RG-RES-04, D-4).
import { useSearchParams } from 'react-router'
import type { Stats } from '../../../shared/api-types.ts'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { RankList, type RankItem } from '../../components/results/RankList.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { StatTile } from '../../components/ui/StatTile.tsx'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { useCampaign } from '../../features/catalog/useCatalog.ts'
import { percentOf, usePolling, useStats } from '../../features/results/useStats.ts'
import { useLinkShare } from '../../features/share/useLinkShare.ts'
import type { ApiError } from '../../lib/api.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber, formatTime } from '../../lib/format.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'

const TABS_ID = 'tribune'
type TabKey = 'titres' | 'guests'

const labelCaps = 'text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase'

function percentLabel(percent: number): string {
  return `${Math.round(percent)}\u00a0%`
}

function trackItems(stats: Stats): RankItem[] {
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

function guestItems(stats: Stats): RankItem[] {
  return (stats.guests ?? []).map((guest) => {
    const count = formatNumber(guest.selections)
    const percent = percentLabel(guest.percent)
    return {
      id: guest.guestId,
      label: guest.name,
      value: t.results.line(count, percent),
      valueSr: t.results.lineSr(count, guest.selections, percent),
      amount: guest.selections,
    }
  })
}

/** « Mis à jour à 21:42 · Actualiser », ou l'échec du dernier rafraîchissement (maquette 11). */
function UpdatedLine({
  stats,
  error,
  fetching,
  reload,
}: {
  stats: Stats
  error: ApiError | undefined
  fetching: boolean
  reload: () => void
}) {
  const time = formatTime(stats.computedAt)
  return (
    <div className="mt-5" aria-live="polite">
      <div className="flex items-center justify-between gap-4">
        <p className={cx('text-[0.8125rem]', error ? 'font-semibold text-warning' : 'text-muted')}>
          {error
            ? error.code === 'network'
              ? t.results.offline(time)
              : t.results.refreshFailed(time)
            : t.results.updated(time)}
        </p>
        <Button
          variant="link"
          onClick={reload}
          loading={fetching}
          loadingLabel={t.loading}
          className="min-h-11 text-[0.875rem] underline"
        >
          {t.results.refresh}
        </Button>
      </div>
      {error && <p className="text-[0.8125rem] text-muted">{t.results.stale}</p>}
    </div>
  )
}

/** ADR-012 : défensif, une réponse d'avant le sprint G5 n'a pas `duos`. */
function duoItems(stats: Stats): RankItem[] {
  const duos = Array.isArray(stats.duos) ? stats.duos : []
  return duos.map((duo) => {
    const count = formatNumber(duo.selections)
    return {
      id: `${duo.guestId}-${duo.trackId}`,
      label: t.duo.with(duo.guestName, duo.title),
      value: t.results.duoLine(count),
      valueSr: t.results.duoLineSr(count),
      amount: duo.selections,
    }
  })
}

function Duos({ stats }: { stats: Stats }) {
  const items = duoItems(stats)
  if (items.length === 0) return null
  return (
    <section aria-labelledby="duos" className="mt-10">
      <h2 id="duos" className={labelCaps}>
        {t.results.duos}
      </h2>
      <RankList label={t.results.duos} items={items} className="mt-3" />
      <p className="mt-4 text-[0.8125rem] text-muted">{t.results.duosNote}</p>
    </section>
  )
}

function Openers({ stats }: { stats: Stats }) {
  const openers = stats.topOpeners ?? []
  if (openers.length === 0) return null
  return (
    <section aria-labelledby="titres-ouverture" className="mt-8">
      <h2 id="titres-ouverture" className={labelCaps}>
        {t.results.openers}
      </h2>
      <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.875rem] font-semibold">
        {openers.map((opener, i) => {
          const count = formatNumber(opener.firstPositions)
          return (
            <li key={opener.trackId}>
              <span aria-hidden="true">
                {i + 1} <span className="uppercase">{opener.title}</span> · {count}
              </span>
              <span className="sr-only">{t.results.openerSr(opener.title, count)}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function ByProject({ stats }: { stats: Stats }) {
  const projects = stats.byProject
  if (!projects || projects.length === 0) return null
  const max = Math.max(...projects.map((p) => p.selections), 1)
  return (
    <section aria-labelledby="par-projet" className="mt-8">
      <h2 id="par-projet" className={labelCaps}>
        {t.results.byProject}
      </h2>
      <ul className="mt-3 flex flex-col gap-4">
        {projects.map((project) => (
          <li key={project.projectId ?? 'hors-projet'}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-[0.875rem] font-semibold">{project.name}</span>
              <span className="shrink-0 text-[0.75rem] text-muted">
                {t.results.projectSelections(formatNumber(project.selections), project.selections)}
              </span>
            </div>
            <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-pill bg-concrete">
              <div
                className="h-full origin-left rounded-pill bg-paper"
                style={{ transform: `scaleX(${project.selections / max})` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ResultsPage() {
  const toast = useToast()
  const { data: stats, error, fetching, reload, updatedAt } = useStats()
  usePolling(reload, updatedAt)
  const { campaign } = useCampaign()
  const [params, setParams] = useSearchParams()
  const tab: TabKey = params.get('onglet') === 'guests' ? 'guests' : 'titres'
  const shareResults = useLinkShare({
    url: `${window.location.origin}/resultats`,
    title: t.results.shareTitle,
    text: t.results.shareText(`${window.location.origin}/resultats`),
    notify: toast.show,
  })

  const participations = stats?.totals.participations ?? null
  const published = stats?.topTracks != null
  const closed = campaign?.isOpen === false

  return (
    <>
      {/* Avec l'en-tête et la barre collante, la page remplit l'écran : le pied de page reste sous
          le pli et ne saute pas à l'arrivée des chiffres (CA-NF-01). */}
      <div className="gutter-x min-h-[calc(100dvh-4rem-5.25rem)] pt-1 pb-10 lg:mx-auto lg:max-w-3xl lg:pt-6">
        <p className="text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
          {t.results.eyebrow}
        </p>
        <h1 className="mt-2 font-display text-recall leading-[0.87] font-black uppercase">
          {t.results.title}
        </h1>

        {!stats && error ? (
          <Banner
            blocking
            className="mt-6"
            title={t.results.loadError}
            action={
              <Button variant="secondary" onClick={reload} className="self-start">
                {t.retry}
              </Button>
            }
          >
            {messageFor(error.code, 'load')}
          </Banner>
        ) : stats && !published ? (
          // Moins de 10 set-lists (maquette 11) : seuls les totaux, et une invitation.
          <section className="mt-8">
            <h2 className="font-display text-[2.5rem] leading-[0.89] font-black uppercase">
              {t.results.waitingTitle}
            </h2>
            <p className="mt-2 text-[0.9375rem]">
              {t.results.waitingText(
                formatNumber(stats.totals.participations),
                stats.totals.participations,
              )}
            </p>
            {!closed && (
              <ButtonLink to="/composer/morceaux" fullWidth className="mt-4">
                {t.results.composeLong}
              </ButtonLink>
            )}
          </section>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-4">
              <StatTile
                value={participations}
                label={t.results.participations(participations ?? 0)}
                className="rounded-paper bg-stage px-3.5 pt-3 pb-3.5"
              />
              <StatTile
                value={stats?.totals.trackSelections ?? null}
                label={t.results.trackSelections(stats?.totals.trackSelections ?? 0)}
                className="rounded-paper bg-stage px-3.5 pt-3 pb-3.5"
              />
            </div>

            <Tabs
              className="mt-7"
              label={t.results.tabs}
              idPrefix={TABS_ID}
              tabs={[
                { id: 'titres', label: t.results.tracksTab },
                { id: 'guests', label: t.results.guestsTab },
              ]}
              selected={tab}
              onSelect={(id) =>
                setParams(id === 'guests' ? { onglet: 'guests' } : {}, { replace: true })
              }
            />

            <div
              role="tabpanel"
              id={panelId(TABS_ID, tab)}
              aria-labelledby={tabId(TABS_ID, tab)}
              className="pt-7"
            >
              {!stats ? (
                <div role="status" className="flex flex-col gap-4">
                  <span className="sr-only">{t.loading}</span>
                  {Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-11" />
                  ))}
                </div>
              ) : tab === 'titres' ? (
                <>
                  <RankList label={t.results.tracksList} items={trackItems(stats)} />
                  <UpdatedLine stats={stats} error={error} fetching={fetching} reload={reload} />
                  <p className="mt-4 text-[0.8125rem] text-muted">{t.results.transparency}</p>
                  <Openers stats={stats} />
                  <ByProject stats={stats} />
                </>
              ) : (
                <>
                  <RankList label={t.results.guestsList} items={guestItems(stats)} />
                  <p className="mt-4 text-[0.8125rem] text-muted">{t.results.guestsNote}</p>
                  <UpdatedLine stats={stats} error={error} fetching={fetching} reload={reload} />
                  <Duos stats={stats} />
                </>
              )}
            </div>
          </>
        )}
        <IndependenceNote short className="mt-8" />
      </div>

      {/* Barre collante (maquette 08) : le compteur et l'action principale, au-dessus du pied. */}
      <div className="gutter-x sticky bottom-0 z-20 flex items-center justify-between gap-4 bg-stage pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:mx-auto lg:max-w-3xl">
        <p className="leading-none">
          <span className="block font-display text-[2rem] font-black text-signal">
            {participations === null ? '…' : formatNumber(participations)}
          </span>
          <span className="text-[0.75rem] text-muted">
            {t.results.participations(participations ?? 0)}
          </span>
        </p>
        {closed ? (
          <Button onClick={() => void shareResults()} className="min-w-[10.75rem]">
            {t.results.share}
          </Button>
        ) : (
          <ButtonLink to="/composer/morceaux" className="min-w-[10.75rem]">
            {t.results.compose}
          </ButtonLink>
        )}
      </div>
    </>
  )
}
