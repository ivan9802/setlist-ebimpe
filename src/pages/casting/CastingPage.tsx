// /casting : choisir ses guests et signer de son pseudo, sans composer de set-list, pour obtenir
// la story « Mon casting ». Tout se passe sur le téléphone : rien n'est envoyé ni compté, le
// pseudo n'est écrit que sur l'image. Il suit donc les règles de format (RG-PSE-02, 03 et 07) ;
// les termes interdits restent vérifiés par la base seule, à chaque écriture publique (ADR-006).
// Guests en monogrammes sur l'image, souhaits de fans (UC-14, RG-GST-05).
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { nicknameIssue, normalizeNickname } from '../../../shared/nickname.ts'
import { GuestCard, GuestCardSkeleton } from '../../components/guests/GuestCard.tsx'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, buttonClasses } from '../../components/ui/Button.tsx'
import { Counter } from '../../components/ui/Counter.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { useCatalog } from '../../features/catalog/useCatalog.ts'
import { sessionSeed, SHUFFLE_GUESTS, shuffledBySeed } from '../../features/guests/order.ts'
import { PREPARE_DELAY_MS } from '../../features/share/SetlistShare.tsx'
import { CastingStoryCard, STORY_HEIGHT } from '../../features/share/ShareCard.tsx'
import { useImageShare } from '../../features/share/useImageShare.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'

const c = t.casting
const FULL_REASON_ID = 'casting-libre-complet'
const HEIGHTS = { story: STORY_HEIGHT } as const

export function CastingPage() {
  const { catalog, limits, error, reload } = useCatalog()
  const [seed] = useState(sessionSeed)
  const guests = useMemo(() => {
    const list = catalog?.guests ?? []
    return SHUFFLE_GUESTS ? shuffledBySeed(list, seed) : list
  }, [catalog, seed])
  // Dans l'ordre où le fan les choisit : le premier est mis en avant sur l'image.
  const [ids, setIds] = useState<number[]>([])
  const [nickname, setNickname] = useState('')
  const [errors, setErrors] = useState<{
    guests?: string | undefined
    nickname?: string | undefined
  }>({})
  const [ready, setReady] = useState(false)
  const readyRef = useRef<HTMLHeadingElement>(null)

  const full = ids.length >= limits.maxGuests
  const toggle = (id: number) => {
    setErrors((e) => ({ ...e, guests: undefined }))
    setIds((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : full ? list : [...list, id],
    )
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const issue = nicknameIssue(nickname)
    const found = {
      ...(ids.length === 0 ? { guests: c.needGuest } : {}),
      ...(issue ? { nickname: issue === 'required' ? c.nicknameRequired : t.nickname[issue] } : {}),
    }
    setErrors(found)
    if (Object.keys(found).length === 0) setReady(true)
  }

  useEffect(() => {
    if (ready) readyRef.current?.focus()
  }, [ready])

  const names = ids.flatMap((id) => guests.find((g) => g.id === id)?.name ?? [])

  return (
    <div className="gutter-x pt-1 pb-10 lg:mx-auto lg:max-w-5xl lg:pt-6">
      <h1 className="font-display text-[2.125rem] leading-[0.95] font-black uppercase lg:text-[4.5rem]">
        {c.title}
      </h1>
      <p className="mt-2 max-w-xl text-[0.9375rem] text-muted">{c.intro(limits.maxGuests)}</p>

      {ready ? (
        <section aria-labelledby="casting-pret" className="mt-7 max-w-md">
          <h2
            id="casting-pret"
            ref={readyRef}
            tabIndex={-1}
            className="font-display text-[1.75rem] leading-[1.05] font-black uppercase outline-none"
          >
            {c.readyTitle}
          </h2>
          <CastingShare nickname={normalizeNickname(nickname)} guests={names} />
          <div className="mt-6 flex flex-col gap-3">
            <Button variant="secondary" fullWidth onClick={() => setReady(false)}>
              {c.edit}
            </Button>
            <Link
              to="/composer"
              className="min-h-11 content-center text-center text-[0.875rem] font-semibold underline underline-offset-4"
            >
              {c.fullSetlist}
            </Link>
          </div>
        </section>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-6">
          <div className="flex items-start justify-between gap-4">
            <p className="pt-1 text-[0.875rem] text-muted">{t.guests.note}</p>
            <Counter
              value={ids.length}
              max={limits.maxGuests}
              noun={t.guests.noun}
              className="-mt-1 text-[2.125rem]"
            />
          </div>
          <p
            id={FULL_REASON_ID}
            role="status"
            className={full ? 'mt-2 text-[0.9375rem] text-paper' : 'sr-only'}
          >
            {full ? t.guests.fullHelp : ''}
          </p>

          <div className="mt-3">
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
            ) : (
              <ul
                aria-label={t.guests.list}
                aria-describedby={errors.guests ? 'casting-guests-erreur' : undefined}
                className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-6"
              >
                {guests.map((guest) => (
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
            {errors.guests && (
              <p
                id="casting-guests-erreur"
                role="alert"
                className="mt-3 text-[0.875rem] font-semibold text-warning"
              >
                {errors.guests}
              </p>
            )}
          </div>

          <div className="mt-6 flex max-w-md flex-col gap-5">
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
            <Button type="submit" fullWidth>
              {c.create}
            </Button>
            <Link
              to="/composer"
              className="min-h-11 content-center text-center text-[0.875rem] font-semibold underline underline-offset-4"
            >
              {c.fullSetlist}
            </Link>
          </div>
        </form>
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
