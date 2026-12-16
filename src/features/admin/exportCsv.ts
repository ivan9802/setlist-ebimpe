// Exports CSV (maquette A9, RG-EXP-01 à 03, CA-19) : set-lists et classements, générés dans le
// navigateur. Aucune donnée personnelle autre que le pseudo (CA-NF-06). Une cellule qui commence par
// =, +, -, @, une tabulation ou un retour chariot est neutralisée (apostrophe en tête) : un tableur
// l'affiche comme du texte au lieu de l'exécuter. Séparateur « ; » et BOM, pour Excel en français.
// Une colonne par place possible : les plafonds absolus (DEF-29), pas la limite du moment.
import { MAX_GUESTS, MAX_TRACKS } from '../../../shared/constants.ts'
import { adminClient } from './client.ts'
import { getCatalogNames, run, type AdminResult, type CatalogNames, type Db } from './data.ts'

export type Cell = string | number | null

const FORMULA_START = /^[=+\-@\t\r]/

/** Une cellule, neutralisée puis mise entre guillemets si besoin. */
export function csvCell(value: Cell): string {
  if (value === null) return ''
  let text = String(value)
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(rows: readonly (readonly Cell[])[]): string {
  return '﻿' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n'
}

/** « 2026-11-24 21:42 », à l'heure d'Abidjan (= UTC). */
const stamp = (iso: string) => new Date(iso).toISOString().slice(0, 16).replace('T', ' ')

/** Lots de l'export paginé (maquette A9 : « par lots de 1 000 lignes »). */
export const EXPORT_BATCH = 1000

type ExportRow = {
  id: number
  public_code: string
  nickname: string
  track_ids: number[]
  guest_ids: number[]
  status: 'valid' | 'excluded'
  excluded_reason: string | null
  compose_duration_s: number | null
  created_at: string
}

export const PLAYLIST_HEADER: Cell[] = [
  'code',
  'pseudo',
  'deposee_le',
  'statut',
  'motif_exclusion',
  'duree_composition_s',
  ...Array.from({ length: MAX_TRACKS }, (_, i) => `titre_${i + 1}`),
  ...Array.from({ length: MAX_GUESTS }, (_, i) => `guest_${i + 1}`),
]

export function playlistLine(row: ExportRow, names: CatalogNames): Cell[] {
  const tracks = row.track_ids.map((id) => names.tracks.get(id)?.title ?? `#${id}`)
  const guests = row.guest_ids.map((id) => names.guests.get(id) ?? `#${id}`)
  return [
    row.public_code,
    row.nickname,
    stamp(row.created_at),
    row.status === 'valid' ? 'valide' : 'exclue',
    row.excluded_reason,
    row.compose_duration_s,
    ...Array.from({ length: MAX_TRACKS }, (_, i) => tracks[i] ?? null),
    ...Array.from({ length: MAX_GUESTS }, (_, i) => guests[i] ?? null),
  ]
}

/** Toutes les set-lists, lot par lot (admin_export_playlists), puis en CSV. */
export async function exportPlaylists(
  includeExcluded: boolean,
  db: Db = adminClient(),
): Promise<AdminResult<{ csv: string; count: number }>> {
  const names = await getCatalogNames(db)
  if (!names.ok) return names
  const lines: Cell[][] = [PLAYLIST_HEADER]
  let after = 0
  for (;;) {
    const batch = await run(
      db.rpc('admin_export_playlists', { p_after_id: after, p_limit: EXPORT_BATCH }),
      (rows) => rows as ExportRow[],
    )
    if (!batch.ok) return batch
    for (const row of batch.value) {
      if (includeExcluded || row.status === 'valid') lines.push(playlistLine(row, names.value))
    }
    const last = batch.value.at(-1)
    if (!last || batch.value.length < EXPORT_BATCH) break
    after = last.id
  }
  return { ok: true, value: { csv: toCsv(lines), count: lines.length - 1 } }
}

export const RANKING_HEADER: Cell[] = [
  'classement',
  'rang',
  'nom',
  'projet',
  'selections',
  'premieres_positions',
  'pourcentage',
]

const percent = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0)

/** Titres, guests et projets, à l'heure du dernier recalcul des statistiques. */
export async function exportRankings(
  db: Db = adminClient(),
): Promise<AdminResult<{ csv: string; computedAt: string | null }>> {
  const [names, tracks, guests, projects, assignments, snapshot] = await Promise.all([
    getCatalogNames(db),
    run(
      db.from('track_stats').select('track_id,selections,first_positions'),
      (r) => r as { track_id: number; selections: number; first_positions: number }[],
    ),
    run(
      db.from('guest_stats').select('guest_id,selections'),
      (r) => r as { guest_id: number; selections: number }[],
    ),
    run(db.from('projects').select('id,name'), (r) => r as { id: number; name: string }[]),
    run(
      db.from('tracks').select('id,project_id'),
      (r) => r as { id: number; project_id: number | null }[],
    ),
    run(
      db.from('stats_snapshot').select('payload,computed_at').eq('id', 1),
      (r) => (r as { payload: { totals?: { participations?: number } }; computed_at: string }[])[0],
    ),
  ])
  for (const result of [names, tracks, guests, projects, assignments, snapshot])
    if (!result.ok) return result
  if (!names.ok || !tracks.ok || !guests.ok || !projects.ok || !assignments.ok || !snapshot.ok)
    return { ok: false, failure: 'unknown' }

  const total = snapshot.value?.payload.totals?.participations ?? 0
  const projectName = new Map(projects.value.map((p) => [p.id, p.name]))
  const projectOf = new Map(assignments.value.map((t) => [t.id, t.project_id]))
  const lines: Cell[][] = [RANKING_HEADER]

  const byTrack = [...tracks.value].sort((x, y) => y.selections - x.selections)
  byTrack.forEach((s, i) => {
    const project = projectOf.get(s.track_id)
    lines.push([
      'titres',
      i + 1,
      names.value.tracks.get(s.track_id)?.title ?? `#${s.track_id}`,
      project == null ? null : (projectName.get(project) ?? null),
      s.selections,
      s.first_positions,
      percent(s.selections, total),
    ])
  })
  const byGuest = [...guests.value].sort((x, y) => y.selections - x.selections)
  byGuest.forEach((s, i) => {
    lines.push([
      'guests',
      i + 1,
      names.value.guests.get(s.guest_id) ?? `#${s.guest_id}`,
      null,
      s.selections,
      null,
      percent(s.selections, total),
    ])
  })
  const perProject = new Map<number | null, number>()
  for (const s of tracks.value) {
    const project = projectOf.get(s.track_id) ?? null
    perProject.set(project, (perProject.get(project) ?? 0) + s.selections)
  }
  ;[...perProject]
    .sort((x, y) => y[1] - x[1])
    .forEach(([project, selections], i) => {
      lines.push([
        'projets',
        i + 1,
        project === null ? 'Hors projet' : (projectName.get(project) ?? `#${project}`),
        null,
        selections,
        null,
        null,
      ])
    })
  return { ok: true, value: { csv: toCsv(lines), computedAt: snapshot.value?.computed_at ?? null } }
}

/** Propose le fichier à l'enregistrement. */
export function download(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
