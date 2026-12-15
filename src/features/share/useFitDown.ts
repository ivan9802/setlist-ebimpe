// Ajustement d'une carte à sa taille fixe (DEF-33) : tout le contenu choisi doit y figurer. La carte
// est rendue avec des tailles de départ, puis, tant qu'un bloc dépasse la limite donnée (le haut du
// pied de carte), on descend d'un cran. Mesuré dans le vrai navigateur avant le rendu PNG ; sans mise
// en page (jsdom), rien ne bouge.
import { useLayoutEffect, useState, type RefObject } from 'react'

/** Cran de réduction (0 : tailles de départ) pour que `ref` tienne au-dessus de `limit` (px). */
export function useFitDown(
  ref: RefObject<HTMLElement | null>,
  limit: number,
  maxStep: number,
  key: string,
): number {
  const [fit, setFit] = useState({ key, step: 0 })
  // Nouveau contenu : on repart des tailles de départ.
  const step = fit.key === key ? fit.step : 0
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || step >= maxStep) return
    if (el.offsetTop + el.offsetHeight > limit) setFit({ key, step: step + 1 })
  }, [ref, step, maxStep, limit, key])
  return step
}
