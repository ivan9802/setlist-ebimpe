// Autres défis en cours, proposés quand celui-ci est terminé (mission phase 4B) : les votes
// ouverts, puis le défi de set-list s'il est en cours (ADR-013 : une série par type).
import { useState } from 'react'
import { challengeStatusAt } from '../../../shared/challenges.ts'
import { ButtonLink } from '../../components/ui/Button.tsx'
import { t } from '../../lib/messages.fr.ts'
import { activeVotes, challengeEntryPath, useChallenges } from './useChallenges.ts'

export function OtherChallenges({ exceptId, className }: { exceptId: number; className?: string }) {
  const { data } = useChallenges()
  // Heure d'affichage du bloc : il n'apparaît qu'une fois le défi terminé.
  const [now] = useState(() => Date.now())
  const votes = activeVotes(data, now).filter((c) => c.id !== exceptId)
  const setlist =
    data?.current &&
    data.current.id !== exceptId &&
    challengeStatusAt({ state: 'scheduled', ...data.current }, new Date(now)) === 'active'
      ? data.current
      : null
  const links = [
    ...votes.map((c) => ({ id: c.id, title: c.title, to: `/defis/${c.id}/voter` })),
    ...(setlist ? [{ id: setlist.id, title: setlist.title, to: challengeEntryPath(setlist) }] : []),
  ]

  return (
    <section aria-labelledby="autres-defis" className={className}>
      <h2
        id="autres-defis"
        className="font-display text-[1.5rem] leading-[1.05] font-black uppercase"
      >
        {t.vote.otherTitle}
      </h2>
      {links.length === 0 ? (
        <p className="mt-2 text-[0.9375rem]">{t.vote.noOther}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {links.map((link) => (
            <li key={link.id}>
              <ButtonLink to={link.to} variant="secondary" fullWidth>
                {link.title}
              </ButtonLink>
            </li>
          ))}
        </ul>
      )}
      <ButtonLink to="/defis" variant="link" className="mt-3 min-h-11 underline">
        {t.vote.allChallenges}
      </ButtonLink>
    </section>
  )
}
