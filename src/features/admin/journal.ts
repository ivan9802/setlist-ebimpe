// Journal des actions (maquette A8, RG-MOD-02) : admin_actions, en ajout seul, tenu par les
// triggers private.audit_row et par les procédures admin_*. Lecture filtrée et paginée.
import { adminClient } from './client.ts'
import { run, type AdminResult, type Db } from './data.ts'

export type JournalGroup =
  'all' | 'playlists' | 'moderation' | 'catalog' | 'guests' | 'campaign' | 'challenges'
export type JournalPeriod = '24h' | '7d' | '30d' | 'all'

/** Tables visées par chaque filtre d'action. */
export const GROUP_TABLES: Record<Exclude<JournalGroup, 'all'>, string[]> = {
  playlists: ['playlists'],
  moderation: ['blocked_terms'],
  catalog: ['tracks', 'projects'],
  guests: ['guests'],
  campaign: ['campaign_settings', 'stats_snapshot'],
  challenges: ['challenges'],
}

const PERIOD_MS: Record<Exclude<JournalPeriod, 'all'>, number> = {
  '24h': 24 * 3600 * 1000,
  '7d': 7 * 24 * 3600 * 1000,
  '30d': 30 * 24 * 3600 * 1000,
}

export const JOURNAL_PAGE = 50

export type JournalEntry = {
  id: number
  at: string
  /** insert, update, delete, playlist_exclude, playlist_restore, stats_refresh_full… */
  action: string
  table: string
  targetId: string | null
  details: Record<string, unknown>
}

type Row = {
  id: number
  action: string
  target_table: string
  target_id: string | null
  details: Record<string, unknown> | null
  created_at: string
}

export function listJournal(
  q: { group: JournalGroup; period: JournalPeriod; page: number },
  now: number,
  db: Db = adminClient(),
): Promise<AdminResult<{ entries: JournalEntry[]; total: number }>> {
  let query = db
    .from('admin_actions')
    .select('id,action,target_table,target_id,details,created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
  if (q.group !== 'all') query = query.in('target_table', GROUP_TABLES[q.group])
  if (q.period !== 'all')
    query = query.gte('created_at', new Date(now - PERIOD_MS[q.period]).toISOString())
  const from = q.page * JOURNAL_PAGE
  return run(query.range(from, from + JOURNAL_PAGE - 1), (rows, count) => ({
    entries: (rows as Row[]).map((r) => ({
      id: r.id,
      at: r.created_at,
      action: r.action,
      table: r.target_table,
      targetId: r.target_id,
      details: r.details ?? {},
    })),
    total: count ?? 0,
  }))
}
