// Catalogue et guests de l'administration (maquettes A3 et A4, RG-CAT-*, RG-GST-*) : lecture,
// création, modification, suppression directes sous RLS. Le journal est tenu par les triggers
// private.audit_row ; une suppression d'un élément déjà choisi est refusée par la base
// (HUTE_ITEM_REFERENCED) : on le désactive à la place.
import { isImageUrl } from '../../../shared/image-url.ts'
import { adminClient } from './client.ts'
import { run, type AdminResult, type Db } from './data.ts'

export const TRACK_TYPES = ['solo', 'collaboration', 'freestyle', 'autre'] as const
export type TrackType = (typeof TRACK_TYPES)[number]
export const PROJECT_TYPES = ['album', 'ep', 'single', 'autre'] as const
export type ProjectType = (typeof PROJECT_TYPES)[number]

export type AdminProject = {
  id: number
  name: string
  type: ProjectType
  year: number | null
  coverUrl: string | null
  isActive: boolean
  displayOrder: number | null
}

export type AdminTrack = {
  id: number
  projectId: number | null
  title: string
  type: TrackType
  featuredArtists: string | null
  year: number | null
  durationS: number | null
  coverUrl: string | null
  isActive: boolean
  displayOrder: number | null
  /** Set-lists valides qui contiennent ce titre (track_stats). */
  selections: number
}

export type AdminGuest = {
  id: number
  name: string
  category: string | null
  description: string | null
  imageUrl: string | null
  /** DEF-34 : origine et autorisation du portrait. */
  imageSource: string | null
  /** DEF-34 : validé pour les images partagées ; null : monogramme sur les PNG. */
  imageValidatedAt: string | null
  referenceUrl: string | null
  isActive: boolean
  displayOrder: number | null
  /** Set-lists valides qui citent ce guest (guest_stats). */
  selections: number
}

type ProjectRow = {
  id: number
  name: string
  project_type: ProjectType
  release_year: number | null
  cover_url: string | null
  is_active: boolean
  display_order: number | null
}

type TrackRow = {
  id: number
  project_id: number | null
  title: string
  track_type: TrackType
  featured_artists: string | null
  release_year: number | null
  duration_seconds: number | null
  cover_url: string | null
  is_active: boolean
  display_order: number | null
}

type GuestRow = {
  id: number
  artist_name: string
  category: string | null
  description: string | null
  image_url: string | null
  image_source: string | null
  image_validated_at: string | null
  reference_url: string | null
  is_active: boolean
  display_order: number | null
}

const PROJECT_COLUMNS = 'id,name,project_type,release_year,cover_url,is_active,display_order'
const TRACK_COLUMNS =
  'id,project_id,title,track_type,featured_artists,release_year,duration_seconds,cover_url,is_active,display_order'
const GUEST_COLUMNS =
  'id,artist_name,category,description,image_url,image_source,image_validated_at,reference_url,is_active,display_order'

/** Ordre d'affichage, puis identifiant : l'ordre que voit le fan. */
const byOrder = <T extends { displayOrder: number | null; id: number }>(a: T, b: T) =>
  (a.displayOrder ?? Number.MAX_SAFE_INTEGER) - (b.displayOrder ?? Number.MAX_SAFE_INTEGER) ||
  a.id - b.id

const toProject = (r: ProjectRow): AdminProject => ({
  id: r.id,
  name: r.name,
  type: r.project_type,
  year: r.release_year,
  coverUrl: r.cover_url,
  isActive: r.is_active,
  displayOrder: r.display_order,
})

const counts = (rows: unknown, key: string): Map<number, number> =>
  new Map((rows as Record<string, number>[]).map((r) => [r[key] ?? 0, r.selections ?? 0]))

export function listProjects(db: Db = adminClient()): Promise<AdminResult<AdminProject[]>> {
  return run(db.from('projects').select(PROJECT_COLUMNS), (rows) =>
    (rows as ProjectRow[]).map(toProject).sort(byOrder),
  )
}

export async function listTracks(db: Db = adminClient()): Promise<AdminResult<AdminTrack[]>> {
  const [tracks, stats] = await Promise.all([
    run(db.from('tracks').select(TRACK_COLUMNS), (rows) => rows as TrackRow[]),
    run(db.from('track_stats').select('track_id,selections'), (rows) => counts(rows, 'track_id')),
  ])
  if (!tracks.ok) return tracks
  if (!stats.ok) return stats
  return {
    ok: true,
    value: tracks.value
      .map((r) => ({
        id: r.id,
        projectId: r.project_id,
        title: r.title,
        type: r.track_type,
        featuredArtists: r.featured_artists,
        year: r.release_year,
        durationS: r.duration_seconds,
        coverUrl: r.cover_url,
        isActive: r.is_active,
        displayOrder: r.display_order,
        selections: stats.value.get(r.id) ?? 0,
      }))
      .sort(byOrder),
  }
}

export async function listGuests(db: Db = adminClient()): Promise<AdminResult<AdminGuest[]>> {
  const [guests, stats] = await Promise.all([
    run(db.from('guests').select(GUEST_COLUMNS), (rows) => rows as GuestRow[]),
    run(db.from('guest_stats').select('guest_id,selections'), (rows) => counts(rows, 'guest_id')),
  ])
  if (!guests.ok) return guests
  if (!stats.ok) return stats
  return {
    ok: true,
    value: guests.value
      .map((r) => ({
        id: r.id,
        name: r.artist_name,
        category: r.category,
        description: r.description,
        imageUrl: r.image_url,
        imageSource: r.image_source,
        imageValidatedAt: r.image_validated_at,
        referenceUrl: r.reference_url,
        isActive: r.is_active,
        displayOrder: r.display_order,
        selections: stats.value.get(r.id) ?? 0,
      }))
      .sort(byOrder),
  }
}

// ---------------------------------------------------------------------------------------------
// Formulaires : texte saisi → ligne de la base, avec les contraintes des tables (migration 0001)
// ---------------------------------------------------------------------------------------------

export type FormErrors<K extends string> = Partial<Record<K, FieldIssue>>
export type FieldIssue =
  | 'required'
  | 'too_long'
  | 'year'
  | 'positive'
  | 'integer'
  | 'https'
  | 'image'
  | 'validation_needs_image'

const text = (v: string) => v.trim()
const optional = (v: string) => text(v) || null

function checkText<K extends string>(
  errors: FormErrors<K>,
  key: K,
  value: string,
  max: number,
  required: boolean,
) {
  const v = text(value)
  if (required && !v) errors[key] = 'required'
  else if (v.length > max) errors[key] = 'too_long'
}

function parseInteger<K extends string>(
  errors: FormErrors<K>,
  key: K,
  value: string,
  check: (n: number) => FieldIssue | null,
): number | null {
  const v = text(value)
  if (!v) return null
  const n = Number(v)
  if (!Number.isInteger(n)) {
    errors[key] = 'integer'
    return null
  }
  const issue = check(n)
  if (issue) errors[key] = issue
  return n
}

const year = (n: number): FieldIssue | null => (n < 1990 || n > 2100 ? 'year' : null)
const positive = (n: number): FieldIssue | null => (n <= 0 ? 'positive' : null)

function checkUrl<K extends string>(errors: FormErrors<K>, key: K, value: string) {
  const v = text(value)
  if (v && !/^https:\/\/\S+$/.test(v)) errors[key] = 'https'
}

/** Pochette ou portrait : https://… ou chemin du site /images/… (shared/image-url.ts). */
function checkImageUrl<K extends string>(errors: FormErrors<K>, key: K, value: string) {
  const v = text(value)
  if (v && !isImageUrl(v)) errors[key] = 'image'
}

export type TrackForm = {
  title: string
  projectId: string
  type: TrackType
  featuredArtists: string
  year: string
  durationS: string
  coverUrl: string
  displayOrder: string
  isActive: boolean
}

export function trackForm(t: AdminTrack | null): TrackForm {
  return {
    title: t?.title ?? '',
    projectId: t?.projectId == null ? '' : String(t.projectId),
    type: t?.type ?? 'solo',
    featuredArtists: t?.featuredArtists ?? '',
    year: t?.year == null ? '' : String(t.year),
    durationS: t?.durationS == null ? '' : String(t.durationS),
    coverUrl: t?.coverUrl ?? '',
    displayOrder: t?.displayOrder == null ? '' : String(t.displayOrder),
    isActive: t?.isActive ?? true,
  }
}

export function trackRow(form: TrackForm): {
  errors: FormErrors<keyof TrackForm>
  row: Omit<TrackRow, 'id'> | null
} {
  const errors: FormErrors<keyof TrackForm> = {}
  checkText(errors, 'title', form.title, 120, true)
  checkText(errors, 'featuredArtists', form.featuredArtists, 160, false)
  checkImageUrl(errors, 'coverUrl', form.coverUrl)
  const release = parseInteger(errors, 'year', form.year, year)
  const duration = parseInteger(errors, 'durationS', form.durationS, positive)
  const order = parseInteger(errors, 'displayOrder', form.displayOrder, () => null)
  if (Object.keys(errors).length > 0) return { errors, row: null }
  return {
    errors,
    row: {
      project_id: form.projectId ? Number(form.projectId) : null,
      title: text(form.title),
      track_type: form.type,
      featured_artists: optional(form.featuredArtists),
      release_year: release,
      duration_seconds: duration,
      cover_url: optional(form.coverUrl),
      is_active: form.isActive,
      display_order: order,
    },
  }
}

export type ProjectForm = {
  name: string
  type: ProjectType
  year: string
  coverUrl: string
  displayOrder: string
  isActive: boolean
}

export function projectForm(p: AdminProject | null): ProjectForm {
  return {
    name: p?.name ?? '',
    type: p?.type ?? 'album',
    year: p?.year == null ? '' : String(p.year),
    coverUrl: p?.coverUrl ?? '',
    displayOrder: p?.displayOrder == null ? '' : String(p.displayOrder),
    isActive: p?.isActive ?? true,
  }
}

export function projectRow(form: ProjectForm): {
  errors: FormErrors<keyof ProjectForm>
  row: Omit<ProjectRow, 'id'> | null
} {
  const errors: FormErrors<keyof ProjectForm> = {}
  checkText(errors, 'name', form.name, 120, true)
  checkImageUrl(errors, 'coverUrl', form.coverUrl)
  const release = parseInteger(errors, 'year', form.year, year)
  const order = parseInteger(errors, 'displayOrder', form.displayOrder, () => null)
  if (Object.keys(errors).length > 0) return { errors, row: null }
  return {
    errors,
    row: {
      name: text(form.name),
      project_type: form.type,
      release_year: release,
      cover_url: optional(form.coverUrl),
      is_active: form.isActive,
      display_order: order,
    },
  }
}

export type GuestForm = {
  name: string
  category: string
  description: string
  imageUrl: string
  imageSource: string
  /** DEF-34 : case « validé pour les images partagées ». */
  imageValidated: boolean
  referenceUrl: string
  isActive: boolean
}

export function guestForm(g: AdminGuest | null): GuestForm {
  return {
    name: g?.name ?? '',
    category: g?.category ?? '',
    description: g?.description ?? '',
    imageUrl: g?.imageUrl ?? '',
    imageSource: g?.imageSource ?? '',
    imageValidated: g?.imageValidatedAt != null,
    referenceUrl: g?.referenceUrl ?? '',
    isActive: g?.isActive ?? true,
  }
}

/**
 * Ligne à écrire. `previous` : le guest avant modification. Une validation déjà donnée garde sa date
 * si le portrait ne change pas ; sinon elle prend la date du jour (la base retire d'elle-même la
 * validation d'un portrait remplacé sans nouvelle validation, DEF-34).
 */
export function guestRow(
  form: GuestForm,
  previous: AdminGuest | null = null,
  now: () => string = () => new Date().toISOString(),
): {
  errors: FormErrors<keyof GuestForm>
  row: Omit<GuestRow, 'id' | 'display_order'> | null
} {
  const errors: FormErrors<keyof GuestForm> = {}
  checkText(errors, 'name', form.name, 80, true)
  checkText(errors, 'category', form.category, 40, false)
  checkText(errors, 'description', form.description, 200, false)
  checkImageUrl(errors, 'imageUrl', form.imageUrl)
  // DEF-34 : valider demande un portrait et sa source (origine, autorisation).
  checkText(errors, 'imageSource', form.imageSource, 300, form.imageValidated)
  if (form.imageValidated && !text(form.imageUrl)) errors.imageValidated = 'validation_needs_image'
  checkUrl(errors, 'referenceUrl', form.referenceUrl)
  if (Object.keys(errors).length > 0) return { errors, row: null }
  const imageUrl = optional(form.imageUrl)
  const kept = previous?.imageValidatedAt && previous.imageUrl === imageUrl
  return {
    errors,
    row: {
      artist_name: text(form.name),
      category: optional(form.category),
      description: optional(form.description),
      image_url: imageUrl,
      image_source: optional(form.imageSource),
      image_validated_at: form.imageValidated ? (kept ? previous.imageValidatedAt : now()) : null,
      reference_url: optional(form.referenceUrl),
      is_active: form.isActive,
    },
  }
}

// ---------------------------------------------------------------------------------------------
// Écritures
// ---------------------------------------------------------------------------------------------

type Table = 'projects' | 'tracks' | 'guests'

/** Création (id absent) ou modification d'une ligne. */
export function saveRow(
  table: Table,
  row: Record<string, unknown>,
  id: number | null,
  db: Db = adminClient(),
): Promise<AdminResult<null>> {
  const query = id === null ? db.from(table).insert(row) : db.from(table).update(row).eq('id', id)
  return run(query, () => null)
}

export function deleteRow(
  table: Table,
  id: number,
  db: Db = adminClient(),
): Promise<AdminResult<null>> {
  return run(db.from(table).delete().eq('id', id), () => null)
}

/**
 * Monter ou descendre un guest (maquette A4, « ↑ ↓ ») : échange d'ordre avec son voisin. Les
 * ordres manquants sont d'abord renumérotés 1, 2, 3… dans l'ordre affiché.
 */
export async function moveGuest(
  guests: readonly AdminGuest[],
  id: number,
  direction: -1 | 1,
  db: Db = adminClient(),
): Promise<AdminResult<null>> {
  const index = guests.findIndex((g) => g.id === id)
  const other = guests[index + direction]
  if (index === -1 || !other) return { ok: true, value: null }
  const order = guests.map((g) => g.id)
  ;[order[index], order[index + direction]] = [other.id, id]
  for (const [i, guestId] of order.entries()) {
    const current = guests.find((g) => g.id === guestId)
    if (current?.displayOrder === i + 1) continue
    const result = await saveRow('guests', { display_order: i + 1 }, guestId, db)
    if (!result.ok) return result
  }
  return { ok: true, value: null }
}
