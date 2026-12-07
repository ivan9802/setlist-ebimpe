// Confirmation et partage (/merci/:code ; maquette 06 ; DA §7.5 ; UC-07 ; RG-PAR-01 à 04).
// Juste après un dépôt, la feuille vient de l'état de navigation (aucune attente). Sans cet état
// (autre appareil, lien copié), la page se charge par le code, comme la page publique.
// La carte PNG est rendue hors écran à sa taille réelle, puis préparée en arrière-plan.
import { useCallback, useEffect, useMemo } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { SetlistSheet } from '../../components/playlist/SetlistSheet.tsx'
import { TicketStub } from '../../components/share/TicketStub.tsx'
import { UnavailableSetlist } from '../../components/share/UnavailableSetlist.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { useCatalog } from '../../features/catalog/useCatalog.ts'
import { draftStore } from '../../features/draft/store.ts'
import { copyText } from '../../features/share/links.ts'
import { forgetSetlist } from '../../features/share/mySetlists.ts'
import { SetlistShare, type ShareableSetlist } from '../../features/share/SetlistShare.tsx'
import { isPublicCode, usePublicPlaylist } from '../../features/share/usePublicPlaylist.ts'
import type { ApiError } from '../../lib/api.ts'
import { cx } from '../../lib/cx.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'
import { readSubmitted, type SubmittedSetlist } from './state.ts'

/** Même conteneur dans tous les états (CA-NF-01, CLS), au moins un écran de haut. */
const PAGE = 'gutter-x min-h-[calc(100dvh-4rem)] pt-1 pb-10 lg:mx-auto lg:max-w-3xl lg:pt-6'

/** Titres visibles sur la feuille de la confirmation avant « + n autres titres » (maquette 06). */
const PREVIEW_TRACKS = 5

type Setlist = ShareableSetlist

export function ConfirmationPage() {
  const { code } = useParams()
  const { state } = useLocation()
  if (!isPublicCode(code)) return <UnavailableSetlist />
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
    const chosen = submitted.guestIds.flatMap((id) => {
      const guest = guests.get(id)
      return guest ? [guest] : []
    })
    return {
      nickname: submitted.nickname,
      tracks: submitted.trackIds.flatMap((id) => {
        const track = tracks.get(id)
        return track ? [{ title: track.title, featuredArtists: track.featuredArtists }] : []
      }),
      guests: chosen.map((guest) => guest.name),
      duos: chosen.map((guest) => {
        const trackId = submitted.duos?.find((d) => d.guestId === guest.id)?.trackId
        return trackId === undefined ? null : (tracks.get(trackId)?.title ?? null)
      }),
      challengeTitle: submitted.challengeTitle ?? null,
    }
  }, [catalog, submitted])
  if (setlist) return <Confirmation code={code} setlist={setlist} />
  return error ? <LoadError error={error} reload={reload} /> : <Loading />
}

/** Arrivée par l'adresse seule : la set-list publique fait foi. */
function FromCode({ code }: { code: string }) {
  const { data, error, reload } = usePublicPlaylist(code)
  // Retirée par la modération ou par son auteur : l'accueil ne la propose plus.
  useEffect(() => {
    if (data === null) forgetSetlist(code)
  }, [data, code])
  if (data === null) return <UnavailableSetlist />
  if (data === undefined) return error ? <LoadError error={error} reload={reload} /> : <Loading />
  const setlist: Setlist = {
    nickname: data.nickname,
    tracks: data.tracks.map((track) => ({
      title: track.title,
      featuredArtists: track.featuredArtists ?? null,
    })),
    guests: data.guests.map((guest) => guest.name),
    duos: data.guests.map((guest) => guest.duoTrackTitle ?? null),
    challengeTitle: data.challenge?.title ?? null,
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
      <div className={cx(PAGE, 'relative')}>
        <Heading />

        <div className="mx-auto mt-9 w-full max-w-[17rem] sm:max-w-sm">
          <SetlistSheet
            compact
            heading={t.confirmation.sheetHeading(setlist.nickname)}
            tracks={setlist.tracks}
            guests={setlist.guests}
            duos={setlist.duos}
            previewCount={PREVIEW_TRACKS}
            className="confirm-sheet rotate-1"
            tapeClassName="confirm-tape"
          />
          <TicketStub code={code} onCopy={() => void copyCode()} className="confirm-stub mt-4" />
        </div>

        <SetlistShare code={code} setlist={setlist} className="mx-auto mt-[4.5rem] max-w-md" />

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
    </div>
  )
}

function Loading() {
  return (
    <div className={PAGE}>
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
    <div className={PAGE}>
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
