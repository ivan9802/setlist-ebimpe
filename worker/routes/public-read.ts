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
import { CHALLENGE_STATS_TTL_MS, CHALLENGES_TTL_MS } from '../../shared/constants.ts'
import { DB_TIMEOUT_MS, rpc } from '../db.ts'
import type { Env } from '../env.ts'
import { AppError } from '../errors.ts'
import { jsonText } from '../http.ts'

export const CATALOG_TTL_MS = 60_000
export const STATS_TTL_MS = 30_000
/** Au-delà, une copie n'est plus servie même si la base est injoignable. */
export const STALE_MAX_MS = 15 * 60_000
/**
 * Au-delà, une relecture en cours est orpheline : la requête qui l'a lancée s'est terminée (fan
 * parti, délai du navigateur), Cloudflare a annulé son appel et la promesse ne se réglera jamais.
 * Une vraie relecture s'arrête au plus tard à DB_TIMEOUT_MS.
 */
export const PENDING_MAX_MS = 2 * DB_TIMEOUT_MS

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
  /** Instant où la relecture en cours a été lancée. */
  pendingAt: number
}

/** Une lecture en mémoire : la fonction SQL, ses arguments et sa durée de validité. */
type Source = { key: string; fn: string; args: Record<string, unknown>; ttlMs: number }

const slots = new Map<string, Slot>()

/**
 * Lectures par défi (GET /api/challenges/:id/stats) : au plus ce nombre d'entrées en mémoire, pour
 * qu'une suite d'identifiants inventés ne fasse pas grossir l'instance. Les plus anciennes partent.
 */
export const CHALLENGE_STATS_SLOTS_MAX = 200
const CHALLENGE_STATS_PREFIX = 'challenge-stats:'

/** Vide la mémoire (tests). */
export function resetPublicReadCache(): void {
  slots.clear()
}

function slotFor(key: string): Slot {
  let slot = slots.get(key)
  if (!slot) {
    if (key.startsWith(CHALLENGE_STATS_PREFIX)) evictChallengeStats()
    slot = { body: null, at: 0, pending: null, pendingAt: 0 }
    slots.set(key, slot)
  }
  return slot
}

function evictChallengeStats(): void {
  const keys = [...slots.keys()].filter((k) => k.startsWith(CHALLENGE_STATS_PREFIX))
  for (const key of keys.slice(0, Math.max(0, keys.length - CHALLENGE_STATS_SLOTS_MAX + 1))) {
    if (!slots.get(key)?.pending) slots.delete(key)
  }
}

function refresh(source: Source, env: Env, now: () => number): Promise<string> {
  const slot = slotFor(source.key)
  if (slot.pending && now() - slot.pendingAt < PENDING_MAX_MS) return slot.pending
  const pending: Promise<string> = rpc<unknown>(env, source.fn, source.args)
    .then((value) => {
      const body = JSON.stringify(value)
      slot.body = body
      slot.at = now()
      return body
    })
    .finally(() => {
      // Une relecture abandonnée qui finirait quand même ne doit pas effacer sa remplaçante.
      if (slot.pending === pending) slot.pending = null
    })
  slot.pending = pending
  slot.pendingAt = now()
  return pending
}

const sourceOf = (name: PublicReadName): Source => ({ key: name, args: {}, ...PUBLIC_READS[name] })

/** Corps JSON de la lecture et sa provenance. Lève l'AppError de la base si rien n'est servable. */
export function publicRead(
  name: PublicReadName,
  env: Env,
  now: () => number = Date.now,
): Promise<{ body: string; cache: CacheStatus }> {
  return cachedRead(sourceOf(name), env, now)
}

async function cachedRead(
  source: Source,
  env: Env,
  now: () => number,
): Promise<{ body: string; cache: CacheStatus }> {
  const slot = slotFor(source.key)
  const age = now() - slot.at
  if (slot.body !== null && age < source.ttlMs) return { body: slot.body, cache: 'hit' }
  // Copie expirée mais relecture déjà en cours : inutile d'attendre, la suivante sera fraîche.
  const pendingAlive = slot.pending !== null && now() - slot.pendingAt < PENDING_MAX_MS
  if (slot.body !== null && pendingAlive && age < STALE_MAX_MS) {
    return { body: slot.body, cache: 'stale' }
  }
  try {
    return { body: await refresh(source, env, now), cache: 'miss' }
  } catch (caught) {
    let error = caught
    // Hors AppError : la relecture partagée a été rejetée par Cloudflare parce que la requête qui
    // l'avait lancée s'est terminée. Cette requête relit la base elle-même, une fois.
    if (!(error instanceof AppError)) {
      slot.pending = null
      try {
        return { body: await refresh(source, env, now), cache: 'miss' }
      } catch (retryError) {
        error = retryError
      }
    }
    const fallback = slotFor(source.key)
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

/** Lectures par défi : résultats (contrats-defis.md §3.3) et options d'un vote (ADR-014). */
const CHALLENGE_READS = { stats: 'get_challenge_stats', options: 'get_challenge_options' } as const
export type ChallengeReadName = keyof typeof CHALLENGE_READS

/**
 * `/api/challenges/:id/stats` ou `/api/challenges/:id/options` → lecture et identifiant du défi,
 * ou null si l'adresse n'est pas de cette forme.
 */
export function challengeReadOf(pathname: string): { name: ChallengeReadName; id: number } | null {
  const match = /^\/api\/challenges\/([1-9][0-9]{0,4})\/(stats|options)$/.exec(pathname)
  return match ? { name: match[2] as ChallengeReadName, id: Number(match[1]) } : null
}

/**
 * GET /api/challenges/:id/stats (5 s, DEF-18) et /options (30 s) : en mémoire par défi. 404 si la
 * base renvoie null (défi inconnu, brouillon ou annulé ; pour les options, défi setlist aussi).
 */
export async function challengeReadResponse(
  { name, id }: { name: ChallengeReadName; id: number },
  env: Env,
  requestId: string,
  now: () => number = Date.now,
): Promise<{ response: Response; cache: CacheStatus }> {
  const { body, cache } = await cachedRead(
    {
      // Les résultats gardent leur clé d'avant les votes ; les options partagent le plafond de 200.
      key: `${CHALLENGE_STATS_PREFIX}${name === 'stats' ? '' : `${name}:`}${id}`,
      fn: CHALLENGE_READS[name],
      args: { p_id: id },
      ttlMs: name === 'stats' ? CHALLENGE_STATS_TTL_MS : CHALLENGES_TTL_MS,
    },
    env,
    now,
  )
  if (body === 'null') throw new AppError('not_found')
  return {
    response: jsonText(body, 200, { 'x-cache': cache, 'x-request-id': requestId }),
    cache,
  }
}
