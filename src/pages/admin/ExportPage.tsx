// Export CSV (maquette A9, RG-EXP-01 à 03, CA-19) : set-lists et classements, générés dans le
// navigateur à partir des procédures et tables admin, cellules neutralisées pour les tableurs.
import { useId, useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import type { AdminFailure } from '../../features/admin/data.ts'
import { download, exportPlaylists, exportRankings } from '../../features/admin/exportCsv.ts'
import { formatNumber } from '../../lib/format.ts'
import { a } from './messages.fr.ts'
import { FailureBanner, PageHeader } from './ui.tsx'

const x = a.exportPage

/** Date du jour pour le nom du fichier, à l'heure d'Abidjan (= UTC). */
const today = () => new Date().toISOString().slice(0, 10)

function Card({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col rounded-paper bg-stage p-6 md:min-h-[26.25rem]"
    >
      <h2 id={id} className="font-display text-[2.25rem] leading-none font-black uppercase">
        {title}
      </h2>
      <p className="mt-4 text-[0.9375rem] text-muted">{text}</p>
      <div className="mt-8 flex flex-1 flex-col justify-end gap-8">{children}</div>
    </section>
  )
}

export function ExportPage() {
  const toast = useToast()
  const [includeExcluded, setIncludeExcluded] = useState(false)
  const [busy, setBusy] = useState<'setlists' | 'rankings' | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)

  const setlists = async () => {
    if (busy) return
    setBusy('setlists')
    setFailure(null)
    const result = await exportPlaylists(includeExcluded)
    setBusy(null)
    if (!result.ok) return setFailure(result.failure)
    download(`hute-setlists-${today()}.csv`, result.value.csv)
    toast.show(x.done(formatNumber(result.value.count), result.value.count))
  }

  const rankings = async () => {
    if (busy) return
    setBusy('rankings')
    setFailure(null)
    const result = await exportRankings()
    setBusy(null)
    if (!result.ok) return setFailure(result.failure)
    download(`hute-classements-${today()}.csv`, result.value.csv)
    toast.show(x.rankingsDone)
  }

  return (
    <>
      <PageHeader title={x.title} />
      {failure && <FailureBanner failure={failure} className="mt-6" />}
      <div className="mt-6 grid gap-8 md:grid-cols-2">
        <Card title={x.setlists} text={x.setlistsText}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={includeExcluded}
              onChange={(e) => setIncludeExcluded(e.target.checked)}
              className="size-5 accent-signal"
            />
            {x.includeExcluded}
          </label>
          <Button
            size="compact"
            className="self-start md:min-w-60"
            loading={busy === 'setlists'}
            loadingLabel={x.preparing}
            onClick={() => void setlists()}
          >
            {x.download}
            <span className="sr-only"> : {x.setlists}</span>
          </Button>
        </Card>
        <Card title={x.rankings} text={x.rankingsText}>
          <Button
            size="compact"
            className="self-start md:min-w-60"
            loading={busy === 'rankings'}
            loadingLabel={x.preparing}
            onClick={() => void rankings()}
          >
            {x.download}
            <span className="sr-only"> : {x.rankings}</span>
          </Button>
        </Card>
      </div>
      <p className="mt-8 max-w-[68.5rem] text-[0.8125rem] text-muted">{x.note}</p>
    </>
  )
}
