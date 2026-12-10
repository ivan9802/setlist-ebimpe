// Résultats par défi (ADR-010, contrats-defis.md §3.3, maquette 22) : /defis/:id montre les
// chiffres, le top 5 et la suite du classement (20 au plus) d'un défi, relus toutes les 60 s tant
// que l'onglet est visible. /defis liste le défi en cours, le prochain et les défis terminés.
// Sous 10 set-lists, seuls les totaux sont publiés (DEF-3). Aucun classement individuel.
import { useCallback } from 'react'
import { Link, useParams } from 'react-router'
import type { ChallengeStats, ChallengeSummary } from '../../../shared/api-types.ts'
import { challengeStatusAt } from '../../../shared/challenges.ts'
import { CHALLENGE_STATS_TTL_MS, VOTE_STATS_POLL_INTERVAL_MS } from '../../../shared/constants.ts'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { RankList, type RankItem } from '../../components/results/RankList.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { StatTile } from '../../components/ui/StatTile.tsx'
import { useCampaign } from '../../features/catalog/useCatalog.ts'
import {
  allChallenges,
  challengeEntryPath,
  isGuestsChallenge,
  isVote,
  type ChallengeView,
  useChallenges,
  useChallengeView,
} from '../../features/challenges/useChallenges.ts'
import { percentOf, usePolling } from '../../features/results/useStats.ts'
import { readChallengeStats } from '../../lib/api.ts'
import { cx } from '../../lib/cx.ts'
import { formatDate, formatNumber, formatPercent, formatTime } from '../../lib/format.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'
import { useResource, type Fetcher } from '../../lib/useResource.ts'
import { rankResults } from '../../features/votes/VoteCard.tsx'
import { VoteShare } from '../../features/votes/VoteShare.tsx'
import { challengeIdOf } from './challengeId.ts'

const r = t.challengeResults
const PAGE = 'gutter-x min-h-[calc(100dvh-4rem)] pt-1 pb-10 lg:mx-auto lg:max-w-3xl lg:pt-6'
const labelCaps = 'text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase'
const eyebrowClass =
  'text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase'

export { challengeIdOf }

function useChallengeStats(id: number) {
  const fetcher = useCallback<Fetcher<ChallengeStats | null>>(
    (signal) => readChallengeStats<ChallengeStats | null>(id, { signal }),
    [id],
  )
  // ADR-019 : une lecture en cache n'est pas plus vieille que le cache du Worker.
  return useResource(`challenge-stats:${id}`, fetcher, { staleTime: CHALLENGE_STATS_TTL_MS })
}

function rankItems(stats: ChallengeStats, list: ChallengeStats['ranking']): RankItem[] {
  const total = stats.totals.participations
  return (list ?? []).map((track) => {
    const count = formatNumber(track.selections)
    const percent = `${percentOf(track.selections, total)}\u00a0%`
    return {
      id: track.trackId,
      label: track.title,
      value: t.results.line(count, percent),
      valueSr: t.results.lineSr(count, track.selections, percent),
      amount: track.selections,
    }
  })
}

/** Sprint G3 : guests du défi, au format de RankList (part des set-lists du défi). */
function guestItems(stats: ChallengeStats): RankItem[] {
  const guests: unknown = stats.guests
  if (!Array.isArray(guests)) return []
  return (guests as NonNullable<ChallengeStats['guests']>).map((guest) => {
    const count = formatNumber(guest.selections)
    const percent = `${Math.round(guest.percent)}\u00a0%`
    return {
      id: guest.guestId,
      label: guest.name,
      value: t.results.line(count, percent),
      valueSr: t.results.lineSr(count, guest.selections, percent),
      amount: guest.selections,
    }
  })
}

/** Le défi décrit par get_challenges (titre, consigne, dates), cherché parmi les défis publics. */
function useSummary(id: number): ChallengeSummary | null {
  const { data } = useChallenges()
  return allChallenges(data).find((c) => c.id === id) ?? null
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

export function ChallengeResultsPage() {
  const { id: param } = useParams()
  const id = challengeIdOf(param)
  if (id === null) return <NotFound />
  return <ChallengeResults id={id} />
}

function NotFound() {
  return (
    <div className={PAGE}>
      <p className={eyebrowClass}>{r.eyebrow}</p>
      <h1 className="mt-2 font-display text-[2.5rem] leading-[0.92] font-black uppercase lg:text-section-l">
        {r.notFoundTitle}
      </h1>
      <p className="mt-4">{r.notFound}</p>
      <ButtonLink to="/defis" variant="secondary" className="mt-4">
        {r.allChallenges}
      </ButtonLink>
    </div>
  )
}

function ChallengeResults({ id }: { id: number }) {
  const { data: stats, error, fetching, reload, updatedAt } = useChallengeStats(id)
  const summary = useSummary(id)
  const vote = (stats?.kind ?? summary?.kind ?? 'setlist') !== 'setlist'
  // DEF-14, ADR-019 : un vote se relit toutes les 10 s, onglet visible seulement ; en cas d'échec,
  // les derniers résultats restent affichés avec l'heure de leur calcul.
  usePolling(reload, updatedAt, vote ? VOTE_STATS_POLL_INTERVAL_MS : undefined)
  const { campaign } = useCampaign()
  const view = useChallengeView(
    summary ? { computedAt: '', current: summary, next: null, history: [] } : undefined,
  )
  if (stats === null) return <NotFound />

  if (vote)
    return (
      <VoteResults
        id={id}
        summary={summary}
        view={voteView(summary)}
        stats={stats}
        error={error}
        fetching={fetching}
        reload={reload}
      />
    )

  const active = view.kind === 'active' && campaign?.isOpen !== false
  const participations = stats?.totals.participations ?? null
  const ranking = stats?.ranking ?? null
  const guests = stats ? guestItems(stats) : []
  const guestsFirst = isGuestsChallenge(summary)
  // Défi sur les guests : leur bloc vient en premier, dans le DOM comme à l'écran.
  const guestsBlock =
    guests.length > 0 ? (
      <section aria-labelledby="guests-defi" className={guestsFirst ? 'mt-7' : 'mt-6'}>
        <h2 id="guests-defi" className={labelCaps}>
          {r.guests}
        </h2>
        <p className="mt-1 text-[0.8125rem] text-muted">{r.guestsNote}</p>
        <RankList label={r.guests} items={guests} className="mt-4" />
      </section>
    ) : null

  return (
    <div className={PAGE}>
      <p className={eyebrowClass}>{r.eyebrow}</p>
      <h1 className="mt-2 font-display text-[2.5rem] leading-[0.92] font-black uppercase lg:text-section-l">
        {summary?.title ?? '…'}
      </h1>
      {summary && (
        <>
          <p className="mt-3 text-[0.9375rem]">{summary.description}</p>
          <p className="mt-2 text-caption text-muted">
            {formatDate(summary.startsAt)} {formatTime(summary.startsAt)} →{' '}
            {formatDate(summary.endsAt)} {formatTime(summary.endsAt)}
            {view.kind !== 'none' && ` · ${t.challenge.status[view.kind]}`}
          </p>
        </>
      )}

      {!stats && error ? (
        <Banner
          blocking
          className="mt-6"
          title={r.loadError}
          action={
            <Button variant="secondary" onClick={reload} className="self-start">
              {t.retry}
            </Button>
          }
        >
          {messageFor(error.code, 'load')}
        </Banner>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4">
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

          {!stats ? (
            <div role="status" className="mt-7 flex flex-col gap-4">
              <span className="sr-only">{t.loading}</span>
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-11" />
              ))}
            </div>
          ) : ranking === null ? (
            <p className="mt-7 text-[0.9375rem]">
              {stats.totals.participations === 0
                ? r.noEntries
                : r.waitingText(
                    formatNumber(stats.totals.participations),
                    stats.totals.participations,
                  )}
            </p>
          ) : (
            <>
              {guestsFirst && guestsBlock}
              <section aria-labelledby="top-defi" className="mt-7">
                <h2 id="top-defi" className={labelCaps}>
                  {r.top}
                </h2>
                <RankList label={r.top} items={rankItems(stats, stats.top)} className="mt-4" />
              </section>
              {ranking.length > 5 && (
                <section aria-labelledby="suite-defi" className="mt-6">
                  <h2 id="suite-defi" className={labelCaps}>
                    {r.ranking}
                  </h2>
                  <ol start={6} aria-label={r.rankingSr} className="mt-3 flex flex-col gap-2">
                    {ranking.slice(5).map((track, i) => (
                      <li
                        key={track.trackId}
                        className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-baseline"
                      >
                        <span aria-hidden="true" className="font-display font-black text-tape">
                          {i + 6}
                        </span>
                        <span className="truncate text-[0.875rem] font-semibold uppercase">
                          {track.title}
                        </span>
                        <span className="pl-3 text-[0.75rem] text-muted">
                          {formatNumber(track.selections)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {!guestsFirst && guestsBlock}
            </>
          )}

          {stats && (
            <div className="mt-6 flex items-center justify-between gap-4" aria-live="polite">
              <p
                className={cx(
                  'text-[0.8125rem]',
                  error ? 'font-semibold text-warning' : 'text-muted',
                )}
              >
                {error
                  ? t.results.refreshFailed(formatTime(stats.computedAt))
                  : t.results.updated(formatTime(stats.computedAt))}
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
          )}
          <p className="mt-2 text-[0.8125rem] text-muted">{t.results.transparency}</p>
        </>
      )}

      {active && (
        <ButtonLink to={challengeEntryPath(summary)} fullWidth className="mt-6">
          {t.challenge.cta}
        </ButtonLink>
      )}
      <p className="mt-6 flex flex-wrap gap-x-5 text-[0.875rem] font-semibold">
        <Link to="/defis" className="min-h-11 content-center underline underline-offset-4">
          {r.allChallenges}
        </Link>
        <Link to="/resultats" className="min-h-11 content-center underline underline-offset-4">
          {r.globalResults}
        </Link>
      </p>
      <IndependenceNote short className="mt-6" />
    </div>
  )
}

/** Statut affiché d'un vote : challengeView ne montre que les défis de set-list (ADR-013). */
function voteView(summary: ChallengeSummary | null): ChallengeView['kind'] {
  if (!summary) return 'none'
  const status = challengeStatusAt({ state: 'scheduled', ...summary }, new Date())
  return status === 'scheduled' ? 'upcoming' : status === 'active' ? 'active' : 'completed'
}

/** Résultats d'un duel de guests ou d'une chanson d'entrée (ADR-015) : participations, puis la
 * répartition par option à partir de 10 participations valides. */
function VoteResults({
  id,
  summary,
  view,
  stats,
  error,
  fetching,
  reload,
}: {
  id: number
  summary: ChallengeSummary | null
  view: ChallengeView['kind']
  stats: ChallengeStats | undefined
  error: ReturnType<typeof useChallengeStats>['error']
  fetching: boolean
  reload: () => void
}) {
  const v = t.vote
  const kind = stats?.kind ?? summary?.kind
  const participations = stats?.totals.participations ?? null
  const items = stats ? optionItems(stats) : []
  return (
    <div className={PAGE}>
      <p className={eyebrowClass}>
        {kind && kind !== 'setlist' ? v.kind[kind] : v.kind.guest_duel}
      </p>
      <h1 className="mt-2 font-display text-[2.5rem] leading-[0.92] font-black uppercase lg:text-section-l">
        {summary?.title ?? '…'}
      </h1>
      {summary && (
        <>
          <p className="mt-3 text-[0.9375rem]">{summary.description}</p>
          <p className="mt-2 text-caption text-muted">
            {formatDate(summary.startsAt)} {formatTime(summary.startsAt)} →{' '}
            {formatDate(summary.endsAt)} {formatTime(summary.endsAt)}
            {view !== 'none' && ` · ${t.challenge.status[view]}`}
          </p>
        </>
      )}
      {(kind === 'guest_duel' || (stats ?? summary)?.answerSource === 'guests') && (
        <p className="mt-1 text-caption text-muted">{v.guestsNote}</p>
      )}

      {!stats && error ? (
        <Banner
          blocking
          className="mt-6"
          title={r.loadError}
          action={
            <Button variant="secondary" onClick={reload} className="self-start">
              {t.retry}
            </Button>
          }
        >
          {messageFor(error.code, 'load')}
        </Banner>
      ) : (
        <>
          <StatTile
            value={participations}
            label={v.count('', participations ?? 0).trim()}
            className="mt-6 rounded-paper bg-stage px-3.5 pt-3 pb-3.5"
          />
          {!stats ? (
            <div role="status" className="mt-7 flex flex-col gap-4">
              <span className="sr-only">{t.loading}</span>
              <Skeleton className="h-11" />
              <Skeleton className="h-11" />
            </div>
          ) : items.length === 0 ? (
            <p className="mt-7 text-[0.9375rem]">
              {stats.totals.participations === 0
                ? v.noEntries
                : v.waiting(formatNumber(stats.totals.participations), stats.totals.participations)}
            </p>
          ) : (
            <section aria-labelledby="options-vote" className="mt-7">
              <h2 id="options-vote" className={labelCaps}>
                {v.resultsTitle}
              </h2>
              <RankList label={v.resultsTitle} items={items} className="mt-4" />
              {(stats.maxSelections ?? 1) > 1 && (
                <p className="mt-3 text-[0.8125rem] text-muted">{v.multipleNote}</p>
              )}
              {kind && kind !== 'setlist' && stats.options && (
                <>
                  <h3 className="mt-6 text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase">
                    {t.voteCard.resultsShareHeading}
                  </h3>
                  <VoteShare
                    className="mt-3"
                    variant="results"
                    challengeId={id}
                    kind={kind}
                    title={summary?.title ?? ''}
                    question={summary?.description}
                    guests={kind === 'guest_duel' || stats.answerSource === 'guests'}
                    multiple={(stats.maxSelections ?? 1) > 1}
                    results={stats.options}
                    participations={stats.totals.participations}
                    computedAt={stats.computedAt}
                  />
                </>
              )}
            </section>
          )}
          {stats && (
            <div className="mt-6 flex items-center justify-between gap-4" aria-live="polite">
              <p
                className={cx(
                  'text-[0.8125rem]',
                  error ? 'font-semibold text-warning' : 'text-muted',
                )}
              >
                {error
                  ? t.results.refreshFailed(formatTime(stats.computedAt))
                  : t.results.updated(formatTime(stats.computedAt))}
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
          )}
          <p className="mt-2 text-[0.8125rem] text-muted">{v.participationsNote}</p>
        </>
      )}

      {view === 'active' && (
        <ButtonLink to={`/defis/${id}/voter`} fullWidth className="mt-6">
          {v.cta}
        </ButtonLink>
      )}
      <p className="mt-6 flex flex-wrap gap-x-5 text-[0.875rem] font-semibold">
        <Link to="/defis" className="min-h-11 content-center underline underline-offset-4">
          {r.allChallenges}
        </Link>
      </p>
      <IndependenceNote short className="mt-6" />
    </div>
  )
}

/** /defis : défi en cours, prochain, défis terminés. */
export function ChallengesIndexPage() {
  const { data, error, reload } = useChallenges()
  const view = useChallengeView(data)
  const history = data && Array.isArray(data.history) ? data.history : []
  const current = view.kind === 'active' ? view.challenge : null
  const next = data?.next && data.next.id !== current?.id ? data.next : null
  const done = history.filter((c) => c.id !== current?.id)
  // ADR-013 : les votes ouverts rejoignent « En cours », ceux à venir « À venir ».
  const votes = (Array.isArray(data?.active) ? data.active : []).filter(isVote)
  const upcomingVotes = (Array.isArray(data?.upcoming) ? data.upcoming : []).filter(isVote)
  const running = [...(current ? [current] : []), ...votes]
  const coming = [...(next ? [next] : []), ...upcomingVotes]

  return (
    <div className={PAGE}>
      <p className={eyebrowClass}>{t.challenge.eyebrow}</p>
      <h1 className="mt-2 font-display text-recall leading-[0.87] font-black uppercase">
        {r.indexTitle}
      </h1>
      <p className="mt-3 text-[0.9375rem] text-muted">{r.indexIntro}</p>

      {!data && error ? (
        <Banner
          blocking
          className="mt-6"
          title={r.loadError}
          action={
            <Button variant="secondary" onClick={reload} className="self-start">
              {t.retry}
            </Button>
          }
        >
          {messageFor(error.code, 'load')}
        </Banner>
      ) : !data ? (
        <div role="status" className="mt-7">
          <span className="sr-only">{t.loading}</span>
          <Skeleton className="h-40 rounded-paper" />
        </div>
      ) : running.length === 0 && coming.length === 0 && done.length === 0 ? (
        <p className="mt-7">{r.empty}</p>
      ) : (
        <>
          {running.length === 0 && coming.length === 0 && <p className="mt-7">{r.noneOpen}</p>}
          {running.length > 0 && <ChallengeGroup title={r.current} challenges={running} />}
          {coming.length > 0 && (
            <ChallengeGroup title={r.next} challenges={coming} linked={false} />
          )}
          {done.length > 0 && <ChallengeGroup title={r.history} challenges={done} />}
        </>
      )}
      <IndependenceNote short className="mt-8" />
    </div>
  )
}

function ChallengeGroup({
  title,
  challenges,
  linked = true,
}: {
  title: string
  challenges: ChallengeSummary[]
  linked?: boolean
}) {
  return (
    <section className="mt-8">
      <h2 className={labelCaps}>{title}</h2>
      <ul className="mt-3 flex flex-col divide-y divide-paper/10">
        {challenges.map((c) => (
          <li key={c.id} className="py-3">
            {linked ? (
              <Link
                to={`/defis/${c.id}`}
                aria-label={r.open(c.title)}
                className="block min-h-11 font-semibold uppercase underline-offset-4 hover:underline"
              >
                {c.title}
              </Link>
            ) : (
              <p className="font-semibold uppercase">{c.title}</p>
            )}
            <p className="text-caption text-muted">
              {formatDate(c.startsAt)} → {formatDate(c.endsAt)}
              {linked &&
                (isVote(c)
                  ? ` · ${t.vote.count(formatNumber(c.participations), c.participations)}`
                  : ` · ${formatNumber(c.participations)} ${t.results.participations(c.participations)}`)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
