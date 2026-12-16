// Défis quotidiens côté public (ADR-010, contrats-defis.md §3.2) : lecture de get_challenges par
// le Worker (mémoire de 30 s, PostgREST en secours) et ce qu'il faut afficher à l'instant présent.
// L'état est recalculé à l'heure (challengeStatusAt) : un défi s'ouvre ou se ferme à l'écran à
// l'heure dite, sans attendre la prochaine lecture.
import { useEffect, useState } from 'react'
import type { ChallengeSummary, Challenges } from '../../../shared/api-types.ts'
import { challengeStatusAt } from '../../../shared/challenges.ts'
import { CHALLENGES_TTL_MS } from '../../../shared/constants.ts'
import { readPublic } from '../../lib/api.ts'
import { useResource, type Fetcher } from '../../lib/useResource.ts'

const fetchChallenges: Fetcher<Challenges> = (signal) =>
  readPublic<Challenges>('get_challenges', { signal })

export function useChallenges() {
  return useResource('challenges', fetchChallenges, { staleTime: CHALLENGES_TTL_MS })
}

/** Ce que montre le bloc « DÉFI DU JOUR ». `none` : rien à montrer (aucun défi publié). */
export type ChallengeView =
  | { kind: 'none' }
  | { kind: 'upcoming'; challenge: ChallengeSummary }
  | { kind: 'active'; challenge: ChallengeSummary }
  | { kind: 'completed'; challenge: ChallengeSummary }

/** ADR-015 : un duel de guests ou une chanson d'entrée. Sans `kind` (réponse ancienne) : set-list. */
export const isVote = (c: Pick<ChallengeSummary, 'kind'>) => (c.kind ?? 'setlist') !== 'setlist'

const statusAt = (c: ChallengeSummary, now: number) =>
  challengeStatusAt({ state: 'scheduled', startsAt: c.startsAt, endsAt: c.endsAt }, new Date(now))

/**
 * Le défi en cours d'abord ; sinon le prochain ; sinon le dernier terminé. Une lecture qui date un
 * peu est corrigée par l'heure : un défi « en cours » dont la fin est passée devient terminé, un
 * défi « à venir » dont le début est passé devient en cours.
 */
export function challengeView(data: Challenges | undefined, now: number): ChallengeView {
  if (!data) return { kind: 'none' }
  // Réponse du réseau : un champ manquant vaut « pas de défi », jamais une erreur d'affichage.
  const history = Array.isArray(data.history) ? data.history : []
  // ADR-013 : le bloc « DÉFI DU JOUR » ne montre que des défis de set-list.
  const candidates = [data.current, data.next, history.find((c) => !isVote(c))].filter(
    (c): c is ChallengeSummary =>
      typeof c === 'object' && c !== null && typeof c.startsAt === 'string' && !isVote(c),
  )
  const withStatus = candidates.map((c) => ({ c, status: statusAt(c, now) }))
  const active = withStatus.find((x) => x.status === 'active')
  if (active) return { kind: 'active', challenge: { ...active.c, status: 'active' } }
  const upcoming = withStatus.find((x) => x.status === 'scheduled')
  if (upcoming) return { kind: 'upcoming', challenge: { ...upcoming.c, status: 'scheduled' } }
  const done = withStatus
    .filter((x) => x.status === 'completed')
    .sort((x, y) => Date.parse(y.c.endsAt) - Date.parse(x.c.endsAt))[0]
  if (done) return { kind: 'completed', challenge: { ...done.c, status: 'completed' } }
  return { kind: 'none' }
}

/** Prochaine échéance d'un défi affiché : son ouverture s'il est à venir, sa fin s'il est en cours. */
export function nextChangeOf(view: ChallengeView): number | null {
  if (view.kind === 'upcoming') return Date.parse(view.challenge.startsAt)
  if (view.kind === 'active') return Date.parse(view.challenge.endsAt)
  return null
}

/**
 * Défi à afficher maintenant. L'heure est relue chaque minute et juste après l'échéance du défi
 * affiché (ouverture ou clôture), pour que l'écran bascule à l'heure dite.
 */
export function useChallengeView(data: Challenges | undefined): ChallengeView {
  const [now, setNow] = useState(() => Date.now())
  const view = challengeView(data, now)
  const nextChange = nextChangeOf(view)
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000)
    const wait = nextChange === null ? null : nextChange - Date.now()
    // Au-delà de 24 jours, setTimeout déborde : la relecture de chaque minute suffit.
    const edge =
      wait !== null && wait > 0 && wait < 2 ** 31 - 1
        ? setTimeout(() => setNow(Date.now()), wait + 50)
        : null
    return () => {
      clearInterval(tick)
      if (edge) clearTimeout(edge)
    }
  }, [nextChange])
  return view
}

/** Défi en cours à transmettre avec la set-list (ADR-011), ou null. */
export function activeChallengeId(data: Challenges | undefined, now: number): number | null {
  const view = challengeView(data, now)
  return view.kind === 'active' ? view.challenge.id : null
}

/**
 * Sprint G3 : un défi sur les guests s'ouvre sur l'étape Guests ; sinon, comme avant, sur les
 * titres. Un champ absent ou inconnu (réponse plus ancienne) vaut « titres ».
 */
export function isGuestsChallenge(challenge: Pick<ChallengeSummary, 'focus'> | null | undefined) {
  return challenge?.focus === 'guests'
}

export function challengeEntryPath(challenge: Pick<ChallengeSummary, 'focus'> | null | undefined) {
  return isGuestsChallenge(challenge) ? '/composer/guests' : '/composer/morceaux'
}

/**
 * ADR-013 : votes ouverts à cet instant, dans l'ordre de `active`. Une lecture qui date un peu est
 * corrigée par l'heure : un vote dont la fin est passée n'est plus proposé.
 */
export function activeVotes(data: Challenges | undefined, now: number): ChallengeSummary[] {
  const active: unknown = data?.active
  if (!Array.isArray(active)) return []
  return (active as ChallengeSummary[])
    .filter((c) => typeof c?.startsAt === 'string' && isVote(c) && statusAt(c, now) === 'active')
    .map((c) => ({ ...c, status: 'active' }))
}

/** Tous les défis publics connus, pour retrouver un défi par son identifiant. */
export function allChallenges(data: Challenges | undefined): ChallengeSummary[] {
  if (!data) return []
  const lists = [data.active, data.upcoming, data.history].flatMap((l) =>
    Array.isArray(l) ? l : [],
  )
  return [data.current, data.next, ...lists].filter(
    (c): c is ChallengeSummary => typeof c === 'object' && c !== null && typeof c.id === 'number',
  )
}
