// Contrats des procédures admin du lot 4 (architecture §5.3, « Fonctions admin »).
// Source : supabase/migrations/20261129000100_admin_lot4.sql. La cohérence est vérifiée par
// tests/unit/sql-contracts.test.ts.

import type { ChallengeFocus, ChallengeKind, ShareChannel } from './api-types.ts'

/** En-têtes du CSV d'import, dans l'ordre du modèle `docs/modele-import-catalogue.csv`. */
export const IMPORT_COLUMNS = [
  'projet',
  'type_projet',
  'annee_projet',
  'titre',
  'type_titre',
  'featuring',
  'annee',
  'duree_s',
  'ordre',
  'pochette_url',
  'actif',
] as const
export type ImportColumn = (typeof IMPORT_COLUMNS)[number]

export const IMPORT_MAX_ROWS = 1000

/**
 * Une ligne du CSV telle que papaparse la lit (`header: true`), avec en option son numéro de
 * ligne dans le fichier. Sans `_line`, l'élément N du tableau est la ligne N + 1 du fichier.
 */
export type ImportRow = Partial<Record<ImportColumn, string>> & { _line?: number }

/** Clés de message des erreurs d'import, renvoyées dans `errors[].issue`. */
export const IMPORT_ISSUES = [
  'empty',
  'too_many_rows',
  'unknown_column',
  'invalid_row',
  'required',
  'too_long',
  'invalid_value',
  'out_of_range',
  'not_https',
  'duplicate',
  'inconsistent',
] as const
export type ImportIssue = (typeof IMPORT_ISSUES)[number]

export type ImportError = {
  /** Ligne du fichier (1 = en-tête) ; null pour une erreur qui porte sur tout le fichier. */
  line: number | null
  field: ImportColumn | string | null
  issue: ImportIssue
  /**
   * `too_long` : longueur maximale. `duplicate` et `inconsistent` : ligne en conflit.
   * `too_many_rows` : nombre de lignes maximal.
   */
  detail?: number
}

/** Réponse de `admin_import_catalog(p_payload, p_dry_run)`. */
export type ImportReport =
  | {
      ok: true
      dryRun: boolean
      projects: { created: number; updated: number }
      tracks: { created: number; updated: number; unchanged: number }
    }
  | { ok: false; errors: ImportError[] }

/** Réponse de `admin_dashboard()`. Jours et heures en heure d'Abidjan. */
export type AdminDashboard = {
  computedAt: string
  timezone: 'Africa/Abidjan'
  campaign: { isOpen: boolean; opensAt: string | null; closesAt: string | null }
  totals: { participations: number; excluded: number; pending: number; shares: number }
  byDay: { day: string; participations: number; excluded: number }[]
  /** Toujours 24 entrées, de 0 à 23. */
  byHour: { hour: number; participations: number }[]
  /** Secondes (D-2) ; null tant qu'aucune durée n'est mesurée. */
  composeDuration: { samples: number; median: number | null; q1: number | null; q3: number | null }
  shares: Record<ShareChannel, number>
  topTracks: { id: number; title: string; selections: number; firstPositions: number }[]
  topGuests: { id: number; name: string; selections: number }[]
}

// ---------------------------------------------------------------------------------------------
// Défis quotidiens (ADR-010). Source : migration des défis (sprint 1). Les dates sont des
// chaînes ISO 8601 ; l'écran les saisit et les affiche en heure d'Abidjan.
// ---------------------------------------------------------------------------------------------

/** État stocké d'un défi. */
export const CHALLENGE_STATES = ['draft', 'scheduled', 'cancelled'] as const
export type ChallengeState = (typeof CHALLENGE_STATES)[number]

/** État affiché à l'admin : l'état stocké, précisé par l'heure (`private.challenge_status`). */
export const CHALLENGE_STATUSES = [
  'draft',
  'scheduled',
  'active',
  'completed',
  'cancelled',
] as const
export type ChallengeStatus = (typeof CHALLENGE_STATUSES)[number]

/** Un défi dans `admin_list_challenges()`, du plus récent au plus ancien. */
export type AdminChallenge = {
  id: number
  title: string
  description: string
  focus: ChallengeFocus
  state: ChallengeState
  status: ChallengeStatus
  startsAt: string | null
  endsAt: string | null
  createdAt: string
  /** Participations valides et exclues rattachées au défi (lecture directe, pas l'instantané). */
  participations: { valid: number; excluded: number }
  /** ADR-015. Absent avant la migration des votes : 'setlist'. */
  kind?: ChallengeKind
  /** ADR-013. Absent avant la migration des votes : la valeur de `kind`. */
  seriesKey?: string
  /** ADR-014 : options d'un vote, dans l'ordre ; vide pour un défi `setlist`. */
  options?: AdminChallengeOption[]
}

/** Une option d'un vote vue par l'admin. Exactement une cible : `guestId` ou `trackId`. */
export type AdminChallengeOption = {
  id: number
  position: number
  guestId: number | null
  trackId: number | null
  label: string
}

/** Une participation à un vote, pour la modération (`admin_list_responses`). Aucune donnée personnelle. */
export type AdminChallengeResponse = {
  id: number
  optionId: number
  status: 'valid' | 'excluded'
  createdAt: string
}

/** Corps de `admin_save_challenge(p_id, p_title, p_description, p_starts_at, p_ends_at, p_focus)`. */
export type ChallengeInput = {
  /** null pour une création. */
  id: number | null
  title: string
  description: string
  /** Facultatif : 'tracks' par défaut (sprint G3). Ne vaut que pour `setlist`. */
  focus?: ChallengeFocus
  /** Facultatif : 'setlist' par défaut. Figé à la publication (ADR-015). */
  kind?: ChallengeKind
  /** Facultatif : la valeur de `kind` par défaut ; `setlist` impose 'setlist' (ADR-013). */
  seriesKey?: string
  startsAt: string | null
  endsAt: string | null
}

/**
 * Codes SQL des procédures de défis et leur clé de message admin. Une modification n'est permise
 * que sur un brouillon ou un défi programmé pas encore ouvert.
 */
export const CHALLENGE_SQL_ERRORS = {
  HUTE_FORBIDDEN: 'forbidden',
  HUTE_NOT_FOUND: 'not_found',
  HUTE_CHALLENGE_INVALID: 'invalid',
  HUTE_CHALLENGE_OVERLAP: 'overlap',
  HUTE_CHALLENGE_LOCKED: 'locked',
  HUTE_CHALLENGE_HAS_ENTRIES: 'has_entries',
  /** ADR-015 : options absentes, en trop, d'une mauvaise cible ou inactives. */
  HUTE_CHALLENGE_OPTIONS_INVALID: 'options',
} as const
export type ChallengeFailure = (typeof CHALLENGE_SQL_ERRORS)[keyof typeof CHALLENGE_SQL_ERRORS]
