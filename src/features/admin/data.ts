// Données de l'administration (architecture §5.4.3, §5.7) : lectures et écritures directes sur les
// tables sous RLS, et procédures admin_* pour ce qui doit être journalisé et recalculé. Chaque appel
// renvoie un résultat typé ; la page traduit l'échec. Aucun message de la base n'est affiché.
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { PUBLIC_CODE_PATTERN } from '../../../shared/api-types.ts'
import { adminClient } from './client.ts'

export type AdminFailure =
  /** Session expirée, sans aal2 ou compte retiré : RLS refuse (42501). */
  | 'forbidden'
  | 'network'
  /** Valeur refusée par une contrainte de la base. */
  | 'invalid'
  /** Doublon (terme déjà présent). */
  | 'conflict'
  | 'not_found'
  /** Suppression refusée : l'élément figure dans des set-lists (ou un projet a des titres). */
  | 'referenced'
  | 'unknown'

export type AdminResult<T> = { ok: true; value: T } | { ok: false; failure: AdminFailure }

export type Db = Pick<SupabaseClient, 'from' | 'rpc'>

export function failureOf(error: Pick<PostgrestError, 'code' | 'message'> | null): AdminFailure {
  if (!error) return 'unknown'
  if (error.code === '42501' || error.code === 'PGRST301' || error.code === 'PGRST303')
    return 'forbidden'
  if (error.code === '23505') return 'conflict'
  if (error.message === 'HUTE_ITEM_REFERENCED' || error.code === '23503') return 'referenced'
  if (error.code === '23514' || error.code === '22P02' || error.code === '22007') return 'invalid'
  if (error.code === 'PGRST116' || error.message === 'HUTE_NOT_FOUND') return 'not_found'
  if (error.code === 'P0001') return 'invalid'
  // supabase-js range une coupure réseau en erreur sans code SQL.
  if (!error.code || /fetch|network/i.test(error.message)) return 'network'
  return 'unknown'
}

export async function run<T>(
  query: PromiseLike<{ data: unknown; error: PostgrestError | null; count?: number | null }>,
  map: (data: unknown, count: number | null) => T,
): Promise<AdminResult<T>> {
  try {
    const { data, error, count } = await query
    if (error) return { ok: false, failure: failureOf(error) }
    return { ok: true, value: map(data, count ?? null) }
  } catch {
    return { ok: false, failure: 'network' }
  }
}

// ---------------------------------------------------------------------------------------------
// Campagne (maquette A7)
// ---------------------------------------------------------------------------------------------

export type Campaign = {
  campaignName: string
  eventLabel: string
  /** AAAA-MM-JJ, ou null. */
  eventDate: string | null
  isOpen: boolean
  opensAt: string | null
  closesAt: string | null
  maxTracks: number
  maxGuests: number
  noticeVersion: string
  updatedAt: string
}

type CampaignRow = {
  campaign_name: string
  event_label: string
  event_date: string | null
  is_open: boolean
  opens_at: string | null
  closes_at: string | null
  max_tracks: number
  max_guests: number
  notice_version: string
  updated_at: string
}

const toCampaign = (row: CampaignRow): Campaign => ({
  campaignName: row.campaign_name,
  eventLabel: row.event_label,
  eventDate: row.event_date,
  isOpen: row.is_open,
  opensAt: row.opens_at,
  closesAt: row.closes_at,
  maxTracks: row.max_tracks,
  maxGuests: row.max_guests,
  noticeVersion: row.notice_version,
  updatedAt: row.updated_at,
})

export type CampaignPatch = Partial<Omit<Campaign, 'updatedAt'>>

const CAMPAIGN_COLUMNS: Record<keyof CampaignPatch, keyof CampaignRow> = {
  campaignName: 'campaign_name',
  eventLabel: 'event_label',
  eventDate: 'event_date',
  isOpen: 'is_open',
  opensAt: 'opens_at',
  closesAt: 'closes_at',
  maxTracks: 'max_tracks',
  maxGuests: 'max_guests',
  noticeVersion: 'notice_version',
}

export function campaignRowPatch(patch: CampaignPatch): Partial<CampaignRow> {
  const row: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) row[CAMPAIGN_COLUMNS[key as keyof CampaignPatch]] = value
  }
  return row as Partial<CampaignRow>
}

export type CampaignState = 'open' | 'scheduled' | 'ended' | 'closed'

/**
 * Même règle que private.campaign_is_open : ouverte si le drapeau est levé et que l'instant est
 * dans la fenêtre programmée. Les autres cas disent pourquoi elle est fermée.
 */
export function campaignState(
  c: Pick<Campaign, 'isOpen' | 'opensAt' | 'closesAt'>,
  now: number,
): CampaignState {
  if (!c.isOpen) return 'closed'
  if (c.opensAt && now < Date.parse(c.opensAt)) return 'scheduled'
  if (c.closesAt && now >= Date.parse(c.closesAt)) return 'ended'
  return 'open'
}

/**
 * « Ouvrir maintenant » l'emporte sur la programmation (maquette A7) : le drapeau est levé, une
 * ouverture future et une clôture passée sont effacées. « Clôturer » baisse seulement le drapeau.
 */
export function manualPatch(c: Campaign, open: boolean, now: number): CampaignPatch {
  if (!open) return { isOpen: false }
  return {
    isOpen: true,
    ...(c.opensAt && Date.parse(c.opensAt) > now ? { opensAt: null } : {}),
    ...(c.closesAt && Date.parse(c.closesAt) <= now ? { closesAt: null } : {}),
  }
}

export function getCampaign(db: Db = adminClient()): Promise<AdminResult<Campaign>> {
  return run(db.from('campaign_settings').select('*').eq('id', 1).single(), (row) =>
    toCampaign(row as CampaignRow),
  )
}

export function updateCampaign(
  patch: CampaignPatch,
  db: Db = adminClient(),
): Promise<AdminResult<Campaign>> {
  return run(
    db.from('campaign_settings').update(campaignRowPatch(patch)).eq('id', 1).select('*').single(),
    (row) => toCampaign(row as CampaignRow),
  )
}

// ---------------------------------------------------------------------------------------------
// Set-lists (maquettes A5 et A5b)
// ---------------------------------------------------------------------------------------------

export const EXCLUSION_REASONS = [
  'insulting',
  'impersonation',
  'automated',
  'author_request',
  'other',
] as const
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number]

export type AdminPlaylist = {
  code: string
  nickname: string
  trackIds: number[]
  guestIds: number[]
  durationS: number | null
  status: 'valid' | 'excluded'
  excludedReason: ExclusionReason | null
  excludedComment: string | null
  createdAt: string
}

type PlaylistRow = {
  public_code: string
  nickname: string
  track_ids: number[]
  guest_ids: number[]
  compose_duration_s: number | null
  status: 'valid' | 'excluded'
  excluded_reason: ExclusionReason | null
  excluded_comment: string | null
  created_at: string
}

const PLAYLIST_COLUMNS =
  'public_code,nickname,track_ids,guest_ids,compose_duration_s,status,excluded_reason,excluded_comment,created_at'

const toPlaylist = (row: PlaylistRow): AdminPlaylist => ({
  code: row.public_code,
  nickname: row.nickname,
  trackIds: row.track_ids,
  guestIds: row.guest_ids,
  durationS: row.compose_duration_s,
  status: row.status,
  excludedReason: row.excluded_reason,
  excludedComment: row.excluded_comment,
  createdAt: row.created_at,
})

export type StatusFilter = 'all' | 'valid' | 'excluded'
export type PeriodFilter = '24h' | '7d' | 'all'

export type PlaylistQuery = {
  search: string
  status: StatusFilter
  period: PeriodFilter
  /** Page, à partir de 0. */
  page: number
}

export const PAGE_SIZE = 50

const PERIOD_MS: Record<Exclude<PeriodFilter, 'all'>, number> = {
  '24h': 24 * 3600 * 1000,
  '7d': 7 * 24 * 3600 * 1000,
}

/** Échappe %, _ et \ : la recherche porte sur le texte saisi, pas sur un motif LIKE. */
export const likeEscape = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`)

/** Un code public complet (10 caractères) est cherché tel quel ; le reste, dans les pseudos. */
export function searchTarget(search: string): { code: string } | { nickname: string } | null {
  const value = search.trim()
  if (!value) return null
  const upper = value.toUpperCase()
  if (PUBLIC_CODE_PATTERN.test(upper)) return { code: upper }
  return { nickname: value }
}

export type PlaylistPage = { rows: AdminPlaylist[]; total: number }

export function listPlaylists(
  q: PlaylistQuery,
  now: number,
  db: Db = adminClient(),
): Promise<AdminResult<PlaylistPage>> {
  let query = db
    .from('playlists')
    .select(PLAYLIST_COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
  const target = searchTarget(q.search)
  if (target && 'code' in target) query = query.eq('public_code', target.code)
  if (target && 'nickname' in target)
    query = query.ilike('nickname', `%${likeEscape(target.nickname)}%`)
  if (q.status !== 'all') query = query.eq('status', q.status)
  if (q.period !== 'all')
    query = query.gte('created_at', new Date(now - PERIOD_MS[q.period]).toISOString())
  const from = q.page * PAGE_SIZE
  return run(query.range(from, from + PAGE_SIZE - 1), (rows, count) => ({
    rows: (rows as PlaylistRow[]).map(toPlaylist),
    total: count ?? 0,
  }))
}

export function setPlaylistStatus(
  code: string,
  change: { status: 'valid' } | { status: 'excluded'; reason: ExclusionReason; comment: string },
  db: Db = adminClient(),
): Promise<AdminResult<null>> {
  return run(
    db.rpc('admin_set_playlist_status', {
      p_code: code,
      p_status: change.status,
      p_reason: change.status === 'excluded' ? change.reason : null,
      p_comment: change.status === 'excluded' ? change.comment.trim() || null : null,
    }),
    () => null,
  )
}

/** Noms des titres et des guests, pour afficher le contenu d'une set-list (« Voir »). */
export type CatalogNames = {
  tracks: Map<number, { title: string; featuredArtists: string | null }>
  guests: Map<number, string>
}

export async function getCatalogNames(db: Db = adminClient()): Promise<AdminResult<CatalogNames>> {
  const [tracks, guests] = await Promise.all([
    run(
      db.from('tracks').select('id,title,featured_artists'),
      (rows) =>
        new Map(
          (rows as { id: number; title: string; featured_artists: string | null }[]).map((r) => [
            r.id,
            { title: r.title, featuredArtists: r.featured_artists },
          ]),
        ),
    ),
    run(
      db.from('guests').select('id,artist_name'),
      (rows) =>
        new Map((rows as { id: number; artist_name: string }[]).map((r) => [r.id, r.artist_name])),
    ),
  ])
  if (!tracks.ok) return tracks
  if (!guests.ok) return guests
  return { ok: true, value: { tracks: tracks.value, guests: guests.value } }
}

// ---------------------------------------------------------------------------------------------
// Termes interdits (maquette A6, docs/moderation/termes-interdits.md)
// ---------------------------------------------------------------------------------------------

export type MatchMode = 'word' | 'substring'

/** Catégories de la liste initiale (migration 0002), dans l'ordre du document de modération. */
export const TERM_CATEGORIES = [
  'injure',
  'injure_locale',
  'injure_en',
  'haine',
  'sexuel',
  'usurpation',
] as const

export type BlockedTerm = {
  term: string
  mode: MatchMode
  category: string | null
  createdAt: string
}

type TermRow = { term: string; match_mode: MatchMode; category: string | null; created_at: string }

export function listBlockedTerms(db: Db = adminClient()): Promise<AdminResult<BlockedTerm[]>> {
  return run(
    db
      .from('blocked_terms')
      .select('term,match_mode,category,created_at')
      .order('created_at', { ascending: false })
      .order('term'),
    (rows) =>
      (rows as TermRow[]).map((r) => ({
        term: r.term,
        mode: r.match_mode,
        category: r.category,
        createdAt: r.created_at,
      })),
  )
}

/** Forme enregistrée d'un terme saisi : espaces de bord retirés, minuscules. */
export const normalizeTerm = (term: string) => term.trim().toLowerCase()

export function addBlockedTerm(
  term: { term: string; mode: MatchMode; category: string },
  db: Db = adminClient(),
): Promise<AdminResult<null>> {
  return run(
    db.from('blocked_terms').insert({
      term: normalizeTerm(term.term),
      match_mode: term.mode,
      category: term.category.trim() || null,
    }),
    () => null,
  )
}

export function removeBlockedTerm(
  term: string,
  db: Db = adminClient(),
): Promise<AdminResult<null>> {
  return run(db.from('blocked_terms').delete().eq('term', term), () => null)
}

/** Les 200 derniers pseudos, pour tester un terme avant de l'ajouter (maquette A6). */
export const RECENT_NICKNAMES = 200

export function recentNicknames(db: Db = adminClient()): Promise<AdminResult<string[]>> {
  return run(
    db
      .from('playlists')
      .select('nickname')
      .order('created_at', { ascending: false })
      .limit(RECENT_NICKNAMES),
    (rows) => (rows as { nickname: string }[]).map((r) => r.nickname),
  )
}
