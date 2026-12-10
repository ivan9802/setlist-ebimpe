// « DÉFI DU JOUR » (ADR-010, maquette 19) : le défi en cours et son bouton « RELEVER LE DÉFI »,
// sinon le prochain, sinon le dernier terminé. Rien quand aucun défi n'a encore été publié : le
// parcours libre reste l'accueil normal. Le bouton mène au compositeur habituel ; la set-list y
// est rattachée au défi affiché (ADR-011).
import { Link } from 'react-router'
import { ButtonLink } from '../../components/ui/Button.tsx'
import {
  useChallenges,
  useChallengeView,
  type ChallengeView,
  challengeEntryPath,
} from '../../features/challenges/useChallenges.ts'
import { cx } from '../../lib/cx.ts'
import { formatDate, formatNumber, formatTime } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'

const c = t.challenge

const at = (iso: string) => [formatDate(iso), formatTime(iso)] as const

const TONE = {
  upcoming: 'border-paper/15',
  active: 'border-signal',
  completed: 'border-paper/15',
} as const

type Shown = Exclude<ChallengeView, { kind: 'none' }>

function periodLine(view: Shown): string {
  const { challenge } = view
  if (view.kind === 'upcoming') return c.opensOn(...at(challenge.startsAt))
  if (view.kind === 'active') return c.until(...at(challenge.endsAt))
  return c.endedOn(...at(challenge.endsAt))
}

export function ChallengeSection({ closed }: { closed: boolean }) {
  const { data } = useChallenges()
  const view = useChallengeView(data)
  if (view.kind === 'none') return null

  const { challenge } = view
  const count = formatNumber(challenge.participations)
  return (
    <section aria-labelledby="defi-du-jour" className="gutter-x pt-10">
      <div className={cx('max-w-xl rounded-paper border p-5', TONE[view.kind])}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
            {c.eyebrow}
          </p>
          <span
            className={cx(
              'rounded-full border px-3 py-1 text-[0.75rem] leading-none font-semibold uppercase',
              view.kind === 'active' ? 'border-signal text-signal' : 'border-paper/30 text-muted',
            )}
          >
            {c.status[view.kind]}
          </span>
        </div>
        <h2
          id="defi-du-jour"
          className="mt-3 font-display text-[1.75rem] leading-[1.05] font-black uppercase"
        >
          {challenge.title}
        </h2>
        <p className="mt-2 text-body">{challenge.description}</p>
        <p className="mt-3 text-caption text-muted">{periodLine(view)}</p>
        {/* Un compteur à 0 n'apprend rien et dessert le défi : il n'apparaît qu'à la 1re set-list. */}
        {view.kind !== 'upcoming' && challenge.participations > 0 && (
          <p className="mt-1 text-caption text-muted">
            <span aria-hidden="true">{c.count(count, challenge.participations)}</span>
            <span className="sr-only">{c.countSr(count, challenge.participations)}</span>
          </p>
        )}
        {view.kind === 'active' && !closed && (
          <ButtonLink to={challengeEntryPath(challenge)} fullWidth className="mt-4">
            {c.cta}
          </ButtonLink>
        )}
        {view.kind === 'upcoming' && !closed && (
          <p className="mt-3 text-caption text-muted">{c.upcomingNote}</p>
        )}
        {view.kind === 'completed' && (
          <ButtonLink to={`/defis/${challenge.id}`} variant="secondary" fullWidth className="mt-4">
            {c.results}
          </ButtonLink>
        )}
        {view.kind === 'active' && (
          <Link
            to={`/defis/${challenge.id}`}
            className="mt-3 inline-flex min-h-11 items-center text-[0.875rem] font-semibold underline underline-offset-4"
          >
            {c.resultsActive}
          </Link>
        )}
        <p className="mt-4 text-[0.75rem] text-muted">{c.motto}</p>
      </div>
    </section>
  )
}
