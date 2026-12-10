// Constructeur de défis en étapes (ADR-017, maquettes moteur §1 à §5) : informations, catalogue,
// règle, aperçu. Remplace le panneau unique du sprint 3 des votes. Un défi de set-list n'a que
// l'étape des informations. Les règles de base sont vérifiées ici pour arrêter l'admin à la bonne
// étape ; admin_save_challenge et admin_publish_challenge restent la référence.
import { useId, useRef, useState, type FormEvent } from 'react'
import type { ChallengeKind } from '../../../../shared/api-types.ts'
import { OPTION_RULES, challengeStatusAt } from '../../../../shared/challenges.ts'
import {
  CHALLENGE_DESCRIPTION_MAX,
  CHALLENGE_TITLE_MAX,
  POLL_OPTIONS_MAX,
} from '../../../../shared/constants.ts'
import { Banner } from '../../../components/ui/Banner.tsx'
import { Button } from '../../../components/ui/Button.tsx'
import { Dialog } from '../../../components/ui/Dialog.tsx'
import { Field } from '../../../components/ui/Field.tsx'
import {
  saveChallenge,
  setChallengeOptions,
  transitionChallenge,
  type AdminChallenge,
  type ChallengeError,
  type ChallengeErrorField,
} from '../../../features/admin/challenges.ts'
import type { AdminFailure } from '../../../features/admin/data.ts'
import { VoteOptions } from '../../../features/votes/VoteOptions.tsx'
import { cx } from '../../../lib/cx.ts'
import { t as fan } from '../../../lib/messages.fr.ts'
import { a } from '../messages.fr.ts'
import { fromLocalInput } from '../CampaignPage.tsx'
import { FailureBanner, dateTime } from '../ui.tsx'
import { CatalogStep, previewOptions, useCatalog, type CatalogState } from './CatalogStep.tsx'
import {
  boundsOf,
  builderIssues,
  firstInvalidStep,
  inputOf,
  isLegacyVote,
  picksOf,
  stepsOf,
  toBuilderForm,
  type BuilderForm,
  type BuilderIssues,
  type BuilderStep,
} from './form.ts'

const t = a.challenges
const b = t.builder

/** Échec d'une procédure : message propre aux défis, sinon bandeau commun (session, réseau…). */
export function ChallengeFailure({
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

type Errors = Partial<Record<ChallengeErrorField, string>>

/** Messages d'erreur des étapes, champ par champ. */
function errorsOf(issues: BuilderIssues): Errors {
  const found: Errors = {}
  for (const [field, issue] of Object.entries(issues.infos))
    found[field as ChallengeErrorField] = t.issues[issue]
  if (issues.catalog) found.options = t.failure.options
  if (issues.rule)
    found[issues.rule === 'min_invalid' ? 'minSelections' : 'maxSelections'] =
      b.ruleIssues[issues.rule]
  return found
}

/** Étape où corriger un champ refusé par la base. */
const STEP_OF: Partial<Record<ChallengeErrorField, BuilderStep>> = {
  options: 'catalog',
  answerSource: 'catalog',
  minSelections: 'rule',
  maxSelections: 'rule',
}

/** Types proposés : question et set-list ; un défi d'avant le moteur garde le sien (DEF-19). */
const kindsFor = (current: ChallengeKind): ChallengeKind[] =>
  isLegacyVote(current) ? [current] : ['poll', 'setlist']

export function ChallengeBuilder({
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
  onSaved: (message: string) => void
}) {
  const first = useRef<HTMLInputElement>(null)
  const uid = useId()
  const [form, setForm] = useState<BuilderForm>(() => toBuilderForm(challenge))
  const [step, setStep] = useState<BuilderStep>('infos')
  const [errors, setErrors] = useState<Errors>({})
  const [pending, setPending] = useState<'save' | 'publish' | null>(null)
  const [failure, setFailure] = useState<ChallengeError | null>(null)
  // Brouillon créé avant un échec de publication : le prochain envoi le modifie, sans doublon.
  const [savedId, setSavedId] = useState<number | null>(null)

  const status = challenge ? challengeStatusAt(challenge, new Date(now)) : 'draft'
  const datesLocked = status === 'active'
  // ADR-015 et ADR-017 : type, série, source, options et règle sont figés à la publication.
  const locked = status !== 'draft'

  // Nouveau défi visé : le formulaire repart de ses valeurs (mise à jour pendant le rendu). Un
  // défi publié s'ouvre sur son aperçu (maquettes moteur §5).
  const [shown, setShown] = useState({ open, challenge })
  if (shown.open !== open || shown.challenge !== challenge) {
    setShown({ open, challenge })
    const next = toBuilderForm(challenge)
    setForm(next)
    setStep(locked && next.kind !== 'setlist' ? 'preview' : 'infos')
    setErrors({})
    setFailure(null)
    setSavedId(null)
  }

  const vote = form.kind !== 'setlist'
  const legacy = isLegacyVote(form.kind)
  const steps = stepsOf(form.kind)
  const index = steps.indexOf(step)
  const loaded = useCatalog(form.source, open && vote && !locked)
  // Défi publié : ses options suffisent, sans relire le catalogue.
  const catalog: CatalogState = locked
    ? {
        status: 'ready',
        items: (challenge?.options ?? []).map((o) => ({
          id: o.guestId ?? o.trackId ?? 0,
          label: o.label,
          detail: null,
          isActive: true,
        })),
      }
    : loaded
  const items = catalog.status === 'ready' ? catalog.items : []
  const ids = picksOf(form)
  const { min, max } = boundsOf(form)
  const maxOptions = OPTION_RULES[form.kind].max || POLL_OPTIONS_MAX

  const set = <K extends keyof BuilderForm>(key: K, value: BuilderForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors({})
  }

  const goTo = (next: BuilderStep) => {
    setStep(next)
    requestAnimationFrame(() => document.getElementById(`${uid}-etape`)?.focus())
  }

  // « Suivant » vérifie l'étape avec les règles d'un brouillon.
  const next = () => {
    const found = errorsOf(builderIssues(form, { publish: status !== 'draft' }))
    const blocking = Object.keys(found).filter(
      (field) => (STEP_OF[field as ChallengeErrorField] ?? 'infos') === step,
    )
    if (blocking.length > 0) {
      setErrors(found)
      return
    }
    const following = steps[index + 1]
    if (following) goTo(following)
  }

  const submit = async (publish: boolean, e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return
    const issues = builderIssues(form, { publish: publish || status !== 'draft' })
    const found = errorsOf(issues)
    setErrors(found)
    const invalid = firstInvalidStep(issues)
    if (invalid) {
      if (invalid !== step) goTo(invalid)
      return
    }
    setPending(publish ? 'publish' : 'save')
    setFailure(null)
    let result = await saveChallenge(inputOf(form, challenge?.id ?? savedId))
    if (result.ok) setSavedId(result.value.id)
    if (result.ok && vote && result.value.state === 'draft') {
      const id = result.value.id
      result = await setChallengeOptions(
        id,
        ids.map((x) => (form.source === 'guests' ? { guestId: x } : { trackId: x })),
      )
    }
    if (result.ok && publish) result = await transitionChallenge(result.value.id, 'publish')
    setPending(null)
    if (!result.ok) {
      const { field, failure: code } = result.error
      if (field && (code === 'options' || code === 'invalid')) {
        // À la publication, un maximum au-dessus du nombre d'options revient en « options ».
        const message =
          code === 'invalid'
            ? t.failure.invalid
            : field === 'maxSelections'
              ? b.ruleIssues.max_over_options
              : t.failure.options
        setErrors({ [field]: message })
        goTo(STEP_OF[field] ?? 'infos')
      } else setFailure(result.error)
      return
    }
    onClose()
    onSaved(publish ? b.published : t.form.saved)
  }

  const descriptionError = errors.description
  const ruleError = errors.minSelections ?? errors.maxSelections
  const canPublish = status === 'draft' && (step === 'preview' || !vote)
  const startsLater = form.startsAt !== '' && Date.parse(fromLocalInput(form.startsAt) ?? '') > now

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
          {index > 0 && (
            <Button
              variant="secondary"
              size="compact"
              onClick={() => goTo(steps[index - 1] ?? 'infos')}
            >
              {b.previous}
            </Button>
          )}
          <Button
            variant={index < steps.length - 1 || canPublish ? 'secondary' : 'primary'}
            size="compact"
            loading={pending === 'save'}
            loadingLabel={t.form.saving}
            onClick={() => void submit(false)}
          >
            {status === 'draft' ? b.saveDraft : a.save}
          </Button>
          {index < steps.length - 1 && (
            <Button size="compact" onClick={next}>
              {b.next}
            </Button>
          )}
          {canPublish && index === steps.length - 1 && (
            <Button
              size="compact"
              loading={pending === 'publish'}
              loadingLabel={t.form.saving}
              onClick={() => void submit(true)}
            >
              {startsLater ? b.schedule : b.publish}
            </Button>
          )}
        </>
      }
    >
      {steps.length > 1 && (
        <nav aria-label={b.stepsLabel}>
          <ol className="mb-5 flex flex-wrap gap-2">
            {steps.map((s, i) => (
              <li key={s}>
                <button
                  type="button"
                  aria-current={s === step ? 'step' : undefined}
                  onClick={() => goTo(s)}
                  className={cx(
                    'min-h-11 rounded-full border px-3 text-[0.8125rem] font-semibold',
                    s === step ? 'border-signal text-paper' : 'border-concrete text-muted',
                  )}
                >
                  {i + 1}. {b.steps[s]}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <form noValidate onSubmit={(e) => void submit(false, e)}>
        <h3 id={`${uid}-etape`} tabIndex={-1} className="sr-only">
          {b.steps[step]}
        </h3>

        {step === 'infos' && (
          <div className="grid grid-cols-2 gap-4">
            <fieldset className="col-span-2" disabled={locked}>
              <legend className="font-semibold">{t.form.kind}</legend>
              <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
                {kindsFor(form.kind).map((value) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="radio"
                      name="type-du-defi"
                      value={value}
                      checked={form.kind === value}
                      onChange={() => set('kind', value)}
                      className="size-5 accent-signal"
                    />
                    {t.kinds[value]}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-caption text-muted">{b.kindHelp}</p>
            </fieldset>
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
              <label htmlFor={`${uid}-consigne`} className="font-semibold">
                {`${vote ? b.question : t.form.description} *`}
              </label>
              <textarea
                id={`${uid}-consigne`}
                rows={4}
                maxLength={CHALLENGE_DESCRIPTION_MAX}
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                aria-invalid={descriptionError ? true : undefined}
                aria-describedby={`${uid}-consigne-aide${descriptionError ? ` ${uid}-consigne-erreur` : ''}`}
                className={cx(
                  'w-full rounded-control border bg-concrete px-4 py-3 text-body text-paper',
                  descriptionError ? 'border-warning' : 'border-concrete focus:border-paper',
                )}
              />
              {descriptionError && (
                <p
                  id={`${uid}-consigne-erreur`}
                  className="text-caption font-semibold text-warning"
                >
                  {descriptionError}
                </p>
              )}
              <p id={`${uid}-consigne-aide`} className="text-caption text-muted">
                {vote ? b.questionHelp : t.form.descriptionHelp} {form.description.length} /{' '}
                {CHALLENGE_DESCRIPTION_MAX}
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
            {vote && (
              <Field
                label={t.form.seriesKey}
                help={t.form.seriesKeyHelp}
                maxLength={40}
                className="col-span-2"
                disabled={locked}
                value={form.seriesKey}
                onChange={(e) => set('seriesKey', e.target.value.toLowerCase())}
                {...(errors.seriesKey ? { error: errors.seriesKey } : {})}
              />
            )}
            {!vote && (
              <fieldset className="col-span-2" disabled={datesLocked}>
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
                  <p className="text-caption font-semibold text-warning">{errors.focus}</p>
                )}
                <p className="mt-1 text-caption text-muted">{t.form.focusHelp}</p>
              </fieldset>
            )}
            <p className="col-span-2 text-[0.8125rem] text-muted">
              {datesLocked ? t.form.activeLocked : status === 'draft' ? t.form.draftNote : null}
            </p>
          </div>
        )}

        {step === 'catalog' && (
          <CatalogStep
            source={form.source}
            onSource={(source) => set('source', source)}
            sourceLocked={locked || legacy}
            locked={locked}
            ids={ids}
            onChange={(next) => set('picks', { ...form.picks, [form.source]: next })}
            max={maxOptions}
            catalog={catalog}
            error={errors.options ?? errors.answerSource}
            help={
              form.kind === 'guest_duel'
                ? b.duelHelp
                : form.kind === 'entrance_song'
                  ? t.form.songHelp
                  : b.optionsHelp(POLL_OPTIONS_MAX)
            }
          />
        )}

        {step === 'rule' &&
          (legacy ? (
            <p className="text-muted">{b.legacyRule}</p>
          ) : (
            <div className="flex flex-col gap-4">
              <fieldset disabled={locked}>
                <legend className="font-semibold">{b.mode}</legend>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
                  {(['single', 'multiple'] as const).map((value) => (
                    <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                      <input
                        type="radio"
                        name="mode-du-defi"
                        value={value}
                        checked={form.multiple === (value === 'multiple')}
                        onChange={() => {
                          set('multiple', value === 'multiple')
                          // Passer en choix multiple propose 2 réponses au moins.
                          if (value === 'multiple' && Number(form.max) < 2) set('max', '2')
                        }}
                        className="size-5 accent-signal"
                      />
                      {b.modes[value]}
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.multiple && (
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    label={b.min}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={POLL_OPTIONS_MAX}
                    disabled={locked}
                    value={form.min}
                    onChange={(e) => set('min', e.target.value)}
                    {...(errors.minSelections ? { error: errors.minSelections } : {})}
                  />
                  <Field
                    label={b.max}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={POLL_OPTIONS_MAX}
                    disabled={locked}
                    value={form.max}
                    onChange={(e) => set('max', e.target.value)}
                    {...(errors.maxSelections ? { error: errors.maxSelections } : {})}
                  />
                  <p className="col-span-2 text-caption text-muted">{b.boundsHelp}</p>
                </div>
              )}
              {!ruleError && (
                <p>
                  <span className="font-semibold">{b.ruleShown} : </span>«&nbsp;
                  {fan.vote.rule(min, max)}&nbsp;»
                </p>
              )}
            </div>
          ))}

        {step === 'preview' && (
          <div className="flex flex-wrap gap-6">
            <section aria-label={b.previewLabel} className="w-[360px] max-w-full">
              <p className="mb-2 text-caption text-muted">{b.previewNote}</p>
              <div className="rounded-paper border border-paper/20 bg-ink p-4">
                <p className="text-[0.75rem] font-semibold tracking-[0.08em] text-signal uppercase">
                  {fan.vote.kind[form.kind as Exclude<ChallengeKind, 'setlist'>]}
                </p>
                <p className="mt-1 font-display text-[1.5rem] leading-tight font-black uppercase">
                  {form.title}
                </p>
                <p className="mt-2 text-[0.9375rem]">{form.description}</p>
                <div className="mt-4">
                  <Preview
                    key={`${form.source}:${ids.join(',')}:${min}:${max}`}
                    options={previewOptions(ids, items, form.source)}
                    min={min}
                    max={max}
                    duel={form.kind === 'guest_duel'}
                  />
                </div>
              </div>
            </section>
            <section aria-labelledby={`${uid}-recap`} className="min-w-[14rem] flex-1">
              <h4 id={`${uid}-recap`} className="font-semibold">
                {b.summaryTitle}
              </h4>
              <ul className="mt-2 flex flex-col gap-1 text-[0.9375rem]">
                <li>{b.summarySource(b.sources[form.source], fan.vote.rule(min, max))}</li>
                <li>{b.summaryOptions(ids.length)}</li>
                {form.startsAt && form.endsAt && (
                  <li>
                    {t.period(
                      dateTime(fromLocalInput(form.startsAt) ?? ''),
                      dateTime(fromLocalInput(form.endsAt) ?? ''),
                    )}
                  </li>
                )}
              </ul>
              {locked && <p className="mt-3 text-caption text-muted">{b.lockedNote}</p>}
              {Object.keys(errors).length > 0 && (
                <p role="alert" className="mt-3 text-caption font-semibold text-warning">
                  {b.stepError}
                </p>
              )}
            </section>
          </div>
        )}

        {failure && <ChallengeFailure error={failure} className="mt-4" />}
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}

/** Le formulaire du fan, sans envoi : l'admin peut cocher pour essayer. */
function Preview({
  options,
  min,
  max,
  duel,
}: {
  options: ReturnType<typeof previewOptions>
  min: number
  max: number
  duel: boolean
}) {
  const [selected, setSelected] = useState<number[]>([])
  return (
    <>
      <VoteOptions
        options={options}
        selected={selected}
        onChange={setSelected}
        min={min}
        max={max}
        duel={duel}
        name="apercu"
      />
      <Button className="mt-4 w-full" disabled aria-disabled="true">
        {a.challenges.builder.previewSubmit}
      </Button>
    </>
  )
}
