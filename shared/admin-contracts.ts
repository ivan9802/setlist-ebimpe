// Contrats des procédures admin du lot 4 (architecture §5.3, « Fonctions admin »).
// Source : supabase/migrations/20261129000100_admin_lot4.sql. La cohérence est vérifiée par
// tests/unit/sql-contracts.test.ts.

import type { ShareChannel } from './api-types.ts'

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
