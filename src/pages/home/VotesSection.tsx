// Votes en cours (ADR-013, ADR-017) : duels, chansons d'entrée et questions des Ultras ouverts, à
// côté du défi du jour. Une question rappelle sa consigne (« Choisis de 2 à 3 réponses. »).
// Chaque carte dit sa catégorie, sa fin et son nombre de participations (pas de personnes,
// ADR-016), et mène à la page de vote. Rien quand aucun vote n'est ouvert.
import { useEffect, useState } from 'react'
import { ButtonLink } from '../../components/ui/Button.tsx'
import { activeVotes, useChallenges } from '../../features/challenges/useChallenges.ts'
import { formatDate, formatNumber, formatTime } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'

const v = t.vote

export function VotesSection() {
  const { data } = useChallenges()
  const [now, setNow] = useState(() => Date.now())
  // Relue chaque minute : un vote qui se termine quitte l'accueil sans recharger la page.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(tick)
  }, [])
  const votes = activeVotes(data, now)
  if (votes.length === 0) return null

  return (
    <section aria-labelledby="votes-en-cours" className="gutter-x pt-10">
      <h2
        id="votes-en-cours"
        className="font-display text-[1.75rem] leading-[1.05] font-black uppercase"
      >
        {v.sectionTitle}
      </h2>
      <p className="mt-2 max-w-xl text-caption text-muted">{v.sectionIntro}</p>
      <ul className="mt-4 grid max-w-xl gap-4 lg:max-w-none lg:grid-cols-2">
        {votes.map((vote) => (
          <li key={vote.id}>
            <article
              aria-labelledby={`vote-${vote.id}`}
              className="flex h-full flex-col rounded-paper border border-signal p-5"
            >
              <p className="text-[0.8125rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
                {vote.kind && vote.kind !== 'setlist' ? v.kind[vote.kind] : v.kind.guest_duel}
              </p>
              <h3
                id={`vote-${vote.id}`}
                className="mt-3 font-display text-[1.375rem] leading-[1.05] font-black uppercase"
              >
                {vote.title}
              </h3>
              <p className="mt-2 text-body">{vote.description}</p>
              {vote.kind === 'poll' && (
                <p className="mt-2 text-caption font-semibold">
                  {v.rule(vote.minSelections ?? 1, vote.maxSelections ?? 1)}
                </p>
              )}
              <p className="mt-3 text-caption text-muted">
                {v.until(formatDate(vote.endsAt), formatTime(vote.endsAt))} ·{' '}
                {v.count(formatNumber(vote.participations), vote.participations)}
              </p>
              <ButtonLink to={`/defis/${vote.id}/voter`} fullWidth className="mt-4">
                <span className="sr-only">{`${vote.title} : `}</span>
                {v.cta}
              </ButtonLink>
            </article>
          </li>
        ))}
      </ul>
    </section>
  )
}
