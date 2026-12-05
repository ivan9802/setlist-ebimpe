// GET /api/catalog, /api/stats et /api/challenges : les lectures publiques les plus fréquentes, servies
// depuis la mémoire du Worker pour protéger la base (test de charge du 2026-12-02 : la préproduction
// sature vers 15 à 50 requêtes/s quand le navigateur appelle PostgREST directement).
//
// Pourquoi la mémoire et pas l'API Cache : le site est servi sur *.workers.dev, où `caches.default`
// n'a aucun effet (documentation Cloudflare, Cache API). La mémoire vaut par instance du Worker :
// chaque instance relit la base au plus une fois par durée de validité, quel que soit le trafic.
//
// - Une seule relecture à la fois par instance : les requêtes qui arrivent pendant la relecture
//   reçoivent aussitôt la copie précédente, ou attendent la relecture s'il n'y en a pas encore.
// - Base injoignable : la dernière copie est servie tant qu'elle a moins de STALE_MAX_MS.
// - Le navigateur garde la lecture directe de PostgREST en secours (src/lib/api.ts, readPublic) :
//   ces routes consomment le quota de requêtes du Worker (offre gratuite).
//
// Ouverture et fermeture de la campagne : `isOpen` peut retarder de CATALOG_TTL_MS sur l'heure
// réglée. La base reste seule juge à la soumission (submit_playlist vérifie la campagne).
import { CHALLENGES_TTL_MS } from '../../shared/constants.ts'
import { rpc } from '../db.ts'
import type { Env } from '../env.ts'
import { jsonText } from '../http.ts'

export const CATALOG_TTL_MS = 60_000
export const STATS_TTL_MS = 30_000
/** Au-delà, une copie n'est plus servie même si la base est injoignable. */
export const STALE_MAX_MS = 15 * 60_000

export const PUBLIC_READS = {
  catalog: { fn: 'get_catalog', ttlMs: CATALOG_TTL_MS },
  stats: { fn: 'get_stats', ttlMs: STATS_TTL_MS },
  // ADR-010 : défi en cours, prochain et historique. Un défi peut s'afficher ouvert ou fermé avec
  // au plus 30 s de retard sur l'heure réglée ; la base reste seule juge à la soumission.
  challenges: { fn: 'get_challenges', ttlMs: CHALLENGES_TTL_MS },
} as const

export type PublicReadName = keyof typeof PUBLIC_READS

/** Provenance de la réponse, renvoyée dans `x-cache` et journalisée hors des succès en mémoire. */
export type CacheStatus = 'hit' | 'miss' | 'stale'

type Slot = {
  body: string | null
  /** Instant de la dernière lecture réussie (Date.now()). */
  at: number
  pending: Promise<string> | null
}

const slots = new Map<PublicReadName, Slot>()

/** Vide la mémoire (tests). */
export function resetPublicReadCache(): void {
  slots.clear()
}

function slotFor(name: PublicReadName): Slot {
  let slot = slots.get(name)
  if (!slot) {
    slot = { body: null, at: 0, pending: null }
    slots.set(name, slot)
  }
  return slot
}

function refresh(name: PublicReadName, env: Env, now: () => number): Promise<string> {
  const slot = slotFor(name)
  slot.pending ??= rpc<unknown>(env, PUBLIC_READS[name].fn, {})
    .then((value) => {
      const body = JSON.stringify(value)
      slot.body = body
      slot.at = now()
      return body
    })
    .finally(() => {
      slot.pending = null
    })
  return slot.pending
}

/** Corps JSON de la lecture et sa provenance. Lève l'AppError de la base si rien n'est servable. */
export async function publicRead(
  name: PublicReadName,
  env: Env,
  now: () => number = Date.now,
): Promise<{ body: string; cache: CacheStatus }> {
  const slot = slotFor(name)
  const age = now() - slot.at
  if (slot.body !== null && age < PUBLIC_READS[name].ttlMs) return { body: slot.body, cache: 'hit' }
  // Copie expirée mais relecture déjà en cours : inutile d'attendre, la suivante sera fraîche.
  if (slot.body !== null && slot.pending && age < STALE_MAX_MS) {
    return { body: slot.body, cache: 'stale' }
  }
  try {
    return { body: await refresh(name, env, now), cache: 'miss' }
  } catch (error) {
    const fallback = slotFor(name)
    if (fallback.body !== null && now() - fallback.at < STALE_MAX_MS) {
      return { body: fallback.body, cache: 'stale' }
    }
    throw error
  }
}

export async function publicReadResponse(
  name: PublicReadName,
  env: Env,
  requestId: string,
): Promise<{ response: Response; cache: CacheStatus }> {
  const { body, cache } = await publicRead(name, env)
  return {
    response: jsonText(body, 200, { 'x-cache': cache, 'x-request-id': requestId }),
    cache,
  }
}
