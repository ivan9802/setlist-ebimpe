// admin_import_catalog du faux Supabase (migration 20261129000100_admin_lot4) : mêmes règles et
// même réponse que la base, sur les tableaux du faux. Sert aux tests unitaires, aux tests de bout
// en bout et au mode maquette locale.
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_ROWS,
  type ImportError,
  type ImportReport,
} from '../../shared/admin-contracts.ts'

type Row = Record<string, unknown>

export type ImportTables = { projects: Row[]; tracks: Row[] }

const key = (value: string) => value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

const cell = (row: Row, name: string): string | null => {
  const v = row[name]
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

type Parsed = {
  line: number
  project: string | null
  ptype: string | null
  pyear: number | null
  title: string
  ttype: string | null
  feat: string | null
  year: number | null
  dur: number | null
  order: number | null
  cover: string | null
  active: boolean | null
}

export function fakeImport(
  tables: ImportTables,
  payload: unknown,
  dryRun: boolean,
  nextId: (table: 'projects' | 'tracks') => number,
): ImportReport {
  const rows = Array.isArray(payload)
    ? payload
    : ((payload as { rows?: unknown } | null)?.rows as unknown[] | undefined)
  if (!Array.isArray(rows)) throw new Error('HUTE_IMPORT_INVALID')
  const fail = (errors: ImportError[]): ImportReport => ({
    ok: false,
    errors: errors.slice(0, 200),
  })
  if (rows.length === 0) return fail([{ line: null, field: null, issue: 'empty' }])
  if (rows.length > IMPORT_MAX_ROWS)
    return fail([{ line: null, field: null, issue: 'too_many_rows', detail: IMPORT_MAX_ROWS }])

  const errors: ImportError[] = []
  const known = new Set<string>([...IMPORT_COLUMNS, '_line'])
  const unknown = new Set<string>()
  for (const r of rows)
    if (r && typeof r === 'object')
      for (const k of Object.keys(r)) if (!known.has(k)) unknown.add(k)
  for (const k of [...unknown].sort()) errors.push({ line: 1, field: k, issue: 'unknown_column' })

  const parsed: Parsed[] = []
  const projects = new Map<string, { line: number; ptype: string | null; pyear: number | null }>()
  const seen = new Map<string, number>()
  rows.forEach((raw, i) => {
    let line = i + 2
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push({ line, field: null, issue: 'invalid_row' })
      return
    }
    const r = raw as Row
    if (typeof r._line === 'number') line = r._line
    const err = (field: string, issue: ImportError['issue'], detail?: number) =>
      errors.push({ line, field, issue, ...(detail === undefined ? {} : { detail }) })
    const before = errors.length

    const project = cell(r, 'projet')
    if (project && project.length > 120) err('projet', 'too_long', 120)
    const ptype = cell(r, 'type_projet')
    if (ptype && !['album', 'ep', 'single', 'autre'].includes(ptype))
      err('type_projet', 'invalid_value')
    const pyearRaw = cell(r, 'annee_projet')
    const pyear = pyearRaw && /^\d{4}$/.test(pyearRaw) ? Number(pyearRaw) : null
    if (pyearRaw && (pyear === null || pyear < 1990 || pyear > 2100))
      err('annee_projet', 'out_of_range')
    if (!project && (ptype || pyearRaw)) err('projet', 'required')

    const title = cell(r, 'titre')
    if (!title) err('titre', 'required')
    else if (title.length > 120) err('titre', 'too_long', 120)
    const ttype = cell(r, 'type_titre')
    if (ttype && !['solo', 'collaboration', 'freestyle', 'autre'].includes(ttype))
      err('type_titre', 'invalid_value')
    const feat = cell(r, 'featuring')
    if (feat && feat.length > 160) err('featuring', 'too_long', 160)
    const yearRaw = cell(r, 'annee')
    const year = yearRaw && /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null
    if (yearRaw && (year === null || year < 1990 || year > 2100)) err('annee', 'out_of_range')
    const durRaw = cell(r, 'duree_s')
    let dur: number | null = null
    if (durRaw) {
      const mmss = /^(\d{1,3}):([0-5]\d)$/.exec(durRaw)
      dur = /^\d{1,5}$/.test(durRaw)
        ? Number(durRaw)
        : mmss
          ? Number(mmss[1]) * 60 + Number(mmss[2])
          : null
      if (!dur) err('duree_s', 'invalid_value')
    }
    const orderRaw = cell(r, 'ordre')
    if (orderRaw && !/^\d{1,6}$/.test(orderRaw)) err('ordre', 'invalid_value')
    const cover = cell(r, 'pochette_url')
    if (cover && !cover.startsWith('https://')) err('pochette_url', 'not_https')
    const activeRaw = cell(r, 'actif')?.toLowerCase() ?? null
    let active: boolean | null = null
    if (activeRaw) {
      if (['oui', 'true', '1'].includes(activeRaw)) active = true
      else if (['non', 'false', '0'].includes(activeRaw)) active = false
      else err('actif', 'invalid_value')
    }
    if (errors.length > before || !title) return

    if (project) {
      const pk = key(project)
      const entry = projects.get(pk)
      if (!entry) projects.set(pk, { line, ptype, pyear })
      else {
        if (ptype && entry.ptype && ptype !== entry.ptype)
          err('type_projet', 'inconsistent', entry.line)
        if (pyear && entry.pyear && pyear !== entry.pyear)
          err('annee_projet', 'inconsistent', entry.line)
        entry.ptype ??= ptype
        entry.pyear ??= pyear
      }
    }
    const tk = `${project ? key(project) : ''}|${key(title)}`
    const dup = seen.get(tk)
    if (dup !== undefined) return err('titre', 'duplicate', dup)
    seen.set(tk, line)
    parsed.push({
      line,
      project,
      ptype,
      pyear,
      title,
      ttype,
      feat,
      year,
      dur,
      order: orderRaw ? Number(orderRaw) : null,
      cover,
      active,
    })
  })

  // Correspondance avec l'existant.
  const projectByKey = new Map(tables.projects.map((p) => [key(String(p.name)), p]))
  let projectsCreated = 0
  let projectsUpdated = 0
  for (const [pk, entry] of projects) {
    const existing = projectByKey.get(pk)
    if (!existing) projectsCreated++
    else if (
      (entry.ptype && entry.ptype !== existing.project_type) ||
      (entry.pyear && entry.pyear !== existing.release_year)
    )
      projectsUpdated++
  }
  const counts = { created: 0, updated: 0, unchanged: 0 }
  const plan: { row: Parsed; track: Row | undefined }[] = []
  for (const row of parsed) {
    const p = row.project ? projectByKey.get(key(row.project)) : undefined
    const track = tables.tracks.find(
      (tr) =>
        (row.project ? p !== undefined && tr.project_id === p.id : tr.project_id === null) &&
        key(String(tr.title)) === key(row.title),
    )
    if (!track) {
      if (!row.ttype) {
        errors.push({ line: row.line, field: 'type_titre', issue: 'required' })
        continue
      }
      counts.created++
    } else {
      const changed =
        (row.ttype !== null && row.ttype !== track.track_type) ||
        (row.feat !== null && row.feat !== track.featured_artists) ||
        (row.year !== null && row.year !== track.release_year) ||
        (row.dur !== null && row.dur !== track.duration_seconds) ||
        (row.order !== null && row.order !== track.display_order) ||
        (row.cover !== null && row.cover !== track.cover_url) ||
        (row.active !== null && row.active !== track.is_active)
      if (changed) counts.updated++
      else counts.unchanged++
    }
    plan.push({ row, track })
  }
  if (errors.length) return fail(errors)

  const result: ImportReport = {
    ok: true,
    dryRun,
    projects: { created: projectsCreated, updated: projectsUpdated },
    tracks: counts,
  }
  if (dryRun) return result

  // Écriture.
  for (const [pk, entry] of projects) {
    const existing = projectByKey.get(pk)
    const name = parsed.find((r) => r.project && key(r.project) === pk)?.project ?? pk
    if (existing) {
      if (entry.ptype) existing.project_type = entry.ptype
      if (entry.pyear) existing.release_year = entry.pyear
    } else {
      const row: Row = {
        id: nextId('projects'),
        name,
        project_type: entry.ptype,
        release_year: entry.pyear,
        cover_url: null,
        is_active: true,
        display_order: tables.projects.length + 1,
      }
      tables.projects.push(row)
      projectByKey.set(pk, row)
    }
  }
  for (const { row, track } of plan) {
    const fields: Row = {
      ...(row.ttype === null ? {} : { track_type: row.ttype }),
      ...(row.feat === null ? {} : { featured_artists: row.feat }),
      ...(row.year === null ? {} : { release_year: row.year }),
      ...(row.dur === null ? {} : { duration_seconds: row.dur }),
      ...(row.order === null ? {} : { display_order: row.order }),
      ...(row.cover === null ? {} : { cover_url: row.cover }),
      ...(row.active === null ? {} : { is_active: row.active }),
    }
    if (track) Object.assign(track, fields)
    else
      tables.tracks.push({
        id: nextId('tracks'),
        project_id: row.project ? (projectByKey.get(key(row.project))?.id ?? null) : null,
        title: row.title,
        featured_artists: null,
        release_year: null,
        duration_seconds: null,
        cover_url: null,
        is_active: true,
        display_order: tables.tracks.length + 1,
        ...fields,
      })
  }
  return result
}
