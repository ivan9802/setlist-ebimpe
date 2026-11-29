// Briques communes aux écrans d'administration (maquettes A5 à A7) : titre et pastille de campagne,
// listes déroulantes en pastille, bandeau d'échec, styles des tableaux.
import { createContext, use, useId, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button } from '../../components/ui/Button.tsx'
import type { AdminFailure, Campaign, CampaignState } from '../../features/admin/data.ts'
import { useAdminAuth } from '../../features/admin/useAdminAuth.tsx'
import { cx } from '../../lib/cx.ts'
import { formatDate, formatTime } from '../../lib/format.ts'
import { a } from './messages.fr.ts'

/** Campagne lue par la mise en page, partagée avec l'écran Campagne pour rester à jour. */
export type CampaignContextValue = {
  campaign: Campaign | null
  state: CampaignState | null
  failure: AdminFailure | null
  reload: () => void
  replace: (campaign: Campaign) => void
}

export const CampaignContext = createContext<CampaignContextValue | null>(null)

export function useAdminCampaign(): CampaignContextValue {
  const value = use(CampaignContext)
  if (!value) throw new Error('useAdminCampaign doit être utilisé dans AdminLayout.')
  return value
}

const PILL_TONE: Record<CampaignState, string> = {
  open: 'border-success text-success',
  scheduled: 'border-warning text-warning',
  ended: 'border-muted text-muted',
  closed: 'border-muted text-muted',
}

export function CampaignPill() {
  const { state } = useAdminCampaign()
  if (!state) return null
  return (
    <p
      className={cx(
        'inline-flex min-h-8 items-center gap-2 rounded-pill border px-3.5 text-[0.8125rem] font-semibold',
        PILL_TONE[state],
      )}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {a.campaignPill[state]}
    </p>
  )
}

/** Titre de l'écran, et la pastille de campagne dans sa colonne fixe (x = 880 px, maquettes A5 à A7). */
export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center gap-x-10 gap-y-4 xl:grid xl:grid-cols-[36.5rem_auto_1fr]">
      <h1 className="font-display text-[3.25rem] leading-none font-black uppercase">{title}</h1>
      <CampaignPill />
      {action && <div className="xl:justify-self-end">{action}</div>}
    </header>
  )
}

type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
  label: string
  children: ReactNode
}

/** Liste déroulante de formulaire, de la même famille que Field (libellé visible au-dessus). */
export function SelectField({ label, children, className, ...rest }: SelectFieldProps) {
  const id = useId()
  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <select
        {...rest}
        id={id}
        className="min-h-[3.125rem] w-full rounded-control border border-concrete bg-concrete px-4 text-body text-paper focus:border-paper"
      >
        {children}
      </select>
    </div>
  )
}

/** Interrupteur « Actif » (maquette A3) : une case à cocher native, rôle switch. */
export function SwitchField({
  label,
  checked,
  onChange,
  className,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  className?: string
}) {
  return (
    <label
      className={cx('flex min-h-11 cursor-pointer items-center gap-3 font-semibold', className)}
    >
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative h-7 w-[3.25rem] rounded-pill bg-concrete transition-colors peer-checked:bg-success peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus after:absolute after:top-0.5 after:left-0.5 after:size-6 after:rounded-full after:bg-paper after:transition-transform peer-checked:after:translate-x-6"
      />
      {label}
    </label>
  )
}

type PillSelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
  label: string
  children: ReactNode
}

/** Filtre en pastille (« Toutes ▾ ») : un <select> natif, libellé lu par les lecteurs d'écran. */
export function PillSelect({ label, children, className, ...rest }: PillSelectProps) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <select
          {...rest}
          id={id}
          className="min-h-10 cursor-pointer appearance-none rounded-pill border border-concrete bg-night pr-7 pl-3.5 text-[0.875rem] font-semibold text-paper hover:border-paper"
        >
          {children}
        </select>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[0.625rem]"
        >
          ▾
        </span>
      </div>
    </div>
  )
}

/** Échec d'une lecture ou d'une écriture ; une session perdue propose de se reconnecter. */
export function FailureBanner({
  failure,
  onRetry,
  className,
}: {
  failure: AdminFailure
  onRetry?: () => void
  className?: string
}) {
  const { signOut } = useAdminAuth()
  const action =
    failure === 'forbidden' ? (
      <Button
        variant="secondary"
        size="compact"
        onClick={() => void signOut()}
        className="self-start"
      >
        {a.signOut}
      </Button>
    ) : onRetry ? (
      <Button variant="secondary" size="compact" onClick={onRetry} className="self-start">
        {a.retry}
      </Button>
    ) : undefined
  return (
    <Banner blocking className={cx(className)} title={a.failure[failure]} action={action}>
      {null}
    </Banner>
  )
}

/** « 24/11/2026 21:42 », à l'heure d'Abidjan. */
export const dateTime = (iso: string) => `${formatDate(iso)} ${formatTime(iso)}`

export const TABLE = 'w-full border-collapse text-left text-[0.9375rem]'
export const TH =
  'border-b border-concrete pb-3 text-[0.75rem] font-semibold tracking-[0.08em] text-muted uppercase'
export const TD = 'h-[3.25rem] border-b border-concrete py-1 pr-4 align-middle'
export const LINK_BUTTON =
  'min-h-11 font-semibold underline underline-offset-4 decoration-muted hover:decoration-paper'
