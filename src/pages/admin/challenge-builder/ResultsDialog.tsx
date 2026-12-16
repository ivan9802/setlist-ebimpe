// Résultats d'un vote pour l'admin (ADR-019, maquettes moteur §7) : totaux, classement sans
// seuil, participations par heure, export CSV. Relu à l'ouverture et sur « Actualiser ».
import { useEffect, useRef, useState } from 'react'
import { RankList } from '../../../components/results/RankList.tsx'
import { Button } from '../../../components/ui/Button.tsx'
import { Dialog } from '../../../components/ui/Dialog.tsx'
import {
  getChallengeResults,
  getChallengeTimeline,
  resultsCsvRows,
  type AdminChallenge,
  type AdminChallengeResults,
  type AdminChallengeTimeline,
  type ChallengeError,
} from '../../../features/admin/challenges.ts'
import { download, toCsv } from '../../../features/admin/exportCsv.ts'
import { cx } from '../../../lib/cx.ts'
import { formatNumber } from '../../../lib/format.ts'
import { a } from '../messages.fr.ts'
import { TABLE, TD, TH, dateTime } from '../ui.tsx'
import { ChallengeFailure } from './ChallengeBuilder.tsx'

const r = a.challenges.results

type Loaded = {
  key: string
  results: AdminChallengeResults | null
  timeline: AdminChallengeTimeline | null
  failure: ChallengeError | null
}

const percent = (value: number | null) =>
  value === null ? r.noPercent : `${value.toLocaleString('fr-FR')} %`

export function ResultsDialog({
  challenge,
  onClose,
}: {
  challenge: AdminChallenge | null
  onClose: () => void
}) {
  const close = useRef<HTMLButtonElement>(null)
  const [version, setVersion] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  // Le contenu reste affiché pendant la fermeture du dialogue.
  const [last, setLast] = useState(challenge)
  if (challenge && last !== challenge) setLast(challenge)
  const current = challenge ?? last

  const key = `${challenge?.id ?? ''}:${version}`
  const fresh = loaded?.key === key ? loaded : null
  const results = fresh?.results ?? null

  useEffect(() => {
    if (!challenge) return
    let active = true
    const at = `${challenge.id}:${version}`
    void Promise.all([getChallengeResults(challenge.id), getChallengeTimeline(challenge.id)]).then(
      ([res, line]) => {
        if (!active) return
        setLoaded({
          key: at,
          results: res.ok ? res.value : null,
          timeline: line.ok ? line.value : null,
          failure: !res.ok ? res.error : !line.ok ? line.error : null,
        })
      },
    )
    return () => {
      active = false
    }
  }, [challenge, version])

  const ranked = results
    ? [...results.options].sort((x, y) => y.responses - x.responses || x.position - y.position)
    : []

  return (
    <Dialog
      open={challenge !== null}
      side
      onClose={onClose}
      title={r.title(current?.title ?? '')}
      closeLabel={a.close}
      initialFocus={close}
      footer={
        <>
          <Button
            size="compact"
            disabled={!results}
            onClick={() =>
              current &&
              results &&
              download(`resultats-defi-${current.id}.csv`, toCsv(resultsCsvRows(results)))
            }
          >
            {r.export}
          </Button>
          <Button variant="secondary" size="compact" onClick={() => setVersion((v) => v + 1)}>
            {r.refresh}
          </Button>
          <Button ref={close} variant="secondary" size="compact" onClick={onClose}>
            {a.close}
          </Button>
        </>
      }
    >
      {fresh?.failure && <ChallengeFailure error={fresh.failure} />}
      {!fresh && (
        <p role="status" className="text-muted">
          {r.loading}
        </p>
      )}
      {results && (
        <>
          <dl className="grid grid-cols-3 gap-3">
            {(
              [
                [r.valid, results.totals.participations],
                [r.excluded, results.totals.excluded],
                [r.selections, results.totals.selections],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-control bg-stage p-3">
                <dt className="text-caption text-muted">{label}</dt>
                <dd className="font-display text-[1.5rem] font-black tabular-nums">
                  {formatNumber(value)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-caption text-muted">
            {r.computedAt(dateTime(results.computedAt))}
          </p>
          {results.totals.participations === 0 ? (
            <p className="mt-4 text-muted">{r.empty}</p>
          ) : (
            <>
              <RankList
                label={r.rankLabel}
                className="mt-4"
                items={ranked.map((o) => ({
                  id: o.optionId,
                  label: o.label,
                  value: r.line(formatNumber(o.responses), percent(o.percent)),
                  valueSr: r.lineSr(formatNumber(o.responses), o.responses, percent(o.percent)),
                  amount: o.responses,
                }))}
              />
              {(current?.maxSelections ?? 1) > 1 && (
                <p className="mt-2 text-caption text-muted">{r.multipleNote}</p>
              )}
            </>
          )}
        </>
      )}
      {fresh?.timeline && fresh.timeline.length > 0 && (
        <table className={cx(TABLE, 'mt-6')}>
          <caption className="mb-2 text-left font-semibold">{r.timeline}</caption>
          <thead>
            <tr>
              {r.timelineColumns.map((c) => (
                <th key={c} scope="col" className={TH}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fresh.timeline.map((row) => (
              <tr key={row.hour}>
                <td className={cx(TD, 'text-[0.875rem]')}>{dateTime(row.hour)}</td>
                <td className={cx(TD, 'tabular-nums')}>{formatNumber(row.participations)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Dialog>
  )
}
