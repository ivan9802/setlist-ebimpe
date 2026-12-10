// Défis quotidiens (ADR-010, maquettes 21 et 22) : liste avec état, période et set-lists reçues,
// création et modification dans un panneau, publication, clôture et annulation avec confirmation.
// L'état affiché est recalculé chaque minute (challengeStatusAt) : un défi bascule à l'heure dite
// sans recharger. Heures d'Abidjan (GMT) = heures de la base, comme l'écran Campagne.
// Sprint 3 des votes (ADR-013 à ADR-016) : type et série, options d'un vote tirées du catalogue
// (figées à la publication), participations d'un vote avec exclusion journalisée et export CSV.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { ChallengeStatus } from '../../../shared/admin-contracts.ts'
import {
  CHALLENGE_KINDS,
  type ChallengeFocus,
  type ChallengeKind,
} from '../../../shared/api-types.ts'
import {
  OPTION_RULES,
  challengeInputIssues,
  challengeStatusAt,
  optionsIssue,
} from '../../../shared/challenges.ts'
import {
  CHALLENGE_DESCRIPTION_MAX,
  CHALLENGE_TITLE_MAX,
  ENTRANCE_SONG_OPTIONS_MAX,
} from '../../../shared/constants.ts'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { listGuests, listTracks } from '../../features/admin/catalog.ts'
import {
  availableActions,
  excludeResponse,
  listChallenges,
  listResponses,
  responsesCsvRows,
  saveChallenge,
  setChallengeOptions,
  transitionChallenge,
  type AdminChallenge,
  type AdminChallengeResponse,
  type ChallengeError,
  type ChallengeErrorField,
  type ChallengeTransition,
  responseOptionIds,
} from '../../features/admin/challenges.ts'
import type { AdminFailure } from '../../features/admin/data.ts'
import { download, toCsv } from '../../features/admin/exportCsv.ts'
import { cx } from '../../lib/cx.ts'
import { formatNumber } from '../../lib/format.ts'
import { fromLocalInput, toLocalInput } from './CampaignPage.tsx'
import { a } from './messages.fr.ts'
import {
  FailureBanner,
  LINK_BUTTON,
  PageHeader,
  SelectField,
  TABLE,
  TD,
  TH,
  dateTime,
} from './ui.tsx'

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
  const [responsesOf, setResponsesOf] = useState<AdminChallenge | null>(null)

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
}: {
  challenge: AdminChallenge
  status: ChallengeStatus
  onEdit: () => void
  onTransition: (transition: ChallengeTransition) => void
  onResponses: () => void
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

type Form = {
  title: string
  description: string
  startsAt: string
  endsAt: string
  focus: ChallengeFocus
  kind: ChallengeKind
  seriesKey: string
  /** Guests (duel) ou morceaux (chanson d'entrée), dans l'ordre. */
  optionIds: number[]
}

const toForm = (c: AdminChallenge | null): Form => ({
  kind: c?.kind ?? 'setlist',
  seriesKey: c?.seriesKey && c.seriesKey !== (c.kind ?? 'setlist') ? c.seriesKey : '',
  optionIds: (c?.options ?? []).map((o) => o.guestId ?? o.trackId ?? 0),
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
  const [errors, setErrors] = useState<Partial<Record<ChallengeErrorField, string>>>({})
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
  // ADR-015 : type, série et options ne changent plus après la publication.
  const kindLocked = status !== 'draft'

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key === 'optionIds' ? 'options' : key]: undefined }))
  }
  const target = OPTION_RULES[form.kind].target
  // Un guest pas encore choisi (0) n'est pas une option.
  const chosen = form.optionIds.filter((id) => id > 0)
  const options = chosen.map((id) =>
    target === 'guest' ? { guestId: id, trackId: null } : { guestId: null, trackId: id },
  )

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return
    const input = {
      id: challenge?.id ?? null,
      title: form.title,
      description: form.description,
      startsAt: fromLocalInput(form.startsAt),
      endsAt: fromLocalInput(form.endsAt),
      focus: form.kind === 'setlist' ? form.focus : 'tracks',
      kind: form.kind,
      ...(form.kind !== 'setlist' && form.seriesKey.trim() ? { seriesKey: form.seriesKey } : {}),
    }
    const issues = challengeInputIssues(input, { forPublish: status !== 'draft' })
    const found: Partial<Record<ChallengeErrorField, string>> = {}
    for (const [field, issue] of Object.entries(issues))
      found[field as ChallengeErrorField] = t.issues[issue]
    // Un brouillon peut garder des options incomplètes ; la publication les exige (ADR-015).
    const optionIssue = target ? optionsIssue(form.kind, options) : null
    if (!kindLocked && optionIssue && optionIssue !== 'too_few') found.options = t.failure.options
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setPending(true)
    setFailure(null)
    let result = await saveChallenge(input)
    if (result.ok && target && result.value.state === 'draft') {
      const id = result.value.id
      result = await setChallengeOptions(
        id,
        chosen.map((x) => (target === 'guest' ? { guestId: x } : { trackId: x })),
      )
    }
    setPending(false)
    if (!result.ok) {
      const { field } = result.error
      if (field === 'options') {
        setErrors({ options: t.failure.options })
      } else if (field && result.error.failure === 'invalid') {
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
          disabled={kindLocked}
          aria-describedby={`${descriptionId}-type`}
        >
          <legend className="font-semibold">{t.form.kind}</legend>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
            {CHALLENGE_KINDS.map((value) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="radio"
                  name="type-du-defi"
                  value={value}
                  checked={form.kind === value}
                  onChange={() => {
                    set('kind', value)
                    set('optionIds', [])
                  }}
                  className="size-5 accent-signal"
                />
                {t.kinds[value]}
              </label>
            ))}
          </div>
          <p id={`${descriptionId}-type`} className="mt-1 text-caption text-muted">
            {t.form.kindHelp}
          </p>
        </fieldset>
        {form.kind !== 'setlist' && (
          <Field
            label={t.form.seriesKey}
            help={t.form.seriesKeyHelp}
            maxLength={40}
            className="col-span-2"
            disabled={kindLocked}
            value={form.seriesKey}
            onChange={(e) => set('seriesKey', e.target.value.toLowerCase())}
            {...(errors.seriesKey ? { error: errors.seriesKey } : {})}
          />
        )}
        {target && (
          <OptionsPicker
            key={form.kind}
            kind={form.kind}
            locked={kindLocked}
            ids={form.optionIds}
            labels={challenge?.options ?? []}
            error={errors.options}
            onChange={(ids) => set('optionIds', ids)}
          />
        )}
        {form.kind === 'setlist' && (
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
        )}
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

/** Choix des options d'un vote dans le catalogue admin : 2 guests, ou 2 à 20 morceaux. */
function OptionsPicker({
  kind,
  locked,
  ids,
  labels,
  error,
  onChange,
}: {
  kind: ChallengeKind
  locked: boolean
  ids: number[]
  labels: readonly { guestId: number | null; trackId: number | null; label: string }[]
  error: string | undefined
  onChange: (ids: number[]) => void
}) {
  const errorId = useId()
  const [items, setItems] = useState<{ id: number; label: string }[] | null>(null)
  const [query, setQuery] = useState('')
  const duel = kind === 'guest_duel'

  useEffect(() => {
    if (locked) return
    let active = true
    void (duel ? listGuests() : listTracks()).then((result) => {
      if (!active || !result.ok) return
      const rows = result.value as {
        id: number
        isActive: boolean
        name?: string
        title?: string
      }[]
      setItems(
        rows.filter((r) => r.isActive).map((r) => ({ id: r.id, label: r.name ?? r.title ?? '' })),
      )
    })
    return () => {
      active = false
    }
  }, [duel, locked])

  if (locked)
    return (
      <div className="col-span-2">
        <p className="font-semibold">{t.form.options}</p>
        <ol className="mt-2 list-decimal pl-6 text-[0.9375rem]">
          {labels.map((o) => (
            <li key={o.guestId ?? o.trackId}>{o.label}</li>
          ))}
        </ol>
        <p className="mt-1 text-caption text-muted">{t.form.optionsLocked}</p>
      </div>
    )

  const errorLine = error && (
    <p id={errorId} className="text-caption font-semibold text-warning">
      {error}
    </p>
  )
  if (!items)
    return (
      <p role="status" className="col-span-2 text-muted">
        {t.form.catalogLoading}
      </p>
    )

  if (duel)
    return (
      <fieldset className="col-span-2" aria-describedby={error ? errorId : undefined}>
        <legend className="font-semibold">{t.form.options}</legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          {[0, 1].map((slot) => (
            <SelectField
              key={slot}
              label={t.form.duelSlot(slot + 1)}
              value={ids[slot] || ''}
              onChange={(e) => {
                const next = [ids[0] ?? 0, ids[1] ?? 0]
                next[slot] = Number(e.target.value)
                onChange(next.filter((x, i) => x > 0 || i < slot))
              }}
            >
              <option value="">{t.form.duelNone}</option>
              {items.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </SelectField>
          ))}
        </div>
        {errorLine}
        <p className="mt-1 text-caption text-muted">{t.form.duelHelp}</p>
      </fieldset>
    )

  const shown = items.filter(
    (x) => ids.includes(x.id) || x.label.toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <fieldset className="col-span-2" aria-describedby={error ? errorId : undefined}>
      <legend className="font-semibold">{t.form.options}</legend>
      <Field
        label={t.form.songSearch}
        type="search"
        className="mt-2"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p className="mt-2 text-caption text-muted" aria-live="polite">
        {t.form.songCount(ids.length)}
      </p>
      <ul className="mt-2 max-h-64 overflow-y-auto rounded-control border border-concrete p-2">
        {shown.map((track) => {
          const checked = ids.includes(track.id)
          return (
            <li key={track.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!checked && ids.length >= ENTRANCE_SONG_OPTIONS_MAX}
                  onChange={() =>
                    onChange(checked ? ids.filter((x) => x !== track.id) : [...ids, track.id])
                  }
                  className="size-5 accent-signal"
                />
                {track.label}
              </label>
            </li>
          )
        })}
      </ul>
      {errorLine}
      <p className="mt-1 text-caption text-muted">{t.form.songHelp}</p>
    </fieldset>
  )
}

/** Participations d'un vote : liste, exclusion avec motif, export CSV (admin_list_responses). */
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
