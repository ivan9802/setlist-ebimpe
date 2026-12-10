// Défis quotidiens (ADR-010, maquettes 21 et 22) : liste avec état, période et set-lists reçues,
// création et modification dans un panneau, publication, clôture et annulation avec confirmation.
// L'état affiché est recalculé chaque minute (challengeStatusAt) : un défi bascule à l'heure dite
// sans recharger. Heures d'Abidjan (GMT) = heures de la base, comme l'écran Campagne.
// Sprint 3 des votes (ADR-013 à ADR-016) : participations d'un vote avec exclusion journalisée
// et export CSV. Moteur de défis (ADR-017, ADR-019) : constructeur en étapes et résultats
// détaillés, dans challenge-builder/.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChallengeStatus } from '../../../shared/admin-contracts.ts'
import { challengeStatusAt } from '../../../shared/challenges.ts'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import {
  availableActions,
  excludeResponse,
  listChallenges,
  listResponses,
  responseOptionIds,
  responsesCsvRows,
  transitionChallenge,
  type AdminChallenge,
  type AdminChallengeResponse,
  type ChallengeError,
  type ChallengeTransition,
} from '../../features/admin/challenges.ts'
import { download, toCsv } from '../../features/admin/exportCsv.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber } from '../../lib/format.ts'
import { ChallengeBuilder, ChallengeFailure } from './challenge-builder/ChallengeBuilder.tsx'
import { ResultsDialog } from './challenge-builder/ResultsDialog.tsx'
import { a } from './messages.fr.ts'
import { LINK_BUTTON, PageHeader, TABLE, TD, TH, dateTime } from './ui.tsx'

const t = a.challenges

const STATUS_TONE: Record<ChallengeStatus, string> = {
  draft: 'border-concrete text-muted',
  scheduled: 'border-warning text-warning',
  active: 'border-success text-success',
  completed: 'border-concrete text-paper',
  cancelled: 'border-concrete text-muted line-through',
}

/** État à l'instant `now` (la liste peut dater de quelques minutes). */
const statusOf = (c: AdminChallenge, now: number): ChallengeStatus =>
  challengeStatusAt(c, new Date(now))

export function ChallengesPage() {
  const toast = useToast()
  const [challenges, setChallenges] = useState<AdminChallenge[] | null>(null)
  const [failure, setFailure] = useState<ChallengeError | null>(null)
  const [version, setVersion] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [panel, setPanel] = useState<{ open: boolean; challenge: AdminChallenge | null }>({
    open: false,
    challenge: null,
  })
  const [confirm, setConfirm] = useState<{
    challenge: AdminChallenge
    transition: ChallengeTransition
  } | null>(null)
  const [responsesOf, setResponsesOf] = useState<AdminChallenge | null>(null)
  const [resultsOf, setResultsOf] = useState<AdminChallenge | null>(null)

  useEffect(() => {
    let active = true
    void listChallenges().then((result) => {
      if (!active) return
      if (result.ok) {
        setChallenges(result.value)
        setFailure(null)
        setNow(Date.now())
      } else setFailure(result.error)
    })
    return () => {
      active = false
    }
  }, [version])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const done = useCallback(
    (message: string) => {
      toast.show(message)
      reload()
    },
    [toast, reload],
  )

  return (
    <>
      <PageHeader
        title={t.title}
        action={
          <Button size="compact" onClick={() => setPanel({ open: true, challenge: null })}>
            {t.create}
          </Button>
        }
      />
      <p className="mt-4 max-w-[40rem] text-[0.9375rem] text-muted">{t.intro}</p>

      {failure && !challenges && (
        <div className="mt-6 flex flex-col gap-3">
          <ChallengeFailure error={failure} />
          <Button variant="secondary" size="compact" className="self-start" onClick={reload}>
            {a.retry}
          </Button>
        </div>
      )}
      {!challenges && !failure && (
        <p role="status" className="mt-6 text-muted">
          {a.loading}
        </p>
      )}
      {challenges && challenges.length === 0 && <p className="mt-8 text-muted">{t.empty}</p>}
      {challenges && challenges.length > 0 && (
        // Sous 1 024 px, chaque défi devient une carte, comme les autres écrans de l'admin.
        <div className="mt-8">
          <table className={cx(TABLE, 'max-lg:block')}>
            <caption className="sr-only">{t.tableLabel}</caption>
            <thead className="max-lg:hidden">
              <tr>
                {t.columns.map((c) => (
                  <th key={c} scope="col" className={TH}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
              {challenges.map((c) => (
                <ChallengeRow
                  key={c.id}
                  challenge={c}
                  status={statusOf(c, now)}
                  onEdit={() => setPanel({ open: true, challenge: c })}
                  onTransition={(transition) => setConfirm({ challenge: c, transition })}
                  onResponses={() => setResponsesOf(c)}
                  onDetails={() => setResultsOf(c)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ChallengeBuilder
        open={panel.open}
        challenge={panel.challenge}
        now={now}
        onClose={() => setPanel((p) => ({ ...p, open: false }))}
        onSaved={done}
      />
      <ResultsDialog challenge={resultsOf} onClose={() => setResultsOf(null)} />
      <TransitionDialog
        target={confirm}
        onClose={() => setConfirm(null)}
        onDone={(transition) => done(t.confirm[transition].done)}
      />
      <ResponsesDialog
        challenge={responsesOf}
        onClose={() => setResponsesOf(null)}
        onChanged={reload}
      />
    </>
  )
}

function ChallengeRow({
  challenge: c,
  status,
  onEdit,
  onTransition,
  onResponses,
  onDetails,
}: {
  challenge: AdminChallenge
  status: ChallengeStatus
  onEdit: () => void
  onTransition: (transition: ChallengeTransition) => void
  onResponses: () => void
  onDetails: () => void
}) {
  const kind = c.kind ?? 'setlist'
  const actions = availableActions({ status, participations: c.participations, kind })
  return (
    <tr className="max-lg:flex max-lg:flex-col max-lg:gap-2 max-lg:rounded-control max-lg:bg-stage max-lg:p-4 max-lg:[&>td]:h-auto max-lg:[&>td]:border-0 max-lg:[&>td]:p-0">
      <td className={cx(TD, 'max-w-[22rem] py-3')}>
        <p className="font-semibold">{c.title}</p>
        {kind !== 'setlist' && (
          <p className="mt-0.5 text-[0.75rem] font-semibold tracking-[0.06em] text-signal uppercase">
            {t.kinds[kind]}
            {c.seriesKey && c.seriesKey !== kind && ` · ${t.series(c.seriesKey)}`}
          </p>
        )}
        {kind === 'setlist' && c.focus === 'guests' && (
          <p className="mt-0.5 text-[0.75rem] font-semibold tracking-[0.06em] text-signal uppercase">
            {t.form.focusTag}
          </p>
        )}
        <p className="mt-1 line-clamp-2 text-[0.8125rem] text-muted">{c.description}</p>
      </td>
      <td className={cx(TD, 'text-[0.875rem]')}>
        {c.startsAt && c.endsAt ? t.period(dateTime(c.startsAt), dateTime(c.endsAt)) : t.noDates}
      </td>
      <td className={TD}>
        <span
          className={cx(
            'inline-flex rounded-full border px-3 py-1 text-[0.75rem] font-semibold uppercase',
            STATUS_TONE[status],
          )}
        >
          {t.status[status]}
        </span>
      </td>
      <td className={cx(TD, 'tabular-nums')}>
        {t.entries(
          formatNumber(c.participations.valid),
          c.participations.valid,
          c.participations.excluded,
        )}
      </td>
      <td className={TD}>
        <div className="flex flex-wrap gap-x-4">
          {/* Résultats d'un défi publié : la page publique, qui lit get_challenge_stats (§3.3). */}
          {status !== 'draft' && status !== 'cancelled' && (
            <a
              href={`/defis/${c.id}`}
              target="_blank"
              rel="noopener"
              className={cx(LINK_BUTTON, 'relative')}
            >
              {t.actions.results}
              <span className="sr-only"> : {c.title} (nouvel onglet)</span>
            </a>
          )}
          {actions.responses && (
            <button type="button" className={LINK_BUTTON} onClick={onDetails}>
              {t.actions.details}
              <span className="sr-only"> : {c.title}</span>
            </button>
          )}
          {actions.responses && (
            <button type="button" className={LINK_BUTTON} onClick={onResponses}>
              {t.actions.responses}
              <span className="sr-only"> : {c.title}</span>
            </button>
          )}
          {actions.edit && (
            <button type="button" className={LINK_BUTTON} onClick={onEdit}>
              {t.actions.edit}
              <span className="sr-only"> : {c.title}</span>
            </button>
          )}
          {(['publish', 'close', 'cancel'] as const)
            .filter((transition) => actions[transition])
            .map((transition) => (
              <button
                key={transition}
                type="button"
                className={LINK_BUTTON}
                onClick={() => onTransition(transition)}
              >
                {t.actions[transition]}
                <span className="sr-only"> : {c.title}</span>
              </button>
            ))}
        </div>
      </td>
    </tr>
  )
}

function TransitionDialog({
  target,
  onClose,
  onDone,
}: {
  target: { challenge: AdminChallenge; transition: ChallengeTransition } | null
  onClose: () => void
  onDone: (transition: ChallengeTransition) => void
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<ChallengeError | null>(null)
  const [shown, setShown] = useState(target)
  if (shown !== target) {
    setShown(target)
    setFailure(null)
  }
  // Le contenu reste affiché pendant la fermeture du dialogue.
  const [last, setLast] = useState(target)
  if (target && last !== target) setLast(target)
  const current = target ?? last
  const copy = current ? t.confirm[current.transition] : t.confirm.publish

  const run = async () => {
    if (!target || pending) return
    setPending(true)
    setFailure(null)
    const result = await transitionChallenge(target.challenge.id, target.transition)
    setPending(false)
    if (!result.ok) return setFailure(result.error)
    onClose()
    onDone(target.transition)
  }

  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={copy.title}
      subtitle={current?.challenge.title}
      initialFocus={cancel}
      footer={
        <>
          <Button
            ref={cancel}
            variant="secondary"
            size="compact"
            className="min-w-32"
            onClick={onClose}
          >
            {a.cancel}
          </Button>
          <Button
            size="compact"
            className="min-w-32"
            loading={pending}
            loadingLabel={a.loading}
            onClick={() => void run()}
          >
            {current ? t.actions[current.transition] : ''}
          </Button>
        </>
      }
    >
      <p className="text-[0.9375rem] text-muted">{copy.text}</p>
      {failure && <ChallengeFailure error={failure} className="mt-4" />}
    </Dialog>
  )
}

/** Choix des options d'un vote dans le catalogue admin : 2 guests, ou 2 à 20 morceaux. */
function ResponsesDialog({
  challenge,
  onClose,
  onChanged,
}: {
  challenge: AdminChallenge | null
  onClose: () => void
  onChanged: () => void
}) {
  const r = t.responses
  const toast = useToast()
  const close = useRef<HTMLButtonElement>(null)
  // Réponse rattachée à sa lecture : une autre lecture repart de « Chargement… ».
  const [loaded, setLoaded] = useState<{
    key: string
    rows: AdminChallengeResponse[] | null
    failure: ChallengeError | null
  } | null>(null)
  const [actionFailure, setActionFailure] = useState<ChallengeError | null>(null)
  const [target, setTarget] = useState<number | null>(null)
  const [comment, setComment] = useState('')
  const [pending, setPending] = useState(false)
  const [version, setVersion] = useState(0)
  // Le contenu reste affiché pendant la fermeture du dialogue.
  const [last, setLast] = useState(challenge)
  if (challenge && last !== challenge) setLast(challenge)
  const current = challenge ?? last

  const key = `${challenge?.id ?? ''}:${version}`
  const fresh = loaded?.key === key ? loaded : null
  const rows = fresh?.rows ?? null
  const failure = actionFailure ?? fresh?.failure ?? null

  useEffect(() => {
    if (!challenge) return
    let active = true
    const at = `${challenge.id}:${version}`
    void listResponses(challenge.id).then((result) => {
      if (!active) return
      setLoaded(
        result.ok
          ? { key: at, rows: result.value, failure: null }
          : { key: at, rows: null, failure: result.error },
      )
    })
    return () => {
      active = false
    }
  }, [challenge, version])

  const label = (optionId: number) =>
    current?.options?.find((o) => o.id === optionId)?.label ?? String(optionId)

  const exclude = async () => {
    if (target === null || pending) return
    setPending(true)
    const result = await excludeResponse(target, comment)
    setPending(false)
    if (!result.ok) return setActionFailure(result.error)
    setActionFailure(null)
    setTarget(null)
    setComment('')
    toast.show(r.excluded)
    setVersion((v) => v + 1)
    onChanged()
  }

  const valid = rows?.filter((x) => x.status === 'valid').length ?? 0
  return (
    <Dialog
      open={challenge !== null}
      side
      onClose={onClose}
      title={r.title(current?.title ?? '')}
      closeLabel={a.close}
      initialFocus={close}
      footer={
        <>
          <Button
            size="compact"
            disabled={!rows || rows.length === 0}
            onClick={() =>
              current &&
              rows &&
              download(
                `participations-defi-${current.id}.csv`,
                toCsv(responsesCsvRows(rows, current.options ?? [])),
              )
            }
          >
            {r.export}
          </Button>
          <Button ref={close} variant="secondary" size="compact" onClick={onClose}>
            {a.close}
          </Button>
        </>
      }
    >
      <p className="text-[0.9375rem] text-muted">{r.intro}</p>
      {failure && <ChallengeFailure error={failure} className="mt-4" />}
      {!rows && !failure && (
        <p role="status" className="mt-4 text-muted">
          {r.loading}
        </p>
      )}
      {rows && rows.length === 0 && <p className="mt-4 text-muted">{r.empty}</p>}
      {rows && rows.length > 0 && (
        <>
          <p className="mt-4 font-semibold">{r.summary(valid, rows.length - valid)}</p>
          {target !== null && (
            <div
              role="group"
              aria-label={r.confirmExclude(target)}
              className="mt-4 rounded-control bg-stage p-4"
            >
              <p className="font-semibold">{r.confirmExclude(target)}</p>
              <p className="mt-1 text-[0.875rem] text-muted">{r.confirmText}</p>
              <Field
                label={r.comment}
                maxLength={200}
                className="mt-3"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <div className="mt-3 flex gap-3">
                <Button
                  size="compact"
                  loading={pending}
                  loadingLabel={a.loading}
                  onClick={() => void exclude()}
                >
                  {r.exclude}
                </Button>
                <Button variant="secondary" size="compact" onClick={() => setTarget(null)}>
                  {a.cancel}
                </Button>
              </div>
            </div>
          )}
          <table className={cx(TABLE, 'mt-4')}>
            <caption className="sr-only">{r.tableLabel}</caption>
            <thead>
              <tr>
                {r.columns.map((c) => (
                  <th key={c} scope="col" className={TH}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className={cx(TD, 'tabular-nums')}>{row.id}</td>
                  <td className={TD}>{responseOptionIds(row).map(label).join(', ')}</td>
                  <td className={cx(TD, 'text-[0.875rem]')}>{dateTime(row.createdAt)}</td>
                  <td className={TD}>{r.status[row.status]}</td>
                  <td className={TD}>
                    {row.status === 'valid' && (
                      <button
                        type="button"
                        className={LINK_BUTTON}
                        onClick={() => setTarget(row.id)}
                        aria-label={r.excludeSr(row.id)}
                      >
                        {r.exclude}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Dialog>
  )
}
