// Recherche et filtres du catalogue, en mémoire, sans appel serveur (UC-02, architecture §4.2).
// Fonctions pures : elles ne dépendent ni de React ni du DOM.
import type { Catalog, CatalogProject, CatalogTrack, TrackType } from '../../../shared/api-types.ts'

/** Valeur de filtre pour les titres sans projet (RG-CAT-02), aussi utilisée dans l'adresse. */
export const NO_PROJECT = 'hors-projet'
export const NO_PROJECT_NAME = 'Hors projet'

export type ProjectFilter = number | typeof NO_PROJECT

/**
 * Dans un groupe, les valeurs se cumulent (« ou ») ; entre les groupes, elles se combinent (« et »).
 * `popular` : seulement les titres les plus choisis, dans l'ordre du classement.
 */
export type TrackFilters = { projects: ProjectFilter[]; types: TrackType[]; popular?: boolean }

/** Groupe unique des titres les plus choisis, aussi utilisé dans l'adresse (?populaires=1). */
export const POPULAR = 'populaires'

export const NO_FILTERS: TrackFilters = { projects: [], types: [] }

export const TRACK_TYPES: readonly TrackType[] = ['solo', 'collaboration', 'freestyle', 'autre']

export type IndexedTrack = CatalogTrack & { readonly searchKey: string }

/**
 * Forme de comparaison (RG-CAT-05) : sans accents ni ligatures, en minuscules, apostrophes
 * retirées (« I’m » → « im »), autre ponctuation remplacée par une espace.
 */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .toLowerCase()
    .replace(/['’ʼ`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * Prépare le catalogue une fois, au chargement : la recherche ne recalcule rien à la frappe.
 * On cherche dans le titre, le featuring et le nom du projet (« Didi B », « Sorry I'm Bad »).
 */
export function indexCatalog(
  catalog: Pick<Catalog, 'tracks'> & Partial<Pick<Catalog, 'projects'>>,
): IndexedTrack[] {
  const projectNames = new Map(catalog.projects?.map((p) => [p.id, p.name]))
  return catalog.tracks.map((track) => ({
    ...track,
    searchKey: normalizeSearch(
      [
        track.title,
        track.featuredArtists ?? '',
        track.projectId === null ? '' : (projectNames.get(track.projectId) ?? ''),
      ].join(' '),
    ),
  }))
}

const projectKey = (track: CatalogTrack): ProjectFilter => track.projectId ?? NO_PROJECT

/**
 * Titres correspondant à la recherche et aux filtres, dans l'ordre du catalogue ; avec
 * « Les plus choisis » et un classement (`ranking`, identifiants du plus choisi au moins choisi),
 * seulement les titres classés, dans l'ordre du classement. Sans classement, ce filtre est ignoré.
 */
export function searchTracks(
  index: readonly IndexedTrack[],
  query: string,
  filters: TrackFilters,
  ranking: readonly number[] | null = null,
): IndexedTrack[] {
  const words = normalizeSearch(query).split(' ').filter(Boolean)
  const projects = new Set<ProjectFilter>(filters.projects)
  const types = new Set<TrackType>(filters.types)
  const rank = filters.popular && ranking ? new Map(ranking.map((id, i) => [id, i])) : null
  const found = index.filter(
    (track) =>
      (rank === null || rank.has(track.id)) &&
      (projects.size === 0 || projects.has(projectKey(track))) &&
      (types.size === 0 || types.has(track.type)) &&
      words.every((word) => track.searchKey.includes(word)),
  )
  return rank ? found.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0)) : found
}

export type TrackGroup<T extends CatalogTrack = IndexedTrack> = {
  key: ProjectFilter | typeof POPULAR
  name: string
  project: CatalogProject | null
  tracks: T[]
}

/**
 * Regroupe par projet, dans l'ordre des projets du catalogue, « Hors projet » en dernier.
 * Un titre dont le projet est inconnu ou inactif est rangé « Hors projet ». Aucun groupe vide.
 */
export function groupByProject<T extends CatalogTrack>(
  tracks: readonly T[],
  projects: readonly CatalogProject[],
): TrackGroup<T>[] {
  const groups = new Map<ProjectFilter, TrackGroup<T>>()
  for (const project of projects) {
    groups.set(project.id, { key: project.id, name: project.name, project, tracks: [] })
  }
  const orphans: TrackGroup<T> = {
    key: NO_PROJECT,
    name: NO_PROJECT_NAME,
    project: null,
    tracks: [],
  }
  for (const track of tracks) {
    const group = track.projectId === null ? undefined : groups.get(track.projectId)
    ;(group ?? orphans).tracks.push(track)
  }
  return [...groups.values(), orphans].filter((g) => g.tracks.length > 0)
}

export function hasActiveFilters(filters: TrackFilters): boolean {
  return filters.projects.length > 0 || filters.types.length > 0 || filters.popular === true
}

// Les filtres vivent aussi dans l'adresse (architecture §4.4) :
// ?projet=2,hors-projet&type=solo&populaires=1

const PROJECT_PARAM = 'projet'
const TYPE_PARAM = 'type'

const unique = <T>(values: T[]) => [...new Set(values)]

export function filtersFromParams(params: URLSearchParams): TrackFilters {
  const list = (name: string) => (params.get(name) ?? '').split(',').filter(Boolean)
  const projects = list(PROJECT_PARAM).flatMap((value): ProjectFilter[] => {
    if (value === NO_PROJECT) return [NO_PROJECT]
    const id = Number(value)
    return Number.isInteger(id) && id > 0 ? [id] : []
  })
  const types = list(TYPE_PARAM).filter((value): value is TrackType =>
    (TRACK_TYPES as readonly string[]).includes(value),
  )
  return {
    projects: unique(projects),
    types: unique(types),
    ...(params.get(POPULAR) === '1' ? { popular: true } : {}),
  }
}

export function filtersToParams(filters: TrackFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.projects.length > 0) params.set(PROJECT_PARAM, filters.projects.join(','))
  if (filters.types.length > 0) params.set(TYPE_PARAM, filters.types.join(','))
  if (filters.popular) params.set(POPULAR, '1')
  return params
}
