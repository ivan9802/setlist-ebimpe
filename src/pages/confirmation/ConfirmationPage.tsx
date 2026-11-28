// Confirmation et partage (/merci/:code ; maquette 06 ; DA §7.5 ; UC-07 ; RG-PAR-01 à 04).
// Juste après un dépôt, la feuille vient de l'état de navigation (aucune attente). Sans cet état
// (autre appareil, lien copié), la page se charge par le code, comme la page publique.
// La carte PNG est rendue hors écran à sa taille réelle, puis préparée en arrière-plan.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { SetlistSheet } from '../../components/playlist/SetlistSheet.tsx'
import { ShareBar } from '../../components/share/ShareBar.tsx'
import { TicketStub } from '../../components/share/TicketStub.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { useCatalog } from '../../features/catalog/useCatalog.ts'
import { draftStore } from '../../features/draft/store.ts'
import { copyText, shortLink } from '../../features/share/links.ts'
import { ShareCard, type CardTrack } from '../../features/share/ShareCard.tsx'
import { isPublicCode, usePublicPlaylist } from '../../features/share/usePublicPlaylist.ts'
import { useShare } from '../../features/share/useShare.ts'
import type { ApiError } from '../../lib/api.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'
import { readSubmitted, type SubmittedSetlist } from './state.ts'

/** Titres visibles sur la feuille de la confirmation avant « + n autres titres » (maquette 06). */
const PREVIEW_TRACKS = 5
/** L'image est préparée après l'animation d'arrivée (860 ms), pour ne pas la saccader. */
const PREPARE_DELAY_MS = 1200

type Setlist = { nickname: string; tracks: CardTrack[]; guests: string[] }

export function ConfirmationPage() {
  const { code } = useParams()
  const { state } = useLocation()
  if (!isPublicCode(code)) return <Unavailable />
  const submitted = readSubmitted(state)
  return submitted ? <FromSubmission code={code} submitted={submitted} /> : <FromCode code={code} />
}

/** Juste après le dépôt : les titres viennent du catalogue déjà chargé pendant la composition. */
function FromSubmission({ code, submitted }: { code: string; submitted: SubmittedSetlist }) {
  const { catalog, error, reload } = useCatalog()
  const setlist = useMemo<Setlist | null>(() => {
    if (!catalog) return null
    const tracks = new Map(catalog.tracks.map((tr) => [tr.id, tr]))
    const guests = new Map(catalog.guests.map((g) => [g.id, g]))
    return {
      nickname: submitted.nickname,
      tracks: submitted.trackIds.flatMap((id) => {
        const track = tracks.get(id)
        return track ? [{ title: track.title, featuredArtists: track.featuredArtists }] : []
      }),
      guests: submitted.guestIds.flatMap((id) => guests.get(id)?.name ?? []),
    }
  }, [catalog, submitted])
  if (setlist) return <Confirmation code={code} setlist={setlist} />
  return error ? <LoadError error={error} reload={reload} /> : <Loading />
}

/** Arrivée par l'adresse seule : la set-list publique fait foi. */
function FromCode({ code }: { code: string }) {
  const { data, error, reload } = usePublicPlaylist(code)
  if (data === null) return <Unavailable />
  if (data === undefined) return error ? <LoadError error={error} reload={reload} /> : <Loading />
  const setlist: Setlist = {
    nickname: data.nickname,
    tracks: data.tracks.map((track) => ({
      title: track.title,
      featuredArtists: track.featuredArtists ?? null,
    })),
    guests: data.guests.map((guest) => guest.name),
  }
  return <Confirmation code={code} setlist={setlist} />
}

function Heading() {
  return (
    <>
      <p className="text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
        {t.confirmation.eyebrow}
      </p>
      <h1 className="mt-2.5 font-display text-[2.625rem] leading-[0.89] font-black uppercase lg:text-section-l">
        {t.confirmation.title}
      </h1>
    </>
  )
}

function Confirmation({ code, setlist }: { code: string; setlist: Setlist }) {
  const navigate = useNavigate()
  const toast = useToast()
  const cardRef = useRef<HTMLDivElement>(null)
  const share = useShare({ code, nickname: setlist.nickname, cardRef, notify: toast.show })
  const { prepare } = share

  useEffect(() => {
    const timer = setTimeout(prepare, PREPARE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [prepare])

  const copyCode = useCallback(async () => {
    toast.show((await copyText(code)) ? t.confirmation.codeCopied : t.share.copyFailed)
  }, [code, toast])

  // « Recommencer une set-list » : brouillon vide et nouvelle clé d'idempotence (§5.8).
  const restart = () => {
    draftStore.reset()
    navigate('/composer/morceaux')
  }

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="spotlight-center pointer-events-none absolute inset-x-0 -top-16 h-[36rem]"
      />
      <div className="gutter-x relative pt-1 pb-10 lg:mx-auto lg:max-w-3xl lg:pt-6">
        <Heading />

        <div className="mx-auto mt-9 w-full max-w-[17rem] sm:max-w-sm">
          <SetlistSheet
            compact
            heading={t.confirmation.sheetHeading(setlist.nickname)}
            tracks={setlist.tracks}
            guests={setlist.guests}
            previewCount={PREVIEW_TRACKS}
            className="confirm-sheet rotate-1"
            tapeClassName="confirm-tape"
          />
          <TicketStub code={code} onCopy={() => void copyCode()} className="confirm-stub mt-4" />
        </div>

        <ShareBar
          className="mx-auto mt-[4.5rem] max-w-md"
          whatsappHref={share.whatsappHref}
          onWhatsApp={share.onWhatsApp}
          onShare={share.canNativeShare ? () => void share.share() : undefined}
          onImage={() => void share.download()}
          imageBusy={share.downloading}
          onLink={() => void share.copyLink()}
        />

        <p className="mt-7 flex flex-wrap items-center justify-center gap-x-3 text-[0.875rem] font-semibold">
          <Link to="/resultats" className="min-h-11 content-center text-paper/90 hover:underline">
            {t.confirmation.results}
          </Link>
          <span aria-hidden="true" className="text-muted">
            ·
          </span>
          <button
            type="button"
            onClick={restart}
            className="min-h-11 text-paper/90 hover:underline"
          >
            {t.confirmation.restart}
          </button>
        </p>
        <IndependenceNote short className="mt-4 text-center" />
      </div>

      {/* Carte réelle (1 080 × 1 350), hors écran, source de l'image PNG. */}
      <div aria-hidden="true" inert className="pointer-events-none fixed top-0 -left-[20000px]">
        <ShareCard
          ref={cardRef}
          nickname={setlist.nickname}
          tracks={setlist.tracks}
          guests={setlist.guests}
          link={shortLink(code)}
        />
      </div>
    </div>
  )
}

function Loading() {
  return (
    <div className="gutter-x pt-6 pb-10">
      <Heading />
      <div role="status" className="mx-auto mt-9 max-w-[17rem]">
        <span className="sr-only">{t.loading}</span>
        <Skeleton className="h-64 rounded-paper" />
      </div>
    </div>
  )
}

function LoadError({ error, reload }: { error: ApiError; reload: () => void }) {
  return (
    <div className="gutter-x pt-6 pb-10">
      <Heading />
      <Banner
        blocking
        className="mt-8"
        title={t.confirmation.loadError}
        action={
          <Button variant="secondary" onClick={reload} className="self-start">
            {t.retry}
          </Button>
        }
      >
        {messageFor(error.code, 'load')}
      </Banner>
    </div>
  )
}

/** Code inconnu, mal formé ou set-list exclue (RG-PUB-02, maquette 07b). */
function Unavailable() {
  return (
    <div className="gutter-x flex flex-col items-start gap-6 pt-10 pb-10">
      <h1 className="font-display text-section leading-[0.87] font-black uppercase">
        {t.confirmation.unavailable}
      </h1>
      <ButtonLink to="/composer/morceaux">{t.confirmation.compose}</ButtonLink>
      <ButtonLink to="/resultats" variant="link">
        {t.confirmation.results}
      </ButtonLink>
    </div>
  )
}
