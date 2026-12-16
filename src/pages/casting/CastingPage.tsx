// /casting : choisir ses guests et signer de son pseudo, sans composer de set-list, pour obtenir
// la story « Mon casting ». Les guests sont envoyés et comptés dans le top guests (DEF-36), par le
// Worker (Turnstile, débit, idempotence). Le pseudo, lui, n'est écrit que sur l'image et ne quitte
// pas le téléphone : il suit les règles de format (RG-PSE-02, 03 et 07) côté navigateur seulement.
// Guests en monogrammes sur l'image, souhaits de fans (UC-14, RG-GST-05).
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { nicknameIssue, normalizeNickname } from '../../../shared/nickname.ts'
import { GuestCard, GuestCardSkeleton } from '../../components/guests/GuestCard.tsx'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink, buttonClasses } from '../../components/ui/Button.tsx'
import { GuestPortrait } from '../../components/guests/GuestPortrait.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { SearchField } from '../../components/ui/SearchField.tsx'
import { Counter } from '../../components/ui/Counter.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { useCastingSubmit } from '../../features/casting/useCastingSubmit.ts'
import { normalizeSearch } from '../../features/catalog/search.ts'
import { useCatalog } from '../../features/catalog/useCatalog.ts'
import { sessionSeed, SHUFFLE_GUESTS, shuffledBySeed } from '../../features/guests/order.ts'
import { CardPreview } from '../../features/share/CardPreview.tsx'
import { PREPARE_DELAY_MS } from '../../features/share/SetlistShare.tsx'
import { CastingStoryCard, STORY_HEIGHT } from '../../features/share/ShareCard.tsx'
import { useImageShare } from '../../features/share/useImageShare.ts'
import {
  createVerifier,
  loadTurnstile,
  TURNSTILE_CASTING_ACTION,
  type Verifier,
} from '../../features/submit/turnstile.ts'
import { env } from '../../lib/env.ts'
import { cx } from '../../lib/cx.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'
import { safeStorage } from '../../lib/storage.ts'

const c = t.casting
const FULL_REASON_ID = 'casting-libre-complet'
const HEIGHTS = { story: STORY_HEIGHT } as const
/** Les guests choisis restent sur le téléphone : aller composer sa set-list ne les perd pas. */
const STORAGE_KEY = 'hute.casting.v1'

type Step = 'choose' | 'recap' | 'ready'

function loadIds(): number[] {
  try {
    const raw: unknown = JSON.parse(safeStorage.get(STORAGE_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((x): x is number => Number.isInteger(x)) : []
  } catch {
    return []
  }
}

export function CastingPage() {
  const { catalog, limits, error, reload } = useCatalog()
  const [seed] = useState(sessionSeed)
  const guests = useMemo(() => {
    const list = catalog?.guests ?? []
    return SHUFFLE_GUESTS ? shuffledBySeed(list, seed) : list
  }, [catalog, seed])
  // Dans l'ordre où le fan les choisit : le premier est mis en avant sur l'image.
  const [stored, setIds] = useState<number[]>(loadIds)
  // Seulement des guests encore actifs, dans la limite de la campagne (le catalogue fait foi).
  const ids = useMemo(
    () =>
      catalog
        ? stored.filter((id) => guests.some((g) => g.id === id)).slice(0, limits.maxGuests)
        : stored,
    [catalog, stored, guests, limits.maxGuests],
  )
  useEffect(() => {
    safeStorage.set(STORAGE_KEY, JSON.stringify(stored))
  }, [stored])
  const [query, setQuery] = useState('')
  const [nickname, setNickname] = useState('')
  const [errors, setErrors] = useState<{
    guests?: string | undefined
    nickname?: string | undefined
  }>({})
  const [step, setStep] = useState<Step>('choose')
  const stepRef = useRef<HTMLHeadingElement>(null)

  // Turnstile (action « casting ») et champ piège, montés avec le récapitulatif.
  const turnstileRef = useRef<HTMLDivElement>(null)
  const verifierRef = useRef<Verifier | null>(null)
  const honeypotRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const container = turnstileRef.current
    if (step !== 'recap' || !container || !env.turnstileSiteKey) return
    loadTurnstile().catch(() => {})
    const verifier = createVerifier(container, env.turnstileSiteKey, TURNSTILE_CASTING_ACTION)
    verifierRef.current = verifier
    return () => {
      verifier.dispose()
      verifierRef.current = null
    }
  }, [step])
  const getToken = useCallback(
    () => verifierRef.current?.token() ?? Promise.reject(new Error('turnstile_absent')),
    [],
  )
  const submission = useCastingSubmit(getToken)

  const full = ids.length >= limits.maxGuests
  const toggle = (id: number) => {
    setErrors((e) => ({ ...e, guests: undefined }))
    setIds(ids.includes(id) ? ids.filter((x) => x !== id) : full ? ids : [...ids, id])
  }

  const needle = normalizeSearch(query)
  const shown = needle ? guests.filter((g) => normalizeSearch(g.name).includes(needle)) : guests

  const goRecap = () => {
    if (ids.length === 0) {
      setErrors({ guests: c.needGuest })
      return
    }
    setStep('recap')
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const issue = nicknameIssue(nickname)
    const found = {
      ...(ids.length === 0 ? { guests: c.needGuest } : {}),
      ...(issue ? { nickname: issue === 'required' ? c.nicknameRequired : t.nickname[issue] } : {}),
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return
    // Seuls les guests partent : le pseudo reste sur la carte, sur le téléphone.
    void submission
      .send(ids, honeypotRef.current?.value ?? '')
      .then((counted) => counted && setStep('ready'))
  }

  useEffect(() => {
    if (step !== 'choose') stepRef.current?.focus()
  }, [step])

  const picked = ids.flatMap((id) => guests.find((g) => g.id === id) ?? [])
  const names = picked.map((g) => g.name)

  return (
    <div
      className={cx(
        'gutter-x pt-1 lg:mx-auto lg:max-w-5xl lg:pt-6',
        step === 'choose' ? 'pb-32' : 'pb-10',
      )}
    >
      <p className="eyebrow">{c.eyebrow}</p>
      <h1 className="mt-2 font-display text-[clamp(2rem,9vw,4.5rem)] leading-[0.92] font-black text-balance uppercase">
        {c.title}
      </h1>

      {step === 'ready' ? (
        <section aria-labelledby="casting-pret" className="mt-7 max-w-md">
          <p className="eyebrow">{c.readyEyebrow}</p>
          <h2
            id="casting-pret"
            ref={stepRef}
            tabIndex={-1}
            className="mt-1 font-display text-[1.75rem] leading-[1.05] font-black uppercase outline-none"
          >
            {c.readyTitle}
          </h2>
          <CastingShare nickname={normalizeNickname(nickname)} guests={names} />
          <div className="mt-6 flex flex-col gap-3">
            <Button variant="secondary" fullWidth onClick={() => setStep('choose')}>
              {c.edit}
            </Button>
          </div>
          <div className="mt-8 border-t border-paper/15 pt-6">
            <p className="text-[0.9375rem] text-muted">{c.fullSetlistNote}</p>
            <ButtonLink to="/composer/morceaux" variant="secondary" fullWidth className="mt-3">
              {c.fullSetlist}
            </ButtonLink>
            <Link
              to="/"
              className="mt-2 block min-h-11 content-center text-center text-[0.875rem] font-semibold underline underline-offset-4"
            >
              {c.home}
            </Link>
          </div>
        </section>
      ) : step === 'recap' ? (
        <form
          onSubmit={onSubmit}
          noValidate
          aria-labelledby="casting-recap"
          className="mt-7 max-w-md"
        >
          <h2
            id="casting-recap"
            ref={stepRef}
            tabIndex={-1}
            className="font-display text-[1.75rem] leading-[1.05] font-black uppercase outline-none"
          >
            {c.recapTitle}
          </h2>
          <p className="mt-2 text-[0.9375rem] text-muted">{c.recapIntro}</p>
          <ol aria-label={c.recapLabel} className="mt-4 flex flex-col gap-2">
            {picked.map((guest, i) => (
              <li
                key={guest.id}
                className="flex min-h-14 items-center gap-3 rounded-control bg-stage pl-3"
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    'w-8 shrink-0 font-display text-[1.25rem] font-black tabular-nums',
                    i === 0 ? 'text-signal' : 'text-muted',
                  )}
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <GuestPortrait
                  src={guest.imageUrl}
                  name={guest.name}
                  className="size-10 shrink-0 rounded-full object-cover"
                  monogramClassName="grid size-10 shrink-0 place-items-center rounded-full bg-concrete font-display text-[0.875rem] font-black"
                />
                <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                  {guest.name}
                </span>
                <button
                  type="button"
                  aria-label={c.remove(guest.name)}
                  onClick={() => {
                    const rest = ids.filter((x) => x !== guest.id)
                    setIds(rest)
                    if (rest.length === 0) setStep('choose')
                  }}
                  className="grid size-12 shrink-0 place-items-center text-muted hover:text-paper"
                >
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ol>
          <Button variant="secondary" fullWidth className="mt-3" onClick={() => setStep('choose')}>
            {c.back}
          </Button>

          <div className="mt-8 flex flex-col gap-5">
            <Field
              label={c.nickname}
              help={c.nicknameHelp}
              autoComplete="nickname"
              maxLength={40}
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value)
                setErrors((x) => ({ ...x, nickname: undefined }))
              }}
              {...(errors.nickname ? { error: errors.nickname } : {})}
            />
            {submission.status === 'error' && submission.error && (
              <Banner blocking>{messageFor(submission.error.code)}</Banner>
            )}
            {/* Champ piège : hors de l'écran, hors du parcours clavier, ignoré par les lecteurs. */}
            <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
              <label>
                {t.recap.honeypot}
                <input
                  ref={honeypotRef}
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                />
              </label>
            </div>
            <div ref={turnstileRef} className="empty:hidden" />
            <Button
              type="submit"
              fullWidth
              loading={submission.status === 'sending'}
              loadingLabel={c.sending}
            >
              {c.create}
            </Button>
            <p className="text-[0.8125rem] text-muted">{c.local}</p>
          </div>
        </form>
      ) : (
        <div className="mt-3">
          <p className="max-w-xl text-[1rem] leading-snug">{c.intro}</p>
          <p className="mt-1 max-w-xl text-[0.875rem] text-muted">{t.guests.note}</p>
          <div className="mt-5 max-w-xl">
            <SearchField
              label={c.search}
              placeholder={c.searchPlaceholder}
              value={query}
              onChange={setQuery}
              {...(catalog ? { resultCount: shown.length } : {})}
            />
          </div>
          <p
            id={FULL_REASON_ID}
            role="status"
            className={full ? 'mt-2 text-[0.9375rem] text-paper' : 'sr-only'}
          >
            {full ? t.guests.fullHelp : ''}
          </p>

          <div className="mt-4">
            {error && !catalog ? (
              <Banner
                blocking
                title={t.guests.loadError}
                action={
                  <Button variant="secondary" onClick={reload}>
                    {t.retry}
                  </Button>
                }
              >
                {messageFor(error.code, 'load')}
              </Banner>
            ) : !catalog ? (
              <div role="status" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                <span className="sr-only">{t.loading}</span>
                {Array.from({ length: 4 }, (_, i) => (
                  <GuestCardSkeleton key={i} />
                ))}
              </div>
            ) : shown.length === 0 ? (
              <p className="py-6 text-[0.9375rem] text-muted">{c.noMatch(query.trim())}</p>
            ) : (
              <ul
                aria-label={t.guests.list}
                className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-6"
              >
                {shown.map((guest) => (
                  <li key={guest.id} className="grid">
                    <GuestCard
                      name={guest.name}
                      category={guest.category}
                      imageUrl={guest.imageUrl}
                      selected={ids.includes(guest.id)}
                      full={full}
                      fullReasonId={FULL_REASON_ID}
                      onToggle={() => toggle(guest.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Toujours à portée de pouce : le compte et la suite, sans défiler toute la liste. */}
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-paper/15 bg-night/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm">
            <div className="gutter-x mx-auto flex max-w-5xl items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <Counter
                  value={ids.length}
                  max={limits.maxGuests}
                  noun={t.guests.noun}
                  className="text-[1.75rem]"
                />
                <p className="text-[0.8125rem] leading-tight text-muted">
                  {c.left(Math.max(0, limits.maxGuests - ids.length))}
                </p>
              </div>
              <Button
                onClick={goRecap}
                {...(errors.guests ? { 'aria-describedby': 'casting-guests-erreur' } : {})}
              >
                {c.next}
              </Button>
            </div>
            {errors.guests && (
              <p
                id="casting-guests-erreur"
                role="alert"
                className="gutter-x mx-auto max-w-5xl pb-3 text-[0.875rem] font-semibold text-warning"
              >
                {errors.guests}
              </p>
            )}
          </div>
        </div>
      )}
      <IndependenceNote short className="mt-8" />
    </div>
  )
}

/** Partage de la story « Mon casting », rendue hors écran à sa taille réelle. */
function CastingShare({ nickname, guests }: { nickname: string; guests: string[] }) {
  const toast = useToast()
  const storyRef = useRef<HTMLDivElement>(null)
  const url = `${window.location.origin}/casting`
  const text = c.shareText(url)
  const refs = useMemo(() => ({ story: storyRef }), [])
  const share = useImageShare({
    primary: 'story',
    refs,
    heights: HEIGHTS,
    fileNames: { story: c.fileName },
    url,
    title: c.title,
    text,
    notify: toast.show,
  })
  const { prepare } = share
  useEffect(() => {
    const timer = setTimeout(prepare, PREPARE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [prepare])

  return (
    <>
      {/* La story telle qu'elle sera partagée (DEF-32), puis les actions. */}
      <CardPreview
        image={share.image}
        status={share.imageStatus}
        alt={c.previewAlt(nickname, guests.length)}
        story
      />
      <div className="mt-4 flex flex-col gap-3">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={share.onWhatsApp}
          className={buttonClasses('primary', true)}
        >
          {t.share.whatsapp}
        </a>
        {share.canShareImage && (
          <Button
            variant="secondary"
            fullWidth
            onClick={() => void share.share()}
            loading={share.imageStatus === 'idle' || share.imageStatus === 'rendering'}
            loadingLabel={t.share.shareImageBusy}
          >
            {t.share.shareImage}
          </Button>
        )}
        <Button
          variant="secondary"
          fullWidth
          onClick={() => void share.download('story')}
          loading={share.downloading === 'story'}
          loadingLabel={t.share.imageBusy}
        >
          {c.download}
        </Button>
      </div>
      <div aria-hidden="true" inert className="pointer-events-none fixed top-0 -left-[20000px]">
        <CastingStoryCard
          ref={storyRef}
          nickname={nickname}
          guests={guests}
          link={`${window.location.host}/casting`}
        />
      </div>
    </>
  )
}
