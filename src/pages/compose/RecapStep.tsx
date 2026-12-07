// Étape 3 · Récapitulatif (maquettes 05 et 05b ; DA §7.4 ; UC-06 ; RG-VAL-01 à 08, RG-PSE-*).
// Feuille figée avec « Modifier », pseudo (seule donnée demandée, RG-JUR-03), phrase de
// consentement, anti-robot invisible et champ piège, bouton « Déposer ma set-list ».
// Chaque refus garde le brouillon et dit quoi faire (6a à 6f) ; rien ne célèbre avant la réponse
// du serveur (RG-VAL-07). Le double appui est ignoré pendant l'envoi.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { isNicknameIssue, nicknameIssue, normalizeNickname } from '../../../shared/nickname.ts'
import { NICKNAME_MAX } from '../../../shared/constants.ts'
import { SetlistSheet, type SheetTrack } from '../../components/playlist/SetlistSheet.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink } from '../../components/ui/Button.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { activeIdsOf, useCatalog } from '../../features/catalog/useCatalog.ts'
import { useChallenges, useChallengeView } from '../../features/challenges/useChallenges.ts'
import { duoTrackOf } from '../../features/draft/rules.ts'
import { useDraft, useMarkDraftStarted } from '../../features/draft/useDraft.ts'
import { rememberSetlist } from '../../features/share/mySetlists.ts'
import type { DraftContent } from '../../features/submit/submit.ts'
import { createVerifier, loadTurnstile, type Verifier } from '../../features/submit/turnstile.ts'
import { useSubmit } from '../../features/submit/useSubmit.ts'
import type { ApiError } from '../../lib/api.ts'
import { env } from '../../lib/env.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'
import type { ConfirmationState } from '../confirmation/state.ts'

/** Refus du serveur qui concerne le pseudo : affiché sous le champ tant qu'il n'a pas changé. */
function nicknameRefusal(error: ApiError | null): string | null {
  if (!error) return null
  if (error.code === 'nickname_blocked') return messageFor('nickname_blocked')
  const key = error.fields?.nickname
  if (error.code === 'validation' && key) {
    return isNicknameIssue(key) ? t.nickname[key] : messageFor('validation')
  }
  return null
}

const linkClass = 'font-semibold text-paper underline underline-offset-4'
const consentLinkClass = 'text-paper underline underline-offset-4'

export function RecapStep() {
  useMarkDraftStarted()
  const navigate = useNavigate()
  const toast = useToast()
  const { catalog, limits, error: loadError, reload } = useCatalog()
  const { draft, store } = useDraft()
  // Défi en cours (ADR-011) : la set-list lui est rattachée. Un défi refusé par la base (clôturé
  // entre-temps) n'est plus proposé : le renvoi part pour le défi suivant, ou sans défi.
  const { data: challenges, reload: reloadChallenges } = useChallenges()
  const challengeView = useChallengeView(challenges)
  const [refusedChallenge, setRefusedChallenge] = useState<number | null>(null)
  const sentChallenge = useRef<{ id: number; title: string } | null>(null)
  const challenge =
    challengeView.kind === 'active' && challengeView.challenge.id !== refusedChallenge
      ? challengeView.challenge
      : null

  const nicknameRef = useRef<HTMLInputElement>(null)
  const honeypotRef = useRef<HTMLInputElement>(null)
  const turnstileRef = useRef<HTMLDivElement>(null)
  const verifierRef = useRef<Verifier | null>(null)
  const bannerRef = useRef<HTMLDivElement>(null)
  /** Le pseudo n'est jugé qu'après avoir quitté le champ, ou tenté de déposer (§4.7). */
  const [touched, setTouched] = useState(false)
  /** Valeur du pseudo refusée par le serveur, et pourquoi. */
  const [refused, setRefused] = useState<{ value: string; message: string } | null>(null)

  // UC-08 (1a) : ce qui n'est plus actif au catalogue quitte le brouillon, et le fan le sait.
  useEffect(() => {
    if (!catalog) return
    const { removedTrackIds, removedGuestIds } = store.purge(activeIdsOf(catalog))
    if (removedTrackIds.length + removedGuestIds.length > 0) {
      toast.show(t.tracks.unavailable(removedTrackIds.length, removedGuestIds.length))
    }
  }, [catalog, store, toast])

  // Anti-robot : le script est préchargé dès l'arrivée, le widget créé une fois par visite.
  useEffect(() => {
    const container = turnstileRef.current
    if (!container || !env.turnstileSiteKey) return
    loadTurnstile().catch(() => {})
    const verifier = createVerifier(container, env.turnstileSiteKey)
    verifierRef.current = verifier
    return () => {
      verifier.dispose()
      verifierRef.current = null
    }
  }, [])

  const getDraft = useCallback((): DraftContent => store.getSnapshot(), [store])
  const getToken = useCallback(
    () => verifierRef.current?.token() ?? Promise.reject(new Error('turnstile_absent')),
    [],
  )
  const onSuccess = useCallback(
    (code: string, sent: DraftContent) => {
      // RG-BRO-02 : brouillon effacé et nouvelle clé ; la page de confirmation prend le relais.
      // La confirmation affiche la feuille sans attendre le réseau (pages/confirmation/state.ts).
      const state: ConfirmationState = {
        submitted: {
          nickname: normalizeNickname(sent.nickname),
          trackIds: [...sent.trackIds],
          guestIds: [...sent.guestIds],
          ...(sent.duos && sent.duos.length > 0 ? { duos: sent.duos.map((d) => ({ ...d })) } : {}),
          ...(sentChallenge.current ? { challengeTitle: sentChallenge.current.title } : {}),
        },
      }
      store.reset()
      // Le fan la retrouve depuis l'accueil, même s'il quitte la confirmation sans rien copier.
      rememberSetlist(code)
      navigate(`/merci/${code}`, { replace: true, state })
    },
    [store, navigate],
  )
  // Après un refus : le pseudo refusé est retenu et reprend le focus (6a) ; une notice périmée
  // fait relire le catalogue, qui porte la version en vigueur.
  const onError = useCallback(
    (refusal: ApiError, sent: DraftContent) => {
      const message = nicknameRefusal(refusal)
      if (message) {
        setRefused({ value: sent.nickname, message })
        setTouched(true)
        nicknameRef.current?.focus()
      } else if (refusal.code === 'notice_outdated') {
        reload()
      } else if (refusal.code === 'challenge_closed') {
        setRefusedChallenge(sentChallenge.current?.id ?? null)
        reloadChallenges()
      }
    },
    [reload, reloadChallenges],
  )
  const { status, error, submit, clearError } = useSubmit({
    getDraft,
    markKeyUsed: store.markKeyUsed,
    getToken,
    onSuccess,
    onError,
  })
  const sending = status === 'sending'

  // La bannière d'un refus est amenée à l'écran, au-dessus du bouton collant.
  useEffect(() => {
    if (error && !nicknameRefusal(error)) bannerRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [error])

  const byTrack = useMemo(() => new Map(catalog?.tracks.map((tr) => [tr.id, tr])), [catalog])
  const byGuest = useMemo(() => new Map(catalog?.guests.map((g) => [g.id, g])), [catalog])
  const tracks: SheetTrack[] = draft.trackIds.flatMap((id) => {
    const track = byTrack.get(id)
    return track ? [{ title: track.title, featuredArtists: track.featuredArtists }] : []
  })
  const chosenGuests = draft.guestIds.flatMap((id) => {
    const guest = byGuest.get(id)
    return guest ? [guest] : []
  })
  const guests = chosenGuests.map((guest) => guest.name)
  // ADR-012 : titre du duo de chaque guest affiché, dans l'ordre des guests.
  const duoTitles = chosenGuests.map((guest) => {
    const trackId = duoTrackOf(draft, guest.id)
    return trackId === null ? null : (byTrack.get(trackId)?.title ?? null)
  })
  const duoTracks = draft.trackIds.flatMap((id) => {
    const track = byTrack.get(id)
    return track ? [track] : []
  })

  const localIssue = nicknameIssue(draft.nickname)
  const nicknameError =
    refused && refused.value === draft.nickname
      ? refused.message
      : touched && localIssue
        ? t.nickname[localIssue]
        : undefined

  const closed = catalog?.campaign.isOpen === false || error?.code === 'closed'
  const empty = catalog !== undefined && draft.trackIds.length === 0
  const canSubmit = catalog !== undefined && !closed && !empty

  const send = () => {
    if (!catalog || !canSubmit) return
    setTouched(true)
    if (localIssue) {
      nicknameRef.current?.focus()
      return
    }
    sentChallenge.current = challenge ? { id: challenge.id, title: challenge.title } : null
    void submit({
      noticeVersion: catalog.campaign.noticeVersion,
      website: honeypotRef.current?.value ?? '',
      challengeId: challenge?.id ?? null,
    })
  }
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    send()
  }

  // 6b : on retire d'un appui ce qui n'est plus disponible, puis on renvoie (nouvelle clé, car
  // le contenu a changé).
  const removeInactiveAndRetry = () => {
    const items = error?.items
    for (const id of items?.trackIds ?? []) store.removeTrack(id)
    for (const id of items?.guestIds ?? []) {
      if (store.getSnapshot().guestIds.includes(id)) store.toggleGuest(id, limits.maxGuests)
    }
    clearError()
    if (store.getSnapshot().trackIds.length > 0) send()
  }

  const formBanner = (() => {
    if (closed) {
      return (
        <Banner
          blocking
          action={
            <ButtonLink to="/resultats" variant="secondary">
              {t.recap.results}
            </ButtonLink>
          }
        >
          {messageFor('closed')}
        </Banner>
      )
    }
    if (!error || nicknameRefusal(error)) return null
    const retry = (
      <Button variant="secondary" onClick={send} className="self-start">
        {t.retry}
      </Button>
    )
    if (error.code === 'inactive_items') {
      const names = [
        ...(error.items?.trackIds ?? []).flatMap((id) => byTrack.get(id)?.title ?? []),
        ...(error.items?.guestIds ?? []).flatMap((id) => byGuest.get(id)?.name ?? []),
      ]
      return (
        <Banner
          blocking
          action={
            <Button variant="secondary" onClick={removeInactiveAndRetry} className="self-start">
              {t.recap.removeAndRetry}
            </Button>
          }
        >
          {names.length > 0 ? t.recap.inactive(names) : messageFor('inactive_items')}
        </Banner>
      )
    }
    if (error.code === 'challenge_closed') {
      return (
        <Banner
          blocking
          action={
            <Button variant="secondary" onClick={send} className="self-start">
              {challenge ? t.challenge.retryCurrent : t.challenge.retryFree}
            </Button>
          }
        >
          {messageFor('challenge_closed')}
        </Banner>
      )
    }
    if (error.code === 'notice_outdated') {
      return (
        <Banner blocking action={retry}>
          {messageFor('notice_outdated')}{' '}
          <Link to="/conditions" className={linkClass}>
            {t.recap.readTerms}
          </Link>
        </Banner>
      )
    }
    return (
      <Banner blocking action={retry}>
        {messageFor(error.code, 'submit')}
      </Banner>
    )
  })()

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby="titre-recap"
      className="gutter-x pb-6 lg:grid lg:grid-cols-12 lg:gap-12"
    >
      <div className="lg:col-span-6">
        <h1
          id="titre-recap"
          className="font-display text-[2.25rem] leading-[0.95] font-black uppercase lg:text-[4.5rem]"
        >
          {t.recap.title}
        </h1>
        {challenge && (
          <p className="mt-3 text-[0.9375rem]">
            <span className="text-muted">{t.challenge.reminder}</span>{' '}
            <strong className="font-semibold">{challenge.title}</strong>
          </p>
        )}

        <div className="mt-6">
          {loadError && !catalog ? (
            <Banner
              blocking
              title={t.recap.loadError}
              action={
                <Button variant="secondary" onClick={reload} className="self-start">
                  {t.retry}
                </Button>
              }
            >
              {messageFor(loadError.code, 'load')}
            </Banner>
          ) : !catalog ? (
            <div role="status">
              <span className="sr-only">{t.loading}</span>
              <Skeleton className="h-64 rounded-paper" />
            </div>
          ) : empty ? (
            <div className="flex flex-col items-start gap-4 rounded-paper border border-concrete p-5">
              <p>{t.recap.empty}</p>
              <ButtonLink to="/composer/morceaux" variant="secondary">
                {t.recap.chooseTracks}
              </ButtonLink>
            </div>
          ) : (
            <SetlistSheet
              compact
              label={t.recap.sheetLabel}
              tracks={tracks}
              guests={guests}
              duos={duoTitles}
            />
          )}
        </div>

        {catalog && !empty && (
          <div className="mt-4 flex items-center justify-between gap-4 text-[0.9375rem]">
            <Link to="/composer/morceaux" className={linkClass}>
              {t.recap.editTracks}
            </Link>
            {catalog.guests.length > 0 && (
              <Link to="/composer/guests" className={linkClass}>
                {t.recap.editGuests}
              </Link>
            )}
          </div>
        )}

        {/* ADR-012 : facultatif, un titre de la set-list par guest choisi. */}
        {catalog && !empty && chosenGuests.length > 0 && (
          <fieldset className="mt-7">
            <legend className="font-display text-[1.375rem] leading-none font-black uppercase">
              {t.duo.title}
            </legend>
            <p className="mt-2 text-caption text-muted">{t.duo.help}</p>
            <div className="mt-4 flex flex-col gap-4">
              {chosenGuests.map((guest) => (
                <label key={guest.id} className="flex flex-col gap-2 font-semibold">
                  {t.duo.label(guest.name)}
                  <select
                    value={duoTrackOf(draft, guest.id) ?? ''}
                    onChange={(event) =>
                      store.setDuo(guest.id, event.target.value ? Number(event.target.value) : null)
                    }
                    className="min-h-[3.125rem] w-full rounded-control border border-concrete bg-concrete px-4 text-body font-normal text-paper focus:border-paper"
                  >
                    <option value="">{t.duo.none}</option>
                    {duoTracks.map((track) => (
                      <option key={track.id} value={track.id}>
                        {track.title}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>

      <div className="mt-5 lg:col-span-5 lg:col-start-8 lg:mt-[6.5rem]">
        <Field
          ref={nicknameRef}
          label={t.recap.nickname}
          help={t.recap.nicknameHelp}
          {...(nicknameError ? { error: nicknameError } : {})}
          value={draft.nickname}
          onChange={(event) => store.setNickname(event.target.value)}
          onBlur={() => setTouched(true)}
          maxLength={NICKNAME_MAX}
          showCount
          name="nickname"
          autoComplete="nickname"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          inputMode="text"
        />

        <p className="mt-4 text-caption text-muted">
          {t.recap.consent.before}
          <Link to="/conditions" className={consentLinkClass}>
            {t.recap.consent.terms}
          </Link>
          {t.recap.consent.between}
          <Link to="/confidentialite" className={consentLinkClass}>
            {t.recap.consent.privacy}
          </Link>
          {t.recap.consent.after}
        </p>

        {/* Champ piège (RT-6) : hors de l'écran, hors du parcours clavier, ignoré par les lecteurs. */}
        <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
          <label>
            {t.recap.honeypot}
            <input ref={honeypotRef} name="website" type="text" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        {/* Turnstile ne s'affiche que s'il demande une action au fan. */}
        <div ref={turnstileRef} className="mt-4 empty:hidden" />

        {formBanner && (
          <div ref={bannerRef} className="mt-5">
            {formBanner}
          </div>
        )}

        <div className="gutter-x fixed inset-x-0 bottom-0 z-20 bg-linear-to-t from-night from-70% to-night/0 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] lg:static lg:mt-8 lg:bg-none lg:p-0">
          <Button
            type="submit"
            fullWidth
            loading={sending}
            disabled={!canSubmit}
            {...(empty ? { disabledReason: t.playlist.needOne } : {})}
          >
            {t.recap.submit}
          </Button>
        </div>
      </div>
    </form>
  )
}
