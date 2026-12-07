// Ordre des guests à l'étape Guests (sprint G2, DEF-8) : mélangé une fois par session, puis stable
// pendant toute la composition. Les premières cartes de la grille sont les plus vues ; un ordre
// fixe pèserait sur le classement. L'ordre de l'admin (display_order) reste celui de l'accueil.

/** Interrupteur : false rend à l'étape Guests l'ordre réglé dans l'admin. */
export const SHUFFLE_GUESTS = true

const KEY = 'hute.guest-order-seed'
let memorySeed: number | null = null

/** Graine de la session : relue dans sessionStorage, sinon tirée une fois (mémoire en secours). */
export function sessionSeed(): number {
  try {
    const stored = Number(window.sessionStorage.getItem(KEY))
    if (Number.isInteger(stored) && stored > 0) return stored
    const seed = randomSeed()
    window.sessionStorage.setItem(KEY, String(seed))
    return seed
  } catch {
    memorySeed ??= randomSeed()
    return memorySeed
  }
}

function randomSeed(): number {
  return 1 + Math.floor(Math.random() * 0x7ffffffe)
}

/** Générateur pseudo-aléatoire mulberry32 : même graine, même suite. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Mélange de Fisher-Yates déterminé par la graine. Les éléments sont d'abord triés par id : un
 * guest ajouté ou retiré au catalogue ne bouleverse pas l'ordre des autres plus que nécessaire,
 * et l'ordre ne dépend pas de celui de l'admin.
 */
export function shuffledBySeed<T extends { id: number }>(items: readonly T[], seed: number): T[] {
  const out = [...items].sort((a, b) => a.id - b.id)
  const random = mulberry32(seed)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const tmp = out[i] as T
    out[i] = out[j] as T
    out[j] = tmp
  }
  return out
}
