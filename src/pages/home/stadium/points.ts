// Décompte des points du stade : 60 000 places, un point pour 10 places, un point allumé pour
// 10 set-lists déposées. Séparé de la scène pour rester dans le chargement initial sans le canvas.

export const PLACES = 60_000
export const PLACES_PER_POINT = 10
const POINTS = PLACES / PLACES_PER_POINT

/** Nombre de points allumés pour un nombre de set-lists (au plus tous les points). */
export function litPoints(participations: number): number {
  if (!Number.isFinite(participations) || participations <= 0) return 0
  return Math.min(POINTS, Math.floor(participations / PLACES_PER_POINT))
}
