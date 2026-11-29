// Import CSV du catalogue (maquette A3b, CA-20) : le fichier est lu dans le navigateur puis vérifié
// par un essai à blanc de admin_import_catalog. L'aperçu montre les lignes valides, les erreurs
// ligne par ligne et ce que l'import créerait ou mettrait à jour. « Importer » reste inactif tant
// qu'une ligne est invalide : la base refuserait de toute façon (tout ou rien, RG-CAT-06).
import { useRef, useState } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import type { ImportReport, ImportRow } from '../../../shared/admin-contracts.ts'
import type { AdminFailure } from '../../features/admin/data.ts'
import { download } from '../../features/admin/exportCsv.ts'
import {
  IMPORT_MAX_BYTES,
  IMPORT_MODEL,
  describeIssue,
  errorLines,
  importCatalog,
  parseCatalogCsv,
} from '../../features/admin/importCsv.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber } from '../../lib/format.ts'
import { a } from './messages.fr.ts'
import { FailureBanner, LINK_BUTTON, TABLE, TD, TH } from './ui.tsx'

const t = a.importCsv

type Checked = { name: string; rows: ImportRow[]; report: ImportReport }

type Props = {
  open: boolean
  onClose: () => void
  /** Import réussi : message du toast. */
  onImported: (message: string) => void
}

const PREVIEW_ROWS = 5

export function ImportDialog({ open, onClose, onImported }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [checked, setChecked] = useState<Checked | null>(null)
  const [reading, setReading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)

  const reset = () => {
    setChecked(null)
    setNotice(null)
    setFailure(null)
    if (input.current) input.current.value = ''
  }

  const close = () => {
    reset()
    onClose()
  }

  const check = async (file: File) => {
    reset()
    if (file.size > IMPORT_MAX_BYTES) return setNotice(t.tooBig)
    if (!/\.csv$/i.test(file.name) && !/csv|text\/plain/.test(file.type)) return setNotice(t.notCsv)
    setReading(true)
    try {
      const { rows, malformed } = parseCatalogCsv(await file.text())
      // Guillemet mal fermé : les lignes devinées par papaparse ne sont pas fiables, on ne les
      // envoie pas à la base.
      if (malformed) return setNotice(t.malformed[malformed.issue](malformed.line))
      const result = await importCatalog(rows, true)
      if (!result.ok) return setFailure(result.failure)
      setChecked({ name: file.name, rows, report: result.value })
    } catch {
      // Fichier illisible (supprimé ou déplacé après le choix, accès refusé…).
      setNotice(t.unreadable)
    } finally {
      setReading(false)
    }
  }

  const submit = async () => {
    if (!checked?.report.ok || importing) return
    setImporting(true)
    setFailure(null)
    const result = await importCatalog(checked.rows, false)
    setImporting(false)
    if (!result.ok) return setFailure(result.failure)
    if (!result.value.ok) {
      // Le catalogue a bougé entre l'aperçu et l'import : la base a tout refusé.
      setChecked({ ...checked, report: result.value })
      return setNotice(t.changed)
    }
    const { tracks } = result.value
    reset()
    onImported(t.done(formatNumber(tracks.created), tracks.created, formatNumber(tracks.updated)))
  }

  const report = checked?.report
  const errors = report && !report.ok ? report.errors : []
  const badLines = errorLines(errors)
  const fileErrors = errors.some((e) => e.line === null || e.line === 1)
  const validRows = checked?.rows.filter((r) => !badLines.has(r._line ?? 0)) ?? []
  const rowAt = new Map(checked?.rows.map((r) => [r._line ?? 0, r]))
  const canImport = Boolean(report?.ok) && !importing

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t.title}
      closeLabel={t.close}
      wide
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-6 gap-y-4">
          {report && (
            <p
              role="status"
              className={cx(
                'flex-1 basis-80 text-[0.875rem] font-semibold',
                report.ok ? 'text-success' : 'text-warning',
              )}
            >
              {report.ok ? (
                t.ready
              ) : (
                <>
                  <span aria-hidden="true">! </span>
                  {fileErrors ? t.blockedFile : t.blocked(badLines.size)}
                </>
              )}
            </p>
          )}
          <div className="flex gap-3">
            <Button variant="secondary" size="compact" className="min-w-[6.25rem]" onClick={close}>
              {t.cancel}
            </Button>
            <Button
              size="compact"
              className="min-w-[6.5rem]"
              disabled={!canImport}
              loading={importing}
              loadingLabel={t.submitting}
              onClick={() => void submit()}
            >
              {t.submit}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        {checked ? (
          <p className="font-semibold tabular-nums">
            {t.file(checked.name, formatNumber(checked.rows.length))}
          </p>
        ) : (
          <p className="max-w-[26rem] text-[0.875rem] text-muted">{t.hint}</p>
        )}
        <button
          type="button"
          className={LINK_BUTTON}
          onClick={() => download('modele-import-catalogue.csv', IMPORT_MODEL)}
        >
          {t.model}
        </button>
      </div>

      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void check(file)
        }}
      />
      <Button
        variant="secondary"
        size="compact"
        className="mt-5"
        loading={reading}
        loadingLabel={t.reading}
        onClick={() => input.current?.click()}
      >
        {checked ? t.chooseAnother : t.choose}
      </Button>

      {notice && (
        <p role="alert" className="mt-4 text-[0.875rem] font-semibold text-warning">
          {notice}
        </p>
      )}
      {failure && <FailureBanner failure={failure} className="mt-4" />}

      {checked && report && (
        <>
          <dl className="mt-7 grid grid-cols-2 gap-6 md:grid-cols-4">
            <Stat value={validRows.length} label={t.valid} className="text-success" />
            <Stat value={badLines.size} label={t.invalid} className="text-warning" />
            <Stat value={report.ok ? report.tracks.created : null} label={t.created} />
            <Stat value={report.ok ? report.tracks.updated : null} label={t.updated} />
          </dl>
          {report.ok && (
            <p className="mt-3 text-[0.8125rem] text-muted">
              {t.projects(
                formatNumber(report.projects.created),
                formatNumber(report.projects.updated),
              )}{' '}
              {t.unchanged(formatNumber(report.tracks.unchanged))}.
            </p>
          )}

          {errors.length > 0 && (
            <section aria-labelledby="erreurs-import" className="mt-7">
              <h3
                id="erreurs-import"
                className="text-[0.8125rem] font-semibold tracking-[0.06em] text-muted uppercase"
              >
                {t.errorsTitle}
              </h3>
              <div className="mt-2 max-h-64 overflow-y-auto">
                <table className={TABLE} aria-label={t.errorsLabel}>
                  <thead>
                    <tr>
                      {t.errorColumns.map((c) => (
                        <th key={c} scope="col" className={TH}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {errors.map((e, i) => (
                      <tr key={i}>
                        <td className={cx(TD, 'w-16 tabular-nums')}>{e.line ?? t.wholeFile}</td>
                        <td className={cx(TD, 'w-32')}>{e.field ?? '—'}</td>
                        <td className={cx(TD, 'h-auto py-3')}>
                          {describeIssue(e, rowAt.get(e.line ?? 0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {validRows.length > 0 && (
            <section aria-labelledby="apercu-import" className="mt-7">
              <h3 id="apercu-import" className="text-[0.875rem] text-muted">
                {t.preview}
              </h3>
              <table className={cx(TABLE, 'mt-2')} aria-label={t.previewLabel}>
                <thead>
                  <tr>
                    {t.previewColumns.map((c) => (
                      <th key={c} scope="col" className={TH}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {validRows.slice(0, PREVIEW_ROWS).map((r) => (
                    <tr key={r._line}>
                      <td className={cx(TD, 'break-words')}>{r.titre?.trim()}</td>
                      <td className={cx(TD, 'break-words')}>{r.projet?.trim() || t.noProject}</td>
                      <td className={TD}>{r.type_titre?.trim() || a.none}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </Dialog>
  )
}

function Stat({
  value,
  label,
  className,
}: {
  value: number | null
  label: string
  className?: string
}) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="mt-1 text-[0.875rem] text-muted">{label}</dt>
      <dd
        className={cx(
          'font-display text-[2.5rem] leading-none font-black tabular-nums',
          value === null ? 'text-muted' : className,
        )}
      >
        {value === null ? '—' : formatNumber(value)}
      </dd>
    </div>
  )
}
