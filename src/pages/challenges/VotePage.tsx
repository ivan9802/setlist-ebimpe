// Page de vote (ADR-014 à ADR-016) : /defis/:id/voter. Un duel de guests (2 monogrammes, jamais de
// portrait, UC-14) ou une chanson d'entrée (2 à 20 titres). Un choix, Turnstile (action « vote »),
// puis la confirmation : on peut revoter, chaque vote est une participation de plus.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import type { ChallengeOptions, ChallengeSummary } from '../../../shared/api-types.ts'
import { challengeStatusAt } from '../../../shared/challenges.ts'
import { CHALLENGES_TTL_MS } from '../../../shared/constants.ts'
import { guestMonogram } from '../../components/guests/GuestCard.tsx'
import { IndependenceNote } from '../../components/layout/IndependenceNote.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button, ButtonLink } from '../../components/ui/Button.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { allChallenges, useChallenges } from '../../features/challenges/useChallenges.ts'
import {
  TURNSTILE_VOTE_ACTION,
  createVerifier,
  loadTurnstile,
  type Verifier,
} from '../../features/submit/turnstile.ts'
import { useVote } from '../../features/votes/useVote.ts'
import { VoteShare } from '../../features/votes/VoteShare.tsx'
import { readChallengeOptions, type ApiError } from '../../lib/api.ts'
import { cx } from '../../lib/cx.ts'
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

/** Message d'un refus : vote clos, option retirée, sinon le message commun. */
export function voteErrorMessage(error: ApiError): string {
  if (error.code === 'challenge_closed') return v.closedError
  if (error.fields?.optionId) return v.optionError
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
  const [choice, setChoice] = useState<number | null>(null)
  const [missing, setMissing] = useState(false)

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

  if (data === null) return <NotFound />

  const state = summary
    ? challengeStatusAt({ state: 'scheduled', ...summary }, new Date())
    : 'active'
  const options = data?.options ?? []
  const label = (optionId: number | null) => options.find((o) => o.id === optionId)?.label ?? ''
  const isDuel = data?.kind === 'guest_duel'

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (choice === null) {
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
          <p className="mt-3 text-[0.9375rem]">{summary.description}</p>
          <p className="mt-2 text-caption text-muted">
            {v.until(formatDate(summary.endsAt), formatTime(summary.endsAt))}
          </p>
        </>
      )}
      {isDuel && <p className="mt-1 text-caption text-muted">{v.guestsNote}</p>}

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
      ) : state === 'completed' ? (
        <p className="mt-7">{v.closed}</p>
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
          <p className="mt-2 font-semibold">{v.doneChoice(label(recorded))}</p>
          <p className="mt-2 text-caption text-muted">{v.againNote}</p>
          <div className="mt-4 flex flex-col gap-3">
            <Button
              onClick={() => {
                setChoice(null)
                again()
              }}
              fullWidth
            >
              {v.again}
            </Button>
            <ButtonLink to={`/defis/${id}`} variant="secondary" fullWidth>
              {v.results}
            </ButtonLink>
          </div>
          {data && (
            <>
              <h3 className="mt-6 text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase">
                {t.voteCard.shareHeading}
              </h3>
              <VoteShare
                className="mt-3"
                variant="personal"
                challengeId={id}
                kind={data.kind}
                title={summary?.title ?? ''}
                choice={label(recorded)}
                other={isDuel ? (options.find((o) => o.id !== recorded)?.label ?? null) : null}
              />
            </>
          )}
        </section>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-7">
          <fieldset aria-describedby={missing ? 'vote-missing' : undefined}>
            <legend className="text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase">
              {v.legend}
            </legend>
            <ul
              className={cx('mt-3 grid gap-3', isDuel && 'grid-cols-[1fr_auto_1fr] items-center')}
            >
              {options.map((option, i) => (
                <li key={option.id} className={cx(isDuel && 'contents')}>
                  {isDuel && i === 1 && (
                    <span
                      aria-hidden="true"
                      className="font-display text-[1.125rem] font-black text-muted uppercase"
                    >
                      {v.versus}
                    </span>
                  )}
                  <label
                    className={cx(
                      'flex min-h-14 cursor-pointer items-center gap-3 rounded-paper border p-3',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal',
                      choice === option.id ? 'border-signal bg-signal/10' : 'border-paper/20',
                      isDuel && 'flex-col justify-center py-5 text-center',
                    )}
                  >
                    <input
                      type="radio"
                      name="option"
                      value={option.id}
                      checked={choice === option.id}
                      onChange={() => {
                        setChoice(option.id)
                        setMissing(false)
                      }}
                      className="size-5 shrink-0 accent-signal"
                    />
                    {isDuel && (
                      <span
                        aria-hidden="true"
                        className="font-display text-[2.5rem] leading-none font-black text-tape"
                      >
                        {guestMonogram(option.label)}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block font-semibold uppercase">{option.label}</span>
                      {option.detail && (
                        <span className="block text-caption text-muted">{option.detail}</span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          {missing && (
            <p
              id="vote-missing"
              role="alert"
              className="mt-3 text-[0.875rem] font-semibold text-warning"
            >
              {v.choose}
            </p>
          )}
          {status === 'error' && error && (
            <Banner blocking className="mt-4">
              {voteErrorMessage(error)}
            </Banner>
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
          <Button
            type="submit"
            fullWidth
            className="mt-5"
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
