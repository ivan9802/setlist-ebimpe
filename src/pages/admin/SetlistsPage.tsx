// Set-lists (maquettes A5 et A5b, UC-16, RG-MOD-01 à 03) : recherche par pseudo ou code, filtres,
// pagination, puis exclusion avec un motif obligatoire, ou rétablissement. Aucune exclusion n'est
// automatique : la liste montre la durée de composition, un indice d'abus parmi d'autres.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { SearchField } from '../../components/ui/SearchField.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import {
  EXCLUSION_REASONS,
  PAGE_SIZE,
  getCatalogNames,
  listPlaylists,
  setPlaylistStatus,
  type AdminFailure,
  type AdminPlaylist,
  type CatalogNames,
  type ExclusionReason,
  type PeriodFilter,
  type PlaylistPage,
  type StatusFilter,
} from '../../features/admin/data.ts'
import { cx } from '../../lib/cx.ts'
import { formatDate, formatNumber, formatTime } from '../../lib/format.ts'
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

const t = a.setlists

/** Délai avant de lancer la recherche pendant la frappe. */
const SEARCH_DELAY_MS = 300

type Target = { playlist: AdminPlaylist; action: 'exclude' | 'restore' | 'view' }

export function SetlistsPage() {
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [period, setPeriod] = useState<PeriodFilter>('24h')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<PlaylistPage | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [version, setVersion] = useState(0)
  const [target, setTarget] = useState<Target | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search)
      setPage(0)
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let active = true
    void listPlaylists({ search: query, status, period, page }, Date.now()).then((result) => {
      if (!active) return
      if (result.ok) {
        setData(result.value)
        setFailure(null)
      } else setFailure(result.failure)
    })
    return () => {
      active = false
    }
  }, [query, status, period, page, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const close = useCallback(() => setTarget(null), [])

  const total = data?.total ?? 0
  const first = total === 0 ? 0 : page * PAGE_SIZE + 1
  const last = Math.min(total, (page + 1) * PAGE_SIZE)

  return (
    <>
      <PageHeader title={t.title} />

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="w-full md:w-[22.5rem]">
          <SearchField
            label={t.search}
            placeholder={t.search}
            value={search}
            onChange={setSearch}
          />
        </div>
        <PillSelect
          label={t.status}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as StatusFilter)
            setPage(0)
          }}
        >
          {(Object.keys(t.statusFilter) as StatusFilter[]).map((key) => (
            <option key={key} value={key}>
              {t.statusFilter[key]}
            </option>
          ))}
        </PillSelect>
        <PillSelect
          label={t.period}
          value={period}
          onChange={(e) => {
            setPeriod(e.target.value as PeriodFilter)
            setPage(0)
          }}
        >
          {(Object.keys(t.periodFilter) as PeriodFilter[]).map((key) => (
            <option key={key} value={key}>
              {t.periodFilter[key]}
            </option>
          ))}
        </PillSelect>
      </div>

      {failure && <FailureBanner failure={failure} onRetry={reload} className="mt-6" />}

      <div className="mt-6" aria-busy={data === null && !failure}>
        {data && data.rows.length === 0 ? (
          <p className="py-8 text-muted">{t.empty}</p>
        ) : (
          <table className={cx(TABLE, 'max-lg:block')} aria-label={t.tableLabel}>
            <thead className="max-lg:hidden">
              <tr>
                {t.columns.map((column, i) => (
                  <th key={column} scope="col" className={cx(TH)}>
                    {i === 7 ? <span className="sr-only">{column}</span> : column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
              {data?.rows.map((p) => (
                <tr
                  key={p.code}
                  className="max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-1 max-lg:rounded-control max-lg:bg-stage max-lg:p-4 max-lg:[&>td]:border-0 max-lg:[&>td]:p-0"
                >
                  <td className={cx(TD, 'tabular-nums')}>{p.code}</td>
                  <td className={cx(TD, 'break-all')}>{p.nickname}</td>
                  <td className={cx(TD, 'tabular-nums')}>{dateTime(p.createdAt)}</td>
                  <td className={cx(TD, 'tabular-nums')}>
                    <span className="lg:hidden">{t.columns[3]} : </span>
                    {p.trackIds.length}
                  </td>
                  <td className={cx(TD, 'tabular-nums')}>
                    <span className="lg:hidden">{t.columns[4]} : </span>
                    {p.guestIds.length}
                  </td>
                  <td className={cx(TD, 'tabular-nums')}>{a.duration(p.durationS)}</td>
                  <td className={cx(TD, p.status === 'valid' ? 'text-success' : 'text-warning')}>
                    {p.status === 'valid' ? t.valid : t.excluded}
                  </td>
                  <td className={cx(TD, 'whitespace-nowrap')}>
                    <button
                      type="button"
                      className={LINK_BUTTON}
                      onClick={() => setTarget({ playlist: p, action: 'view' })}
                    >
                      <span aria-hidden="true">{t.view}</span>
                      <span className="sr-only">{t.viewSr(p.code)}</span>
                    </button>
                    <span aria-hidden="true" className="px-1.5 text-muted">
                      ·
                    </span>
                    {p.status === 'valid' ? (
                      <button
                        type="button"
                        className={LINK_BUTTON}
                        onClick={() => setTarget({ playlist: p, action: 'exclude' })}
                      >
                        <span aria-hidden="true">{t.exclude}</span>
                        <span className="sr-only">{t.excludeSr(p.code)}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={LINK_BUTTON}
                        onClick={() => setTarget({ playlist: p, action: 'restore' })}
                      >
                        <span aria-hidden="true">{t.restore}</span>
                        <span className="sr-only">{t.restoreSr(p.code)}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data === null && !failure && (
          <p role="status" className="py-8 text-muted">
            {a.loading}
          </p>
        )}
      </div>

      {data && total > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-[0.875rem]">
          <p className="text-muted tabular-nums">
            {a.range(formatNumber(first), formatNumber(last), formatNumber(total))}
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

      <p className="mt-8 max-w-[56.25rem] text-[0.875rem] text-muted">{t.hints}</p>

      <StatusDialog
        target={target?.action === 'view' ? null : target}
        onClose={close}
        onDone={(code, action) => {
          toast.show(action === 'exclude' ? t.excluded_toast(code) : t.restored_toast(code))
          reload()
        }}
      />
      <DetailDialog playlist={target?.action === 'view' ? target.playlist : null} onClose={close} />
    </>
  )
}

function meta(p: AdminPlaylist): string {
  return t.meta(p.code, p.nickname, formatDate(p.createdAt), formatTime(p.createdAt))
}

function StatusDialog({
  target,
  onClose,
  onDone,
}: {
  target: Target | null
  onClose: () => void
  onDone: (code: string, action: 'exclude' | 'restore') => void
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  const [reason, setReason] = useState<ExclusionReason | null>(null)
  const [comment, setComment] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)

  // Nouvelle set-list visée : le formulaire repart de zéro (mise à jour pendant le rendu).
  const [shown, setShown] = useState(target)
  if (target !== shown) {
    setShown(target)
    setReason(null)
    setComment('')
    setError(null)
    setFailure(null)
  }

  const excluding = target?.action === 'exclude'

  const confirm = async () => {
    if (!target || pending) return
    if (excluding && !reason) {
      setError(t.reasonRequired)
      return
    }
    setPending(true)
    setFailure(null)
    const result = await setPlaylistStatus(
      target.playlist.code,
      excluding && reason ? { status: 'excluded', reason, comment } : { status: 'valid' },
    )
    setPending(false)
    if (!result.ok) {
      setFailure(result.failure)
      return
    }
    onDone(target.playlist.code, excluding ? 'exclude' : 'restore')
    onClose()
  }

  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={excluding ? t.excludeTitle : t.restoreTitle}
      subtitle={target ? meta(target.playlist) : undefined}
      initialFocus={cancel}
      footer={
        <>
          <Button
            ref={cancel}
            variant="secondary"
            size="compact"
            className="min-w-32"
            onClick={onClose}
          >
            {a.cancel}
          </Button>
          <Button
            size="compact"
            className="min-w-32"
            loading={pending}
            loadingLabel={a.loading}
            onClick={() => void confirm()}
          >
            {excluding ? t.exclude : t.restore}
          </Button>
        </>
      }
    >
      {excluding && (
        <>
          <fieldset aria-describedby={error ? 'motif-erreur' : undefined}>
            <legend className="font-semibold">
              {t.reason} <span aria-hidden="true">*</span>
            </legend>
            <div className="mt-3 flex flex-col gap-1">
              {EXCLUSION_REASONS.map((value) => (
                <label key={value} className="flex min-h-9 cursor-pointer items-center gap-3">
                  <input
                    type="radio"
                    name="motif"
                    value={value}
                    checked={reason === value}
                    required
                    onChange={() => {
                      setReason(value)
                      setError(null)
                    }}
                    className="size-5 accent-signal"
                  />
                  {t.reasons[value]}
                </label>
              ))}
            </div>
          </fieldset>
          {error && (
            <p
              id="motif-erreur"
              role="alert"
              className="mt-2 text-[0.875rem] font-semibold text-warning"
            >
              {error}
            </p>
          )}
          <label htmlFor="motif-commentaire" className="mt-6 block font-semibold">
            {t.comment}
          </label>
          <input
            id="motif-commentaire"
            value={comment}
            maxLength={500}
            onChange={(e) => setComment(e.target.value)}
            className="mt-2 min-h-11 w-full rounded-control border border-concrete bg-concrete px-4 text-paper focus:border-paper"
          />
        </>
      )}
      <p className="mt-6 text-[0.875rem] text-muted">{excluding ? t.excludeNote : t.restoreNote}</p>
      {failure && <FailureBanner failure={failure} className="mt-4" />}
    </Dialog>
  )
}

/** Contenu d'une set-list : titres dans l'ordre et guests, avec le motif d'une exclusion. */
function DetailDialog({
  playlist,
  onClose,
}: {
  playlist: AdminPlaylist | null
  onClose: () => void
}) {
  const closeButton = useRef<HTMLButtonElement>(null)
  const [names, setNames] = useState<CatalogNames | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)

  useEffect(() => {
    if (!playlist || names) return
    let active = true
    void getCatalogNames().then((result) => {
      if (!active) return
      if (result.ok) setNames(result.value)
      else setFailure(result.failure)
    })
    return () => {
      active = false
    }
  }, [playlist, names])

  return (
    <Dialog
      open={playlist !== null}
      onClose={onClose}
      title={playlist ? t.detailTitle(playlist.nickname) : ''}
      subtitle={playlist ? meta(playlist) : undefined}
      initialFocus={closeButton}
      footer={
        <Button
          ref={closeButton}
          variant="secondary"
          size="compact"
          className="min-w-32"
          onClick={onClose}
        >
          {t.close}
        </Button>
      }
    >
      {playlist && (
        <div className="flex flex-col gap-6">
          {playlist.status === 'excluded' && playlist.excludedReason && (
            <p className="font-semibold text-warning">
              {t.detailReason(t.reasons[playlist.excludedReason])}
              {playlist.excludedComment ? ` · ${playlist.excludedComment}` : ''}
            </p>
          )}
          {failure && <FailureBanner failure={failure} />}
          {names && (
            <>
              <section>
                <h3 className="text-[0.75rem] font-semibold tracking-[0.08em] text-muted uppercase">
                  {t.detailTracks}
                </h3>
                <ol className="mt-2 list-decimal pl-6">
                  {playlist.trackIds.map((id) => {
                    const track = names.tracks.get(id)
                    return (
                      <li key={id}>
                        {track ? track.title : t.unknownItem(id)}
                        {track?.featuredArtists && (
                          <span className="text-muted"> feat. {track.featuredArtists}</span>
                        )}
                      </li>
                    )
                  })}
                </ol>
              </section>
              <section>
                <h3 className="text-[0.75rem] font-semibold tracking-[0.08em] text-muted uppercase">
                  {t.detailGuests}
                </h3>
                {playlist.guestIds.length === 0 ? (
                  <p className="mt-2 text-muted">{t.detailNoGuest}</p>
                ) : (
                  <ul className="mt-2">
                    {playlist.guestIds.map((id) => (
                      <li key={id}>{names.guests.get(id) ?? t.unknownItem(id)}</li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
          {!names && !failure && (
            <p role="status" className="text-muted">
              {a.loading}
            </p>
          )}
        </div>
      )}
    </Dialog>
  )
}
