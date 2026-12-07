// Défis quotidiens (ADR-010, maquettes 21 et 22) : liste avec état, période et set-lists reçues,
// création et modification dans un panneau, publication, clôture et annulation avec confirmation.
// L'état affiché est recalculé chaque minute (challengeStatusAt) : un défi bascule à l'heure dite
// sans recharger. Heures d'Abidjan (GMT) = heures de la base, comme l'écran Campagne.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { ChallengeStatus } from '../../../shared/admin-contracts.ts'
import type { ChallengeFocus } from '../../../shared/api-types.ts'
import {
  challengeInputIssues,
  challengeStatusAt,
  type ChallengeInputField,
} from '../../../shared/challenges.ts'
import { CHALLENGE_DESCRIPTION_MAX, CHALLENGE_TITLE_MAX } from '../../../shared/constants.ts'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import {
  availableActions,
  listChallenges,
  saveChallenge,
  transitionChallenge,
  type AdminChallenge,
  type ChallengeError,
  type ChallengeTransition,
} from '../../features/admin/challenges.ts'
import type { AdminFailure } from '../../features/admin/data.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber } from '../../lib/format.ts'
import { fromLocalInput, toLocalInput } from './CampaignPage.tsx'
import { a } from './messages.fr.ts'
import { FailureBanner, LINK_BUTTON, PageHeader, TABLE, TD, TH, dateTime } from './ui.tsx'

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

/** Échec d'une procédure : message propre aux défis, sinon bandeau commun (session, réseau…). */
function ChallengeFailure({
  error,
  className = '',
}: {
  error: ChallengeError
  className?: string
}) {
  const own = (t.failure as Partial<Record<ChallengeError['failure'], string>>)[error.failure]
  if (own)
    return (
      <Banner blocking className={className} title={own}>
        {null}
      </Banner>
    )
  return <FailureBanner failure={error.failure as AdminFailure} className={className} />
}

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
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ChallengePanel
        open={panel.open}
        challenge={panel.challenge}
        now={now}
        onClose={() => setPanel((p) => ({ ...p, open: false }))}
        onSaved={() => done(t.form.saved)}
      />
      <TransitionDialog
        target={confirm}
        onClose={() => setConfirm(null)}
        onDone={(transition) => done(t.confirm[transition].done)}
      />
    </>
  )
}

function ChallengeRow({
  challenge: c,
  status,
  onEdit,
  onTransition,
}: {
  challenge: AdminChallenge
  status: ChallengeStatus
  onEdit: () => void
  onTransition: (transition: ChallengeTransition) => void
}) {
  const actions = availableActions({ status, participations: c.participations })
  return (
    <tr className="max-lg:flex max-lg:flex-col max-lg:gap-2 max-lg:rounded-control max-lg:bg-stage max-lg:p-4 max-lg:[&>td]:h-auto max-lg:[&>td]:border-0 max-lg:[&>td]:p-0">
      <td className={cx(TD, 'max-w-[22rem] py-3')}>
        <p className="font-semibold">{c.title}</p>
        {c.focus === 'guests' && (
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

type Form = {
  title: string
  description: string
  startsAt: string
  endsAt: string
  focus: ChallengeFocus
}

const toForm = (c: AdminChallenge | null): Form => ({
  title: c?.title ?? '',
  description: c?.description ?? '',
  startsAt: toLocalInput(c?.startsAt ?? null),
  endsAt: toLocalInput(c?.endsAt ?? null),
  focus: c?.focus ?? 'tracks',
})

function ChallengePanel({
  open,
  challenge,
  now,
  onClose,
  onSaved,
}: {
  open: boolean
  challenge: AdminChallenge | null
  now: number
  onClose: () => void
  onSaved: () => void
}) {
  const first = useRef<HTMLInputElement>(null)
  const descriptionId = useId()
  const [form, setForm] = useState<Form>(() => toForm(challenge))
  const [errors, setErrors] = useState<Partial<Record<ChallengeInputField, string>>>({})
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<ChallengeError | null>(null)
  // Nouveau défi visé : le formulaire repart de ses valeurs (mise à jour pendant le rendu).
  const [shown, setShown] = useState({ open, challenge })
  if (shown.open !== open || shown.challenge !== challenge) {
    setShown({ open, challenge })
    setForm(toForm(challenge))
    setErrors({})
    setFailure(null)
  }

  const status = challenge ? statusOf(challenge, now) : 'draft'
  const datesLocked = status === 'active'

  const set = (key: keyof Form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return
    const input = {
      id: challenge?.id ?? null,
      title: form.title,
      description: form.description,
      startsAt: fromLocalInput(form.startsAt),
      endsAt: fromLocalInput(form.endsAt),
      focus: form.focus,
    }
    const issues = challengeInputIssues(input, { forPublish: status !== 'draft' })
    const found: Partial<Record<ChallengeInputField, string>> = {}
    for (const [field, issue] of Object.entries(issues))
      found[field as ChallengeInputField] = t.issues[issue]
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setPending(true)
    setFailure(null)
    const result = await saveChallenge(input)
    setPending(false)
    if (!result.ok) {
      const { field } = result.error
      if (field && result.error.failure === 'invalid') {
        setErrors({ [field]: t.failure.invalid })
      } else setFailure(result.error)
      return
    }
    onClose()
    onSaved()
  }

  const descriptionError = errors.description
  return (
    <Dialog
      open={open}
      side
      onClose={onClose}
      title={challenge ? t.form.editTitle : t.form.createTitle}
      closeLabel={a.close}
      initialFocus={first}
      footer={
        <>
          <Button
            size="compact"
            className="min-w-[11.25rem]"
            loading={pending}
            loadingLabel={t.form.saving}
            onClick={() => void save()}
          >
            {a.save}
          </Button>
          <Button variant="secondary" size="compact" className="min-w-[7.5rem]" onClick={onClose}>
            {a.cancel}
          </Button>
        </>
      }
    >
      <form noValidate onSubmit={(e) => void save(e)} className="grid grid-cols-2 gap-4">
        <Field
          ref={first}
          label={`${t.form.title} *`}
          help={t.form.titleHelp}
          maxLength={CHALLENGE_TITLE_MAX}
          showCount
          className="col-span-2"
          value={form.title}
          onChange={(e) => set('title', e.target.value)}
          {...(errors.title ? { error: errors.title } : {})}
        />
        <div className="col-span-2 flex flex-col gap-2">
          <label htmlFor={descriptionId} className="font-semibold">
            {`${t.form.description} *`}
          </label>
          <textarea
            id={descriptionId}
            rows={4}
            maxLength={CHALLENGE_DESCRIPTION_MAX}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            aria-invalid={descriptionError ? true : undefined}
            aria-describedby={`${descriptionId}-aide${descriptionError ? ` ${descriptionId}-erreur` : ''}`}
            className={cx(
              'w-full rounded-control border bg-concrete px-4 py-3 text-body text-paper',
              descriptionError ? 'border-warning' : 'border-concrete focus:border-paper',
            )}
          />
          {descriptionError && (
            <p id={`${descriptionId}-erreur`} className="text-caption font-semibold text-warning">
              {descriptionError}
            </p>
          )}
          <p id={`${descriptionId}-aide`} className="text-caption text-muted">
            {t.form.descriptionHelp} {form.description.length} / {CHALLENGE_DESCRIPTION_MAX}
          </p>
        </div>
        <Field
          label={t.form.startsAt}
          type="datetime-local"
          help={t.form.timeZone}
          disabled={datesLocked}
          value={form.startsAt}
          onChange={(e) => set('startsAt', e.target.value)}
          {...(errors.startsAt ? { error: errors.startsAt } : {})}
        />
        <Field
          label={t.form.endsAt}
          type="datetime-local"
          help={t.form.timeZone}
          disabled={datesLocked}
          value={form.endsAt}
          onChange={(e) => set('endsAt', e.target.value)}
          {...(errors.endsAt ? { error: errors.endsAt } : {})}
        />
        <fieldset
          className="col-span-2"
          disabled={datesLocked}
          aria-describedby={`${descriptionId}-sujet${errors.focus ? ` ${descriptionId}-sujet-erreur` : ''}`}
        >
          <legend className="font-semibold">{t.form.focus}</legend>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
            {(['tracks', 'guests'] as const).map((value) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="radio"
                  name="sujet-du-defi"
                  value={value}
                  checked={form.focus === value}
                  onChange={() => set('focus', value)}
                  className="size-5 accent-signal"
                />
                {t.form.focusOptions[value]}
              </label>
            ))}
          </div>
          {errors.focus && (
            <p
              id={`${descriptionId}-sujet-erreur`}
              className="text-caption font-semibold text-warning"
            >
              {errors.focus}
            </p>
          )}
          <p id={`${descriptionId}-sujet`} className="mt-1 text-caption text-muted">
            {t.form.focusHelp}
          </p>
        </fieldset>
        <p className="col-span-2 text-[0.8125rem] text-muted">
          {datesLocked ? t.form.activeLocked : status === 'draft' ? t.form.draftNote : null}
        </p>
        {failure && <ChallengeFailure error={failure} className="col-span-2" />}
        <button type="submit" hidden />
      </form>
    </Dialog>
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
