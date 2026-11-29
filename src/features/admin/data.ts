// Données de l'administration (architecture §5.4.3, §5.7) : lectures et écritures directes sur les
// tables sous RLS, et procédures admin_* pour ce qui doit être journalisé et recalculé. Chaque appel
// renvoie un résultat typé ; la page traduit l'échec. Aucun message de la base n'est affiché.
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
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
  | 'unknown'

export type AdminResult<T> = { ok: true; value: T } | { ok: false; failure: AdminFailure }

type Db = Pick<SupabaseClient, 'from' | 'rpc'>

export function failureOf(error: Pick<PostgrestError, 'code' | 'message'> | null): AdminFailure {
  if (!error) return 'unknown'
  if (error.code === '42501' || error.code === 'PGRST301' || error.code === 'PGRST303')
    return 'forbidden'
  if (error.code === '23505') return 'conflict'
  if (error.code === '23514' || error.code === '22P02' || error.code === '22007') return 'invalid'
  if (error.code === 'PGRST116' || error.message === 'HUTE_NOT_FOUND') return 'not_found'
  if (error.code === 'P0001') return 'invalid'
  // supabase-js range une coupure réseau en erreur sans code SQL.
  if (!error.code || /fetch|network/i.test(error.message)) return 'network'
  return 'unknown'
}

async function run<T>(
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
