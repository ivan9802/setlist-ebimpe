// Set-list partagée, /t/:code (maquettes 07 et 07b ; DA §7.6 ; UC-10 ; RG-PUB-01 à 04).
// Objectif : convertir le visiteur. Seuls le pseudo, les titres ordonnés, les guests et la date
// sont affichés (RG-PUB-01). Les guests sont présentés comme des souhaits (RG-GST-05).
// L'aperçu WhatsApp et le « noindex » sont posés par le Worker sur le HTML de /t/:code.
import { useParams } from 'react-router'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { SetlistSheet } from '../../components/playlist/SetlistSheet.tsx'
import { UnavailableSetlist } from '../../components/share/UnavailableSetlist.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { useCampaign } from '../../features/catalog/useCatalog.ts'
import { publicUrl } from '../../features/share/links.ts'
import { isPublicCode, usePublicPlaylist } from '../../features/share/usePublicPlaylist.ts'
import { useLinkShare } from '../../features/share/useLinkShare.ts'
import { formatDate } from '../../lib/format.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'

/** Libellés de la barre en 14 px, sur une ligne, comme la maquette 07 (212 px et 107 px). */
const BAR_BUTTON = 'px-2 text-[0.875rem] whitespace-nowrap'

export function PublicPlaylistPage() {
  const { code } = useParams()
  return isPublicCode(code) ? <PublicPlaylist code={code} /> : <UnavailableSetlist />
}

function Eyebrow() {
  return (
    <p className="text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
      {t.publicPlaylist.eyebrow}
    </p>
  )
}

function PublicPlaylist({ code }: { code: string }) {
  const toast = useToast()
  const { data, error, reload } = usePublicPlaylist(code)
  const { campaign } = useCampaign()
  const nickname = data?.nickname ?? ''
  const share = useLinkShare({
    url: publicUrl(code),
    title: t.publicPlaylist.title(nickname),
    text: t.publicPlaylist.shareText(nickname, publicUrl(code)),
    notify: toast.show,
  })

  if (data === null) return <UnavailableSetlist />
  if (data === undefined) {
    return (
      <div className="gutter-x pt-1 pb-10">
        <Eyebrow />
        {error ? (
          <Banner
            blocking
            className="mt-6"
            title={t.publicPlaylist.loadError}
            action={
              <Button variant="secondary" onClick={reload} className="self-start">
                {t.retry}
              </Button>
            }
          >
            {messageFor(error.code, 'load')}
          </Banner>
        ) : (
          <div role="status" className="mx-auto mt-16 max-w-[19rem]">
            <span className="sr-only">{t.loading}</span>
            <Skeleton className="h-72 rounded-paper" />
          </div>
        )}
      </div>
    )
  }

  const tracks = data.tracks.map((track) => ({
    title: track.title,
    featuredArtists: track.featuredArtists ?? null,
  }))
  const guests = data.guests.map((guest) => guest.name)
  const closed = campaign?.isOpen === false

  return (
    <>
      <div className="gutter-x pt-1 pb-10 lg:mx-auto lg:max-w-3xl lg:pt-6">
        <Eyebrow />
        <h1 className="mt-2.5 font-display text-[2.625rem] leading-[0.89] font-black uppercase lg:text-section-l">
          {t.publicPlaylist.title(data.nickname)}
        </h1>
        <p className="mt-3 text-caption text-muted">
          {t.publicPlaylist.date(formatDate(data.createdAt))}
        </p>

        <SetlistSheet
          compact
          label={t.publicPlaylist.title(data.nickname)}
          tracks={tracks}
          guests={guests}
          className="mx-auto mt-7 w-full max-w-[19rem] rotate-1 sm:max-w-sm"
        />

        {guests.length > 0 && (
          <p className="mt-8 text-caption text-muted">
            {t.publicPlaylist.guestsNote(data.nickname)}
          </p>
        )}
        <IndependenceNote short className="mt-4" />
      </div>

      {/* Barre d'action collante (maquette 07) : elle s'arrête au-dessus du pied de page. */}
      <div className="gutter-x sticky bottom-0 z-20 grid grid-cols-[2fr_1fr] gap-2.5 bg-stage pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:mx-auto lg:max-w-3xl lg:bg-transparent">
        {closed ? (
          <ButtonLink to="/resultats" className={BAR_BUTTON}>
            {t.confirmation.results}
          </ButtonLink>
        ) : (
          <ButtonLink to="/composer/morceaux" className={BAR_BUTTON}>
            {t.publicPlaylist.compose}
          </ButtonLink>
        )}
        <Button variant="secondary" onClick={() => void share()} className={BAR_BUTTON}>
          {t.publicPlaylist.share}
        </Button>
      </div>
    </>
  )
}
