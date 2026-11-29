// Briques communes aux écrans d'administration (maquettes A5 à A7) : titre et pastille de campagne,
// bandeau d'échec.
import { createContext, use } from 'react'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button } from '../../components/ui/Button.tsx'
import type { AdminFailure, Campaign, CampaignState } from '../../features/admin/data.ts'
import { useAdminAuth } from '../../features/admin/useAdminAuth.tsx'
import { cx } from '../../lib/cx.ts'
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
export function PageHeader({ title }: { title: string }) {
  return (
    <header className="flex flex-wrap items-center gap-x-10 gap-y-4 xl:grid xl:grid-cols-[36.5rem_auto] xl:justify-start">
      <h1 className="font-display text-[3.25rem] leading-none font-black uppercase">{title}</h1>
      <CampaignPill />
    </header>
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
