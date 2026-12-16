// Confirmation et partage (/merci/:code ; maquette 06 ; DA §7.5 ; UC-07 ; RG-PAR-01 à 04).
// Juste après un dépôt, la feuille vient de l'état de navigation (aucune attente). Sans cet état
// (autre appareil, lien copié), la page se charge par le code, comme la page publique.
// La carte PNG est rendue hors écran à sa taille réelle, préparée en arrière-plan, puis montrée en
// tête (DEF-32) ; dessous, les résultats des Ultras et « Composer une nouvelle set-list ».
import { useCallback, useEffect, useMemo } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { SetlistSheet } from '../../components/playlist/SetlistSheet.tsx'
import { TicketStub } from '../../components/share/TicketStub.tsx'
import { UnavailableSetlist } from '../../components/share/UnavailableSetlist.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { useCatalog } from '../../features/catalog/useCatalog.ts'
import { draftStore } from '../../features/draft/store.ts'
import { ResultsSnapshot } from '../../features/results/ResultsSnapshot.tsx'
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
    return {
      nickname: submitted.nickname,
      tracks: submitted.trackIds.flatMap((id) => {
        const track = tracks.get(id)
        return track ? [{ title: track.title, featuredArtists: track.featuredArtists }] : []
      }),
      guests: submitted.guestIds.flatMap((id) => guests.get(id)?.name ?? []),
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

  // Nouvelle set-list : brouillon vide et nouvelle clé d'idempotence (§5.8), donc un dépôt à part.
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

        {/* DEF-32 : la carte telle qu'elle sera partagée, puis les actions de partage. */}
        <SetlistShare code={code} setlist={setlist} preview className="mx-auto mt-4 max-w-md" />

        {/* La feuille en texte (lecteur d'écran, longue liste) et le code, repliés. */}
        <details className="mx-auto mt-6 max-w-md rounded-paper border border-paper/20 px-4">
          <summary className="min-h-12 cursor-pointer content-center text-[0.9375rem] font-semibold">
            {t.confirmation.sheetToggle}
          </summary>
          <div className="mx-auto w-full max-w-[17rem] pt-2 pb-5 sm:max-w-sm">
            <SetlistSheet
              compact
              heading={t.confirmation.sheetHeading(setlist.nickname)}
              tracks={setlist.tracks}
              guests={setlist.guests}
              previewCount={PREVIEW_TRACKS}
            />
            <TicketStub code={code} onCopy={() => void copyCode()} className="mt-4" />
          </div>
        </details>

        <ResultsSnapshot className="mx-auto mt-10 max-w-md" />

        {/* Autre participation, facultative : proposée seulement si cette set-list est sans guest. */}
        {setlist.guests.length === 0 && <CastingInvite />}

        <div className="mx-auto mt-10 max-w-md">
          <Button onClick={restart} fullWidth>
            {/* Mots entiers : « SET-LIST » ne se coupe pas au trait d'union sur un écran étroit. */}
            {t.confirmation.restart.split(' ').flatMap((word, i) => [
              i > 0 ? ' ' : null,
              <span key={i} className="whitespace-nowrap">
                {word}
              </span>,
            ])}
          </Button>
          <p className="mt-2 text-center text-[0.8125rem] text-muted">
            {t.confirmation.restartNote}
          </p>
        </div>
        <IndependenceNote short className="mt-8 text-center" />
      </div>
    </div>
  )
}

function CastingInvite() {
  const { catalog } = useCatalog()
  if (!catalog || catalog.guests.length === 0) return null
  return (
    <section
      aria-labelledby="invitation-casting"
      className="mx-auto mt-10 max-w-md rounded-paper border border-paper/20 p-4"
    >
      <h2 id="invitation-casting" className="font-display text-[1.5rem] font-black uppercase">
        {t.confirmation.castingTitle}
      </h2>
      <p className="mt-1 text-[0.9375rem] text-muted">{t.confirmation.castingText}</p>
      <ButtonLink to="/casting" variant="secondary" fullWidth className="mt-4">
        {t.confirmation.castingCta}
      </ButtonLink>
    </section>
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
