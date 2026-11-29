// Tableau de bord (maquette A2, UC-19, D-2) : 5 tuiles, set-lists par jour et par heure, partages
// par canal, tops et rappel des quotas. Tout vient de admin_dashboard, calculé à la demande sur les
// tables (l'admin voit aussi ce qui reste sous les seuils de publication).
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { ShareChannel } from '../../../shared/api-types.ts'
import {
  DAYS_SHOWN,
  durationLong,
  durationShort,
  getDashboard,
  lastDays,
  today,
  type AdminDashboard,
} from '../../features/admin/dashboard.ts'
import type { AdminFailure } from '../../features/admin/data.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber, formatTime } from '../../lib/format.ts'
import { a } from './messages.fr.ts'
import { FailureBanner, LINK_BUTTON, PageHeader } from './ui.tsx'

const d = a.dashboard

const PANEL = 'rounded-paper bg-stage p-5'
const LABEL = 'text-[0.8125rem] font-semibold tracking-[0.06em] text-muted uppercase'
const CHANNELS: ShareChannel[] = ['whatsapp', 'download', 'native', 'copy']
const TOP = 3

const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

export function DashboardPage() {
  const [data, setData] = useState<AdminDashboard | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    void getDashboard().then((result) => {
      if (!alive) return
      if (result.ok) {
        setData(result.value)
        setFailure(null)
      } else setFailure(result.failure)
    })
    return () => {
      alive = false
    }
  }, [version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])

  return (
    <>
      <PageHeader title={d.title} />
      {failure && <FailureBanner failure={failure} onRetry={reload} className="mt-6" />}
      {!data && !failure && (
        <p role="status" className="mt-6 text-muted">
          {a.loading}
        </p>
      )}
      {data && <Dashboard data={data} onRefresh={reload} />}
    </>
  )
}

function Dashboard({ data, onRefresh }: { data: AdminDashboard; onRefresh: () => void }) {
  const now = Date.parse(data.computedAt)
  const days = lastDays(data.byDay, now)
  const day = today(data.byDay, now)
  const { totals, composeDuration: dur } = data
  const perSetlist = totals.participations ? totals.shares / totals.participations : 0
  const maxShare = Math.max(1, ...CHANNELS.map((c) => data.shares[c] ?? 0))

  return (
    <div className="mt-6 flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <Tile
          value={formatNumber(totals.participations)}
          label={d.valid}
          note={d.excluded(formatNumber(totals.excluded), totals.excluded)}
        />
        <Tile
          value={formatNumber(day.count)}
          label={d.today}
          note={
            day.change === null
              ? d.yesterday(formatNumber(day.yesterday))
              : d.vsYesterday(day.change)
          }
        />
        <Tile
          value={dur.median === null ? '—' : durationLong(dur.median)}
          label={d.median}
          note={
            dur.q1 === null || dur.q3 === null
              ? d.noDuration
              : d.quartiles(durationShort(dur.q1), durationShort(dur.q3))
          }
        />
        <Tile
          value={formatNumber(totals.shares)}
          label={d.shares}
          note={d.perSetlist(decimal.format(perSetlist))}
        />
        <Tile value={formatNumber(totals.pending)} label={d.pending} note={d.pendingNote} />
      </dl>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="par-jour" className={PANEL}>
          <h2 id="par-jour" className={LABEL}>
            {d.byDay(DAYS_SHOWN)}
          </h2>
          <Bars
            label={d.byDayLabel}
            columns={d.columns}
            className="h-56"
            bars={days.map((x, i) => ({
              key: x.day,
              value: x.participations,
              tick: String(Number(x.day.slice(8))),
              name: `${x.day.slice(8)}/${x.day.slice(5, 7)}`,
              highlight: i === days.length - 1,
            }))}
            showValues
          />
        </section>

        <section aria-labelledby="par-canal" className={PANEL}>
          <h2 id="par-canal" className={LABEL}>
            {d.channels}
          </h2>
          <ul className="mt-5 flex flex-col gap-6">
            {CHANNELS.map((c) => {
              const n = data.shares[c] ?? 0
              return (
                <li key={c}>
                  <p className="flex justify-between gap-4">
                    <span className="font-semibold">{d.channelNames[c]}</span>
                    <span className="text-[0.875rem] text-muted tabular-nums">
                      {formatNumber(n)}
                    </span>
                  </p>
                  <div aria-hidden="true" className="mt-2 h-1.5 rounded-full bg-concrete">
                    <div
                      className="h-full rounded-full bg-signal"
                      style={{ width: `${(n / maxShare) * 100}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="par-heure" className={PANEL}>
          <h2 id="par-heure" className={LABEL}>
            {d.byHour}
          </h2>
          <Bars
            label={d.byHourLabel}
            columns={d.hourColumns}
            className="h-28"
            bars={data.byHour.map((h) => ({
              key: String(h.hour),
              value: h.participations,
              tick: h.hour % 6 === 0 ? String(h.hour) : '',
              name: d.hour(h.hour),
              highlight: false,
            }))}
          />
        </section>

        <section
          aria-label={`${d.topTracks}, ${d.topGuests}`}
          className={cx(PANEL, 'grid gap-6 md:grid-cols-2')}
        >
          <Top
            title={d.topTracks}
            items={data.topTracks
              .slice(0, TOP)
              .map((x) => ({ id: x.id, name: x.title, value: formatNumber(x.selections) }))}
          />
          <Top
            title={d.topGuests}
            items={data.topGuests.slice(0, TOP).map((x) => ({
              id: x.id,
              name: x.name,
              value: totals.participations
                ? `${Math.round((x.selections / totals.participations) * 100)}\u00a0%`
                : '—',
            }))}
          />
        </section>
      </div>

      <section
        aria-labelledby="quotas"
        className={cx(PANEL, 'flex flex-wrap items-end justify-between gap-x-10 gap-y-4')}
      >
        <div className="max-w-[44rem]">
          <h2 id="quotas" className={LABEL}>
            {d.quotas}
          </h2>
          <p className="mt-3">{d.quotasText}</p>
        </div>
        <p className="flex flex-col gap-1">
          <a
            className={LINK_BUTTON}
            href="https://dash.cloudflare.com/"
            target="_blank"
            rel="noreferrer"
          >
            {d.cloudflare}
          </a>
          <a
            className={LINK_BUTTON}
            href="https://supabase.com/dashboard/projects"
            target="_blank"
            rel="noreferrer"
          >
            {d.supabase}
          </a>
        </p>
      </section>

      <p className="flex flex-wrap items-center gap-3 text-[0.8125rem] text-muted">
        <span>{d.computedAt(formatTime(data.computedAt))}</span>
        <button type="button" className={LINK_BUTTON} onClick={onRefresh}>
          {d.refresh}
        </button>
      </p>
    </div>
  )
}

function Tile({ value, label, note }: { value: string; label: string; note: string }) {
  return (
    <div className={cx(PANEL, 'flex min-h-28 flex-col')}>
      <dt className="order-2 mt-1 font-semibold">{label}</dt>
      <dd className="order-1 font-display text-[2rem] leading-none md:text-[2.75rem] font-black whitespace-nowrap text-signal tabular-nums">
        {value}
      </dd>
      <dd className="order-3 mt-1 text-[0.8125rem] text-muted">{note}</dd>
    </div>
  )
}

type Bar = { key: string; value: number; tick: string; name: string; highlight: boolean }

/**
 * Histogramme en barres. Le dessin est décoratif ; les mêmes données sont lues par un lecteur
 * d'écran dans un tableau masqué.
 */
function Bars({
  bars,
  label,
  columns,
  className,
  showValues = false,
}: {
  bars: Bar[]
  label: string
  columns: readonly string[]
  className: string
  showValues?: boolean
}) {
  const max = Math.max(1, ...bars.map((b) => b.value))
  return (
    <>
      <div aria-hidden="true" className={cx('mt-4 flex items-end gap-1 md:gap-2', className)}>
        {bars.map((b) => (
          <div key={b.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
            {showValues && b.value > 0 && (
              <span className="mb-1 text-[0.6875rem] text-muted tabular-nums max-md:hidden">
                {b.value}
              </span>
            )}
            <div
              className={cx(
                'w-full max-w-8 rounded-t-[2px]',
                b.highlight ? 'bg-signal' : 'bg-tape',
              )}
              style={{ height: `${(b.value / max) * 100}%`, minHeight: b.value ? 2 : 0 }}
            />
            <span className="mt-2 h-4 text-[0.75rem] text-muted tabular-nums">{b.tick}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bars.map((b) => (
            <tr key={b.key}>
              <th scope="row">{b.name}</th>
              <td>{b.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Top({
  title,
  items,
}: {
  title: string
  items: { id: number; name: string; value: string }[]
}): ReactNode {
  return (
    <div>
      <h2 className={LABEL}>{title}</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-muted">{d.noTop}</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-1 text-[0.9375rem]">
          {items.map((x, i) => (
            <li key={x.id} className="break-words">
              {i + 1} {x.name.toUpperCase()} · <span className="tabular-nums">{x.value}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
