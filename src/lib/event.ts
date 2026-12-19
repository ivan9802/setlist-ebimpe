// Jour du concert (cadrage, DA §0) : samedi 26 décembre 2026, Stade d'Ebimpé. L'heure n'est pas
// affichée (DA, statut validé le 26/11/2026) : le compte à rebours vise le début du jour J, à
// Abidjan (UTC+0 toute l'année, sans heure d'été).

export const EVENT_DAY_START = Date.parse('2026-12-26T00:00:00Z')
export const EVENT_DAY_END = Date.parse('2026-12-27T00:00:00Z')

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export type Countdown =
  | { phase: 'before'; days: number; hours: number; minutes: number }
  | { phase: 'today' }
  | { phase: 'after' }

/** Temps restant avant le jour J, à la minute près (arrondi vers le bas). */
export function countdownAt(now: number): Countdown {
  if (now >= EVENT_DAY_END) return { phase: 'after' }
  if (now >= EVENT_DAY_START) return { phase: 'today' }
  const left = EVENT_DAY_START - now
  return {
    phase: 'before',
    days: Math.floor(left / DAY),
    hours: Math.floor((left % DAY) / HOUR),
    minutes: Math.floor((left % HOUR) / MINUTE),
  }
}
