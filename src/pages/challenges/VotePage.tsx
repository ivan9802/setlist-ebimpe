// Page de vote (ADR-014 à ADR-018) : /defis/:id/voter. Un duel de guests (portrait autorisé du
// catalogue ou monogramme, DEF-30 ; jamais sur les images partagées, UC-14), une chanson d'entrée ou une question des Ultras (titres ou guests, un ou
// plusieurs choix entre un minimum et un maximum). Turnstile (action « vote »), puis la
// confirmation : on peut revoter, chaque vote est une participation de plus. Après la confirmation
// (mission phase 4B) : la carte tout de suite, le pseudo facultatif qui la met à jour (DEF-27, il
// reste dans cette page, jamais envoyé), le partage, les résultats du vote, puis « VOTER ENCORE ».
// Un vote terminé propose les autres défis en cours.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import type { ChallengeOptions, ChallengeSummary } from '../../../shared/api-types.ts'
import { challengeStatusAt } from '../../../shared/challenges.ts'
import { CHALLENGES_TTL_MS, NICKNAME_MAX } from '../../../shared/constants.ts'
import { nicknameIssue, normalizeNickname } from '../../../shared/nickname.ts'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink } from '../../components/ui/Button.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { OtherChallenges } from '../../features/challenges/OtherChallenges.tsx'
import { allChallenges, useChallenges } from '../../features/challenges/useChallenges.ts'
import {
  TURNSTILE_VOTE_ACTION,
  createVerifier,
  loadTurnstile,
  type Verifier,
} from '../../features/submit/turnstile.ts'
import { useVote } from '../../features/votes/useVote.ts'
import { GuestPortrait } from '../../components/guests/GuestPortrait.tsx'
import { VoteOptions } from '../../features/votes/VoteOptions.tsx'
import { useCatalog } from '../../features/catalog/useCatalog.ts'
import { VoteResultsSnapshot } from '../../features/votes/VoteResultsSnapshot.tsx'
import { VoteShare } from '../../features/votes/VoteShare.tsx'
import { readChallengeOptions, type ApiError } from '../../lib/api.ts'
import { env } from '../../lib/env.ts'
import { formatDate, formatTime } from '../../lib/format.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'
import { useResource, type Fetcher } from '../../lib/useResource.ts'
import { challengeIdOf } from './challengeId.ts'

const v = t.vote
const PAGE = 'gutter-x min-h-[calc(100dvh-4rem)] pt-1 pb-10 lg:mx-auto lg:max-w-3xl lg:pt-6'
const eyebrowClass =
  'text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase'

export function VotePage() {
  const id = challengeIdOf(useParams().id)
  if (id === null) return <NotFound />
  return <Vote key={id} id={id} />
}

function NotFound() {
  return (
    <div className={PAGE}>
      <p className={eyebrowClass}>{t.challengeResults.indexTitle}</p>
      <h1 className="mt-2 font-display text-[2.5rem] leading-[0.92] font-black uppercase lg:text-section-l">
        {v.notFoundTitle}
      </h1>
      <p className="mt-4">{v.notFound}</p>
      <ButtonLink to="/defis" variant="secondary" className="mt-4">
        {v.allChallenges}
      </ButtonLink>
    </div>
  )
}

function useOptions(id: number) {
  const fetcher = useCallback<Fetcher<ChallengeOptions | null>>(
    (signal) => readChallengeOptions<ChallengeOptions | null>(id, { signal }),
    [id],
  )
  return useResource(`challenge-options:${id}`, fetcher, { staleTime: CHALLENGES_TTL_MS })
}

/** Message d'un refus : vote clos, nombre de choix, option retirée, sinon le message commun. */
export function voteErrorMessage(error: ApiError): string {
  if (error.code === 'challenge_closed') return v.closedError
  if (error.fields?.optionIds === 'count') return v.countError
  if (error.fields?.optionIds || error.fields?.optionId) return v.optionError
  return messageFor(error.code)
}

function Vote({ id }: { id: number }) {
  const { data: challenges } = useChallenges()
  const summary: ChallengeSummary | undefined = allChallenges(challenges).find((c) => c.id === id)
  const { data, error: loadError, reload } = useOptions(id)

  const turnstileRef = useRef<HTMLDivElement>(null)
  const verifierRef = useRef<Verifier | null>(null)
  const honeypotRef = useRef<HTMLInputElement>(null)
  const doneRef = useRef<HTMLHeadingElement>(null)
  const [choice, setChoice] = useState<number[]>([])
  const [missing, setMissing] = useState(false)
  /** Saisie du pseudo de la carte, et pseudo porté par la carte (vide : sans pseudo). */
  const [nicknameInput, setNicknameInput] = useState('')
  const [cardNickname, setCardNickname] = useState('')
  /** « VOTER ENCORE » sur un vote terminé entre-temps : on propose les autres défis. */
  const [endedNow, setEndedNow] = useState(false)
  const [nicknameError, setNicknameError] = useState<string | null>(null)

  useEffect(() => {
    const container = turnstileRef.current
    if (!container || !env.turnstileSiteKey) return
    loadTurnstile().catch(() => {})
    const verifier = createVerifier(container, env.turnstileSiteKey, TURNSTILE_VOTE_ACTION)
    verifierRef.current = verifier
    return () => {
      verifier.dispose()
      verifierRef.current = null
    }
  }, [data])
  const getToken = useCallback(
    () => verifierRef.current?.token() ?? Promise.reject(new Error('turnstile_absent')),
    [],
  )
  const { status, error, recorded, vote, again } = useVote(id, getToken)

  useEffect(() => {
    if (status === 'done') doneRef.current?.focus()
  }, [status])

  const { catalog } = useCatalog()

  if (data === null) return <NotFound />

  const state = summary
    ? challengeStatusAt({ state: 'scheduled', ...summary }, new Date())
    : 'active'
  const options = data?.options ?? []
  const label = (optionId: number) => options.find((o) => o.id === optionId)?.label ?? ''
  const isDuel = data?.kind === 'guest_duel'
  // Un vote d'avant le moteur n'a pas de bornes : un seul choix.
  const min = data?.minSelections ?? 1
  const max = data?.maxSelections ?? 1
  // RG-GST-05 : des guests sont toujours présentés comme des souhaits de fans.
  const aboutGuests = isDuel || data?.answerSource === 'guests'
  // DEF-30 : portraits autorisés du catalogue (déjà en cache après l'accueil), vote sur des guests.
  const portraits = new Map(
    (aboutGuests ? (catalog?.guests ?? []) : []).flatMap((g) =>
      g.imageUrl ? [[g.id, g.imageUrl] as const] : [],
    ),
  )
  // DEF-34 : sur les images partagées, seulement les portraits validés par l'admin.
  const sharePortraits = new Map(
    (catalog?.guests ?? []).flatMap((g) =>
      g.imageUrl && g.imageShareable ? [[g.id, g.imageUrl] as const] : [],
    ),
  )

  // Pseudo facultatif : vide, la carte n'en porte pas ; sinon les règles de format des set-lists.
  // Les termes interdits restent vérifiés par la base seule (ADR-006) : ce pseudo n'y va jamais.
  const onGenerate = (event: FormEvent) => {
    event.preventDefault()
    const issue = nicknameInput.trim() === '' ? null : nicknameIssue(nicknameInput)
    if (issue) {
      setNicknameError(t.nickname[issue])
      return
    }
    setNicknameError(null)
    setCardNickname(normalizeNickname(nicknameInput))
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (choice.length < min) {
      setMissing(true)
      return
    }
    void vote(choice, honeypotRef.current?.value ?? '')
  }

  return (
    <div className={PAGE}>
      <p className={eyebrowClass}>{data ? v.kind[data.kind] : t.challenge.eyebrow}</p>
      <h1 className="mt-2 font-display text-[2.5rem] leading-[0.92] font-black uppercase lg:text-section-l">
        {summary?.title ?? '…'}
      </h1>
      {summary && (
        <>
          {/* La question d'abord : c'est elle qu'on vient trancher. */}
          <p className="mt-4 border-l-4 border-signal pl-4 text-[1.125rem] leading-snug font-semibold">
            {summary.description}
          </p>
          <p className="mt-2 text-caption text-muted">
            {v.until(formatDate(summary.endsAt), formatTime(summary.endsAt))}
          </p>
        </>
      )}
      {aboutGuests && <p className="mt-1 text-caption text-muted">{v.guestsNote}</p>}

      {!data && loadError ? (
        <Banner
          blocking
          className="mt-6"
          title={v.loadError}
          action={
            <Button variant="secondary" onClick={reload} className="self-start">
              {t.retry}
            </Button>
          }
        >
          {messageFor(loadError.code, 'load')}
        </Banner>
      ) : !data ? (
        <div role="status" className="mt-7 flex flex-col gap-3">
          <span className="sr-only">{t.loading}</span>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : state === 'completed' || endedNow ? (
        <>
          <p className="mt-7">{v.closed}</p>
          <OtherChallenges exceptId={id} className="mt-6" />
        </>
      ) : state === 'scheduled' && summary ? (
        <p className="mt-7">
          {v.upcoming(formatDate(summary.startsAt), formatTime(summary.startsAt))}
        </p>
      ) : status === 'done' ? (
        <section aria-labelledby="vote-ok" className="mt-7 rounded-paper border border-signal p-5">
          <h2
            id="vote-ok"
            ref={doneRef}
            tabIndex={-1}
            className="font-display text-[1.75rem] leading-[1.05] font-black uppercase outline-none"
          >
            {v.doneTitle}
          </h2>
          {portraits.size > 0 && (
            <p className="mt-4 flex gap-3">
              {(recorded ?? []).map((optionId) => {
                const option = options.find((o) => o.id === optionId)
                return option?.guestId != null ? (
                  <GuestPortrait
                    key={optionId}
                    src={portraits.get(option.guestId)}
                    name={option.label}
                    className="size-20"
                    monogramClassName="grid size-20 place-items-center rounded-paper bg-stage font-display text-[2rem] font-black text-tape"
                  />
                ) : null
              })}
            </p>
          )}
          <p className="mt-2 font-semibold">{v.doneChoice((recorded ?? []).map(label))}</p>
          {data && (
            <>
              <h3 className="mt-6 text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase">
                {t.voteCard.shareHeading}
              </h3>
              <VoteShare
                className="mt-4"
                variant="personal"
                challengeId={id}
                kind={data.kind}
                title={summary?.title ?? ''}
                question={summary?.description}
                guests={aboutGuests}
                choices={(recorded ?? []).map(label)}
                options={options.map((o) => ({
                  label: o.label,
                  guest: o.guestId !== null,
                  image: o.guestId !== null ? sharePortraits.get(o.guestId) : null,
                }))}
                period={summary ? { startsAt: summary.startsAt, endsAt: summary.endsAt } : null}
                nickname={cardNickname || null}
              >
                <form onSubmit={onGenerate} noValidate className="mt-4 mb-4">
                  <Field
                    label={t.voteCard.nicknameLabel}
                    help={t.voteCard.nicknameHelp}
                    {...(nicknameError ? { error: nicknameError } : {})}
                    placeholder={t.voteCard.nicknamePlaceholder}
                    value={nicknameInput}
                    onChange={(event) => {
                      setNicknameInput(event.target.value)
                      setNicknameError(null)
                    }}
                    maxLength={NICKNAME_MAX}
                    showCount
                    name="card-nickname"
                    autoComplete="nickname"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="done"
                  />
                  <Button type="submit" variant="secondary" fullWidth className="mt-3">
                    {cardNickname === '' ? t.voteCard.generate : t.voteCard.regenerate}
                  </Button>
                </form>
              </VoteShare>
            </>
          )}
          <VoteResultsSnapshot id={id} className="mt-8" />
          <div className="mt-8">
            <Button
              onClick={() => {
                // Terminé depuis l'affichage : pas de nouveau vote, les autres défis à la place.
                if (
                  summary &&
                  challengeStatusAt({ state: 'scheduled', ...summary }, new Date()) === 'completed'
                ) {
                  setEndedNow(true)
                  return
                }
                setChoice([])
                setCardNickname('')
                again()
              }}
              fullWidth
            >
              {v.again}
            </Button>
            <p className="mt-2 text-caption text-muted">{v.againNote}</p>
          </div>
          {/* Les autres participations, facultatives et indépendantes du vote. */}
          {catalog?.campaign.isOpen !== false && (
            <nav aria-label={v.alsoLabel} className="mt-6 flex flex-wrap gap-x-5">
              <Link
                to="/composer/morceaux"
                className="inline-flex min-h-11 items-center text-[0.9375rem] font-semibold underline underline-offset-4"
              >
                {v.alsoSetlist}
              </Link>
              {(catalog?.guests.length ?? 0) > 0 && (
                <Link
                  to="/casting"
                  className="inline-flex min-h-11 items-center text-[0.9375rem] font-semibold underline underline-offset-4"
                >
                  {v.alsoGuests}
                </Link>
              )}
            </nav>
          )}
        </section>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-7">
          <VoteOptions
            options={options}
            selected={choice}
            onChange={(ids) => {
              setChoice(ids)
              setMissing(false)
            }}
            min={min}
            max={max}
            duel={isDuel}
            portraits={portraits}
            describedBy={missing ? 'vote-missing' : undefined}
          />
          {missing && (
            <p
              id="vote-missing"
              role="alert"
              className="mt-3 text-[0.875rem] font-semibold text-warning"
            >
              {max > 1 ? v.chooseAtLeast(min) : v.choose}
            </p>
          )}
          {status === 'error' && error && (
            <Banner blocking className="mt-4">
              {voteErrorMessage(error)}
            </Banner>
          )}
          {status === 'error' && error?.code === 'challenge_closed' && (
            <OtherChallenges exceptId={id} className="mt-6" />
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
          <div ref={turnstileRef} className="mt-4 empty:hidden" />
          {choice.length > 0 && (
            <p className="mt-5 font-display text-[1.125rem] leading-tight font-black uppercase [overflow-wrap:anywhere]">
              {v.myPick(
                choice.map((cid) => options.find((o) => o.id === cid)?.label ?? '').join(' · '),
              )}
            </p>
          )}
          <Button
            type="submit"
            fullWidth
            className="mt-3"
            loading={status === 'sending'}
            loadingLabel={v.sending}
          >
            {v.submit}
          </Button>
          <p className="mt-3 text-[0.8125rem] text-muted">{v.participationsNote}</p>
        </form>
      )}

      <p className="mt-6 flex flex-wrap gap-x-5 text-[0.875rem] font-semibold">
        <Link to={`/defis/${id}`} className="min-h-11 content-center underline underline-offset-4">
          {v.results}
        </Link>
        <Link to="/defis" className="min-h-11 content-center underline underline-offset-4">
          {v.allChallenges}
        </Link>
      </p>
      <IndependenceNote short className="mt-6" />
    </div>
  )
}
