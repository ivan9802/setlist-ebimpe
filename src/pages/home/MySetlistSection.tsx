// « Ta set-list » : le fan qui a déjà déposé depuis cet appareil retrouve sa feuille et ses actions
// de partage (image, story, lien), même s'il a quitté la confirmation sans rien copier. Visible
// aussi campagne close : la set-list reste partageable.
import { useMemo } from 'react'
import { ButtonLink } from '../../components/ui/Button.tsx'
import { readMySetlists } from '../../features/share/mySetlists.ts'
import { formatDate } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'

export function MySetlistSection() {
  const latest = useMemo(() => readMySetlists()[0], [])
  if (!latest) return null
  return (
    <section aria-labelledby="ma-set-list" className="gutter-x pt-10">
      <div className="max-w-md rounded-paper border border-paper/15 p-5">
        <p className="text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
          {t.home.mySetlist.eyebrow}
        </p>
        <h2 id="ma-set-list" className="mt-2.5 text-[1.125rem] leading-snug font-semibold">
          {t.home.mySetlist.title(formatDate(new Date(latest.at).toISOString()))}
        </h2>
        <p className="mt-1 text-caption text-muted">{t.home.mySetlist.text}</p>
        <ButtonLink to={`/merci/${latest.code}`} variant="secondary" fullWidth className="mt-4">
          {t.home.mySetlist.action}
        </ButtonLink>
      </div>
    </section>
  )
}
