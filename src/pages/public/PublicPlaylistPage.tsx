// Set-list partagée, /t/:code (maquettes 07 et 07b ; DA §7.6 ; UC-10 ; RG-PUB-01 à 04).
// Objectif : convertir le visiteur. Seuls le pseudo, les titres ordonnés, les guests et la date
// sont affichés (RG-PUB-01). Les guests sont présentés comme des souhaits (RG-GST-05).
// L'aperçu WhatsApp et le « noindex » sont posés par le Worker sur le HTML de /t/:code.
// Ouverte depuis l'appareil qui l'a déposée, la page rend à l'auteur toutes ses actions de
// partage (image, story), qu'il a pu perdre en quittant la confirmation.
import { useEffect, useMemo } from 'react'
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
import { forgetSetlist, isMySetlist } from '../../features/share/mySetlists.ts'
import { SetlistShare } from '../../features/share/SetlistShare.tsx'
import { isPublicCode, usePublicPlaylist } from '../../features/share/usePublicPlaylist.ts'
import { useLinkShare } from '../../features/share/useLinkShare.ts'
import { formatDate } from '../../lib/format.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'

/**
 * Libellés de la barre en 14 px (maquette 07). Ils tiennent sur une ligne à partir de 360 px ;
 * plus étroit, ils passent à la ligne dans le bouton plutôt que d'en déborder.
 */
const BAR_BUTTON = 'text-center text-[0.875rem] leading-tight text-balance'
/**
 * Même conteneur pendant le chargement et après (CA-NF-01, CLS). Avec l'en-tête (4 rem) et la
 * barre collante (5,5 rem), il remplit l'écran : le pied de page reste juste sous le pli et ne
 * saute pas quand la set-list arrive, sans faire défiler une page courte pour rien.
 */
const PAGE = 'gutter-x min-h-[calc(100dvh-4rem-5.5rem)] pt-1 pb-10 lg:mx-auto lg:max-w-3xl lg:pt-6'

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
  const mine = useMemo(() => isMySetlist(code), [code])
  const nickname = data?.nickname ?? ''
  const share = useLinkShare({
    url: publicUrl(code),
    title: t.publicPlaylist.title(nickname),
    text: t.publicPlaylist.shareText(nickname, publicUrl(code)),
    notify: toast.show,
  })
  // Retirée par la modération ou par son auteur : l'accueil ne la propose plus.
  useEffect(() => {
    if (data === null) forgetSetlist(code)
  }, [data, code])

  if (data === null) return <UnavailableSetlist />
  if (data === undefined) {
    return (
      <div className={PAGE}>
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
  const duos = data.guests.map((guest) => guest.duoTrackTitle ?? null)
  const challengeTitle = data.challenge?.title ?? null
  const closed = campaign?.isOpen === false

  return (
    <>
      <div className={PAGE}>
        <Eyebrow />
        <h1 className="mt-2.5 font-display text-[2.625rem] leading-[0.89] font-black uppercase lg:text-section-l">
          {t.publicPlaylist.title(data.nickname)}
        </h1>
        <p className="mt-3 text-caption text-muted">
          {t.publicPlaylist.date(formatDate(data.createdAt))}
        </p>
        {challengeTitle && (
          <p className="mt-1 text-caption font-semibold text-paper">
            {t.card.challenge(challengeTitle)}
          </p>
        )}

        <SetlistSheet
          compact
          label={t.publicPlaylist.title(data.nickname)}
          tracks={tracks}
          guests={guests}
          duos={duos}
          className="mx-auto mt-7 w-full max-w-[19rem] rotate-1 sm:max-w-sm"
        />

        {mine && (
          <section aria-labelledby="partage-auteur" className="mx-auto mt-12 max-w-md">
            <h2 id="partage-auteur" className="text-center text-caption text-muted">
              {t.publicPlaylist.mine}
            </h2>
            <SetlistShare
              code={code}
              setlist={{ nickname: data.nickname, tracks, guests, duos, challengeTitle }}
              className="mt-4"
            />
          </section>
        )}

        {guests.length > 0 && (
          <p className="mt-8 text-caption text-muted">
            {t.publicPlaylist.guestsNote(data.nickname)}
          </p>
        )}
        <IndependenceNote short className="mt-4" />
      </div>

      {/* Barre d'action collante (maquette 07) : elle s'arrête au-dessus du pied de page. */}
      <div className="gutter-x sticky bottom-0 z-20 grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2.5 bg-stage pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:mx-auto lg:max-w-3xl lg:bg-transparent">
        {closed ? (
          <ButtonLink to="/resultats" size="compact" className={BAR_BUTTON}>
            {t.confirmation.results}
          </ButtonLink>
        ) : (
          <ButtonLink to="/composer/morceaux" size="compact" className={BAR_BUTTON}>
            {t.publicPlaylist.compose}
          </ButtonLink>
        )}
        <Button
          variant="secondary"
          size="compact"
          onClick={() => void share()}
          className={BAR_BUTTON}
        >
          {t.publicPlaylist.share}
        </Button>
      </div>
    </>
  )
}
