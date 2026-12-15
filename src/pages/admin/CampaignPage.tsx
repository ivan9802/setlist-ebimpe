// Campagne (maquette A7, RG-CAM-01, UC-17) : état calculé comme par la base, paramètres, ouverture
// et clôture manuelles avec confirmation. Les heures sont celles d'Abidjan (GMT, sans heure d'été),
// qui sont aussi celles de la base : aucune conversion n'est nécessaire.
import { MAX_GUESTS, MAX_TRACKS, MIN_TRACKS } from '../../../shared/constants.ts'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { Field } from '../../components/ui/Field.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import {
  campaignState,
  manualPatch,
  updateCampaign,
  type AdminFailure,
  type Campaign,
  type CampaignPatch,
  type CampaignState,
} from '../../features/admin/data.ts'
import { cx } from '../../lib/cx.ts'
import { formatDate, formatTime } from '../../lib/format.ts'
import { a } from './messages.fr.ts'
import { FailureBanner, PageHeader, useAdminCampaign } from './ui.tsx'

const t = a.campaign
const NOTICE_PATTERN = /^\d{1,3}(\.\d{1,3}){0,2}$/

/** ISO (UTC) → valeur d'un champ datetime-local, à l'heure d'Abidjan (= UTC). */
export const toLocalInput = (iso: string | null) =>
  iso ? new Date(iso).toISOString().slice(0, 16) : ''
/** Valeur d'un champ datetime-local → ISO, ou null si vide. */
export const fromLocalInput = (value: string) =>
  value ? new Date(`${value}:00Z`).toISOString() : null

type Form = {
  campaignName: string
  eventLabel: string
  eventDate: string
  noticeVersion: string
  opensAt: string
  closesAt: string
  maxTracks: string
  maxGuests: string
}

type Errors = Partial<Record<keyof Form, string>>

const toForm = (c: Campaign): Form => ({
  campaignName: c.campaignName,
  eventLabel: c.eventLabel,
  eventDate: c.eventDate ?? '',
  noticeVersion: c.noticeVersion,
  opensAt: toLocalInput(c.opensAt),
  closesAt: toLocalInput(c.closesAt),
  maxTracks: String(c.maxTracks),
  maxGuests: String(c.maxGuests),
})

/** Contrôles de la maquette, alignés sur les contraintes de campaign_settings. */
export function validate(form: Form): { errors: Errors; patch: CampaignPatch | null } {
  const errors: Errors = {}
  const name = form.campaignName.trim()
  const label = form.eventLabel.trim()
  if (!name) errors.campaignName = t.invalid.required
  if (!label) errors.eventLabel = t.invalid.required
  if (!NOTICE_PATTERN.test(form.noticeVersion.trim())) errors.noticeVersion = t.invalid.notice
  const tracks = Number(form.maxTracks)
  const guests = Number(form.maxGuests)
  if (!Number.isInteger(tracks) || tracks < MIN_TRACKS || tracks > MAX_TRACKS)
    errors.maxTracks = t.invalid.range(MIN_TRACKS, MAX_TRACKS)
  if (!Number.isInteger(guests) || guests < 0 || guests > MAX_GUESTS)
    errors.maxGuests = t.invalid.range(0, MAX_GUESTS)
  const opensAt = fromLocalInput(form.opensAt)
  const closesAt = fromLocalInput(form.closesAt)
  if (opensAt && closesAt && Date.parse(closesAt) <= Date.parse(opensAt))
    errors.closesAt = t.invalid.order
  if (Object.keys(errors).length > 0) return { errors, patch: null }
  return {
    errors,
    patch: {
      campaignName: name,
      eventLabel: label,
      eventDate: form.eventDate || null,
      noticeVersion: form.noticeVersion.trim(),
      opensAt,
      closesAt,
      maxTracks: tracks,
      maxGuests: guests,
    },
  }
}

const at = (iso: string) => [formatDate(iso), formatTime(iso)] as const

function stateLine(c: Campaign, state: CampaignState): string {
  const parts: string[] = []
  if (state === 'open' && c.opensAt) parts.push(t.since(...at(c.opensAt)))
  if (state === 'scheduled' && c.opensAt) parts.push(t.opensOn(...at(c.opensAt)))
  if (state === 'ended' && c.closesAt) parts.push(t.endedOn(...at(c.closesAt)))
  if (state === 'closed') parts.push(t.closedManual)
  if ((state === 'open' || state === 'scheduled') && c.closesAt)
    parts.push(t.closesOn(...at(c.closesAt)))
  return parts.join(' · ')
}

const STATE_TONE: Record<CampaignState, string> = {
  open: 'border-success text-success',
  scheduled: 'border-warning text-warning',
  ended: 'border-concrete text-paper',
  closed: 'border-concrete text-paper',
}

export function CampaignPage() {
  const { campaign, failure, reload, replace } = useAdminCampaign()
  return (
    <>
      <PageHeader title={t.title} />
      {failure && !campaign && (
        <FailureBanner failure={failure} onRetry={reload} className="mt-6" />
      )}
      {!campaign && !failure && (
        <p role="status" className="mt-6 text-muted">
          {a.loading}
        </p>
      )}
      {campaign && (
        <CampaignEditor key={campaign.updatedAt} campaign={campaign} onSaved={replace} />
      )}
    </>
  )
}

function CampaignEditor({
  campaign,
  onSaved,
}: {
  campaign: Campaign
  onSaved: (c: Campaign) => void
}) {
  const toast = useToast()
  const [form, setForm] = useState<Form>(() => toForm(campaign))
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // L'état programmé bascule tout seul à l'heure dite : on le recalcule chaque minute.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const state = campaignState(campaign, now)
  const live = state === 'open' || state === 'scheduled'

  const field = (key: keyof Form) => ({
    value: form[key],
    ...(errors[key] ? { error: errors[key] } : {}),
    onChange: (e: { target: { value: string } }) => {
      setForm((f) => ({ ...f, [key]: e.target.value }))
      setErrors((current) => ({ ...current, [key]: undefined }))
    },
  })

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const { errors: found, patch } = validate(form)
    setErrors(found)
    if (!patch) return
    setSaving(true)
    setFailure(null)
    const result = await updateCampaign(patch)
    setSaving(false)
    if (!result.ok) {
      setFailure(result.failure)
      return
    }
    toast.show(t.saved)
    onSaved(result.value)
  }

  return (
    <>
      <section
        aria-labelledby="etat-campagne"
        className={cx(
          'mt-6 flex flex-wrap items-center justify-between gap-6 rounded-paper border bg-stage px-6 py-6',
          STATE_TONE[state],
        )}
      >
        <div>
          <h2
            id="etat-campagne"
            className="font-display text-[3.25rem] leading-none font-black uppercase"
          >
            {t.state[state]}
          </h2>
          <p className="mt-2 text-[0.9375rem] text-muted">{stateLine(campaign, state)}</p>
        </div>
        <Button
          variant="secondary"
          size="compact"
          className="min-w-[14.5rem]"
          onClick={() => setConfirming(true)}
        >
          {live ? t.closeNow : t.openNow}
        </Button>
      </section>

      <form
        noValidate
        onSubmit={(e) => void save(e)}
        className="mt-8 grid max-w-[32.5rem] gap-5 md:grid-cols-2"
      >
        <Field
          label={t.fields.campaignName}
          maxLength={120}
          className="md:col-span-2"
          {...field('campaignName')}
        />
        <Field
          label={t.fields.eventLabel}
          maxLength={120}
          className="md:col-span-2"
          {...field('eventLabel')}
        />
        <Field label={t.fields.eventDate} type="date" {...field('eventDate')} />
        <Field
          label={t.fields.noticeVersion}
          inputMode="decimal"
          maxLength={11}
          {...field('noticeVersion')}
        />
        <Field
          label={t.fields.opensAt}
          type="datetime-local"
          help={t.timeZone}
          {...field('opensAt')}
        />
        <Field
          label={t.fields.closesAt}
          type="datetime-local"
          help={t.timeZone}
          {...field('closesAt')}
        />
        <Field
          label={t.fields.maxTracks}
          type="number"
          min={MIN_TRACKS}
          max={MAX_TRACKS}
          inputMode="numeric"
          {...field('maxTracks')}
        />
        <Field
          label={t.fields.maxGuests}
          type="number"
          min={0}
          max={MAX_GUESTS}
          inputMode="numeric"
          {...field('maxGuests')}
        />
        <p className="text-[0.8125rem] text-muted md:col-span-2">{t.note}</p>
        {failure && <FailureBanner failure={failure} className="md:col-span-2" />}
        <div className="md:col-span-2">
          <Button
            type="submit"
            size="compact"
            className="min-w-[11.25rem]"
            loading={saving}
            loadingLabel={t.saving}
          >
            {a.save}
          </Button>
        </div>
      </form>

      <ManualDialog
        open={confirming}
        closing={live}
        campaign={campaign}
        onClose={() => setConfirming(false)}
        onDone={(next) => {
          toast.show(live ? t.closed_toast : t.opened_toast)
          onSaved(next)
        }}
      />
    </>
  )
}

function ManualDialog({
  open,
  closing,
  campaign,
  onClose,
  onDone,
}: {
  open: boolean
  closing: boolean
  campaign: Campaign
  onClose: () => void
  onDone: (campaign: Campaign) => void
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<AdminFailure | null>(null)

  const confirm = async () => {
    if (pending) return
    setPending(true)
    setFailure(null)
    const result = await updateCampaign(manualPatch(campaign, !closing, Date.now()))
    setPending(false)
    if (!result.ok) {
      setFailure(result.failure)
      return
    }
    onClose()
    onDone(result.value)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={closing ? t.closeTitle : t.openTitle}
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
            onClick={() => void confirm()}
          >
            {closing ? t.close : t.open}
          </Button>
        </>
      }
    >
      <p className="text-[0.9375rem] text-muted">{closing ? t.closeText : t.openText}</p>
      {failure && <FailureBanner failure={failure} className="mt-4" />}
    </Dialog>
  )
}
