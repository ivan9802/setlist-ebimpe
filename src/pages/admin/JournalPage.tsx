// Journal des actions (maquette A8, RG-MOD-02) : qui a fait quoi, sur quoi, avec quel détail. En
// lecture seule : la base n'autorise que l'ajout. Les lignes viennent de private.audit_row (tables)
// et des procédures admin_* (exclusions, recalculs).
import { useCallback, useEffect, useState } from 'react'
import { getCatalogNames, type AdminFailure, type CatalogNames } from '../../features/admin/data.ts'
import {
  JOURNAL_PAGE,
  listJournal,
  type JournalEntry,
  type JournalGroup,
  type JournalPeriod,
} from '../../features/admin/journal.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber } from '../../lib/format.ts'
import { a } from './messages.fr.ts'
import {
  FailureBanner,
  LINK_BUTTON,
  PageHeader,
  PillSelect,
  TABLE,
  TD,
  TH,
  dateTime,
} from './ui.tsx'

const j = a.journal

type Line = { action: string; target: string; detail: string }

const show = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return a.none
  if (typeof value === 'boolean') return value ? j.yes : j.no
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** État d'un défi en français (« Brouillon → À venir »), le reste tel quel. */
const showField = (field: string, value: unknown): string =>
  field === 'state' && typeof value === 'string' && value in a.challenges.status
    ? a.challenges.status[value as keyof typeof a.challenges.status]
    : show(value)

const VERBS = {
  tracks: ['trackInsert', 'trackUpdate', 'trackDelete'],
  projects: ['projectInsert', 'projectUpdate', 'projectDelete'],
  guests: ['guestInsert', 'guestUpdate', 'guestDelete'],
  blocked_terms: ['termInsert', 'termUpdate', 'termDelete'],
  challenges: ['challengeInsert', 'challengeUpdate', 'challengeDelete'],
} as const

const OPS = ['insert', 'update', 'delete'] as const

/** Ligne du journal en français : action, cible et détail (maquette A8). */
export function describeEntry(e: JournalEntry, names: CatalogNames | null): Line {
  const d = e.details
  const row = (d.new ?? d.old ?? {}) as Record<string, unknown>
  const changes = (d.changes ?? {}) as Record<string, [unknown, unknown]>
  const origin = d.origin === 'sql' ? j.fromSql : ''
  const changed = Object.entries(changes)
    .map(
      ([field, [before, after]]) =>
        `${j.fields[field] ?? field} : ${showField(field, before)} → ${showField(field, after)}`,
    )
    .join(' · ')
  const id = e.targetId ?? ''

  if (e.action === 'playlist_exclude') {
    const reason =
      typeof d.reason === 'string'
        ? a.setlists.reasons[d.reason as keyof typeof a.setlists.reasons]
        : null
    const comment = typeof d.comment === 'string' && d.comment ? ` « ${d.comment} »` : ''
    return {
      action: j.actions.exclude,
      target: j.targets.playlist(id),
      detail: (reason ? j.reason(reason) : '') + comment + origin,
    }
  }
  if (e.action === 'playlist_restore')
    return {
      action: j.actions.restore,
      target: j.targets.playlist(id),
      detail: j.restored + origin,
    }
  if (e.action === 'response_exclude') {
    const comment = typeof d.comment === 'string' && d.comment ? `« ${d.comment} »` : ''
    return {
      action: j.actions.responseExclude,
      target: j.targets.response(id),
      detail:
        [j.targets.challenge(String(d.challengeId ?? '')), comment].filter(Boolean).join(' · ') +
        origin,
    }
  }
  if (e.action === 'challenge_options')
    return {
      action: j.actions.challengeOptions,
      target: j.targets.challenge(id),
      detail: j.optionsCount(Array.isArray(d.options) ? d.options.length : 0) + origin,
    }
  if (e.action === 'stats_refresh_full')
    return { action: j.actions.refresh, target: j.targets.stats, detail: origin.trim() }

  const op = OPS.indexOf(e.action as (typeof OPS)[number])
  if (e.table === 'campaign_settings') {
    const open = changes.is_open
    const action = open
      ? open[1]
        ? j.actions.campaignOpened
        : j.actions.campaignClosed
      : j.actions.campaignUpdated
    return { action, target: j.targets.campaign, detail: changed + origin }
  }
  if (op === -1 || !(e.table in VERBS))
    return { action: j.actions.other(e.action), target: e.table, detail: changed + origin }

  const verb = VERBS[e.table as keyof typeof VERBS][op] ?? 'trackUpdate'
  let target: string
  if (e.table === 'blocked_terms') target = j.targets.terms
  else {
    const known =
      e.table === 'tracks'
        ? names?.tracks.get(Number(id))?.title
        : e.table === 'guests'
          ? names?.guests.get(Number(id))
          : undefined
    const own = row.title ?? row.name ?? row.artist_name
    target = typeof own === 'string' ? own : (known ?? j.targets.item(id))
  }
  let detail: string
  if (e.table === 'blocked_terms' && e.action !== 'update') {
    const category =
      typeof row.category === 'string'
        ? (a.moderation.categories[row.category] ?? row.category)
        : null
    const mode =
      row.match_mode === 'word' || row.match_mode === 'substring'
        ? a.moderation.modesShort[row.match_mode]
        : null
    detail = [`« ${show(row.term ?? id)} »`, mode, category].filter(Boolean).join(' · ')
  } else if (e.action === 'insert') detail = j.created
  else if (e.action === 'delete') detail = j.deleted
  else detail = changed
  return { action: j.actions[verb], target, detail: detail + origin }
}

export function JournalPage() {
  const [group, setGroup] = useState<JournalGroup>('all')
  const [period, setPeriod] = useState<JournalPeriod>('7d')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<{ entries: JournalEntry[]; total: number } | null>(null)
  const [names, setNames] = useState<CatalogNames | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    void listJournal({ group, period, page }, Date.now()).then((result) => {
      if (!alive) return
      if (result.ok) {
        setData(result.value)
        setFailure(null)
      } else setFailure(result.failure)
    })
    return () => {
      alive = false
    }
  }, [group, period, page, version])

  // Noms des titres et des guests, pour les lignes qui ne portent que leur numéro.
  useEffect(() => {
    let alive = true
    void getCatalogNames().then((result) => {
      if (alive && result.ok) setNames(result.value)
    })
    return () => {
      alive = false
    }
  }, [])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const total = data?.total ?? 0
  const last = Math.min(total, (page + 1) * JOURNAL_PAGE)

  return (
    <>
      <PageHeader title={j.title} />
      <div className="mt-6 flex flex-wrap gap-2">
        <PillSelect
          label={j.action}
          value={group}
          onChange={(e) => {
            setGroup(e.target.value as JournalGroup)
            setPage(0)
          }}
        >
          {(Object.keys(j.groups) as JournalGroup[]).map((key) => (
            <option key={key} value={key}>
              {j.groups[key]}
            </option>
          ))}
        </PillSelect>
        <PillSelect
          label={j.period}
          value={period}
          onChange={(e) => {
            setPeriod(e.target.value as JournalPeriod)
            setPage(0)
          }}
        >
          {(Object.keys(j.periods) as JournalPeriod[]).map((key) => (
            <option key={key} value={key}>
              {j.periods[key]}
            </option>
          ))}
        </PillSelect>
      </div>

      {failure && <FailureBanner failure={failure} onRetry={reload} className="mt-6" />}
      {!data && !failure && (
        <p role="status" className="mt-6 text-muted">
          {a.loading}
        </p>
      )}
      {data && data.entries.length === 0 && <p className="py-8 text-muted">{j.empty}</p>}
      {data && data.entries.length > 0 && (
        <table className={cx(TABLE, 'mt-6 max-lg:block')} aria-label={j.tableLabel}>
          <thead className="max-lg:hidden">
            <tr>
              {j.columns.map((column) => (
                <th key={column} scope="col" className={TH}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
            {data.entries.map((e) => {
              const line = describeEntry(e, names)
              return (
                <tr
                  key={e.id}
                  className="max-lg:flex max-lg:flex-col max-lg:gap-1 max-lg:rounded-control max-lg:bg-stage max-lg:p-4 max-lg:[&>td]:h-auto max-lg:[&>td]:border-0 max-lg:[&>td]:p-0"
                >
                  <td className={cx(TD, 'whitespace-nowrap tabular-nums')}>{dateTime(e.at)}</td>
                  <td className={TD}>{line.action}</td>
                  <td className={cx(TD, 'break-words')}>{line.target}</td>
                  <td className={cx(TD, 'break-words text-[0.875rem]')}>{line.detail || a.none}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {data && total > JOURNAL_PAGE && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-[0.875rem]">
          <p className="text-muted tabular-nums">
            {a.range(
              formatNumber(page * JOURNAL_PAGE + 1),
              formatNumber(last),
              formatNumber(total),
            )}
          </p>
          <div className="flex gap-4">
            <button
              type="button"
              className={LINK_BUTTON}
              aria-disabled={page === 0}
              onClick={() => page > 0 && setPage(page - 1)}
            >
              {a.previous}
            </button>
            <button
              type="button"
              className={LINK_BUTTON}
              aria-disabled={last >= total}
              onClick={() => last < total && setPage(page + 1)}
            >
              {a.next}
            </button>
          </div>
        </div>
      )}
      <p className="mt-6 text-[0.8125rem] text-muted">{j.note}</p>
    </>
  )
}
