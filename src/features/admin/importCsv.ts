// Import CSV du catalogue (maquette A3b, UC-13, RG-CAT-06, RG-CAT-07, CA-20). Le navigateur lit le
// fichier (papaparse, en-têtes en première ligne, séparateur détecté) et envoie les lignes telles
// quelles à admin_import_catalog : la base valide tout, compte les créations et mises à jour, et
// n'écrit rien tant qu'une ligne est invalide. L'aperçu est un essai à blanc (p_dry_run).
import Papa from 'papaparse'
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_ROWS,
  type ImportColumn,
  type ImportError,
  type ImportReport,
  type ImportRow,
} from '../../../shared/admin-contracts.ts'
import MODEL from '../../../docs/modele-import-catalogue.csv?raw'
import { adminClient } from './client.ts'
import { run, type AdminResult, type Db } from './data.ts'

export { IMPORT_MAX_ROWS }

/** Modèle à télécharger : celui de la documentation, pour qu'ils ne divergent jamais. */
export const IMPORT_MODEL = MODEL

/** Taille maximale du fichier lu : 1 000 lignes tiennent largement dans 1 Mo. */
export const IMPORT_MAX_BYTES = 1024 * 1024

export type ParsedCsv = {
  /** Lignes non vides, chacune avec son numéro de ligne dans le fichier (`_line`). */
  rows: ImportRow[]
  /** En-têtes lus, dans l'ordre du fichier. */
  headers: string[]
  /**
   * Fichier mal formé (guillemet non fermé ou mal placé) : papaparse a deviné la suite et les
   * lignes ne sont pas fiables. Rien n'est envoyé à la base, l'aperçu affiche ce message.
   */
  malformed: Malformed | null
}

export type Malformed = {
  /** Ligne du fichier où commence le problème. */
  line: number
  /** `unclosed` : guillemet ouvert jamais refermé ; `misplaced` : texte collé après un guillemet. */
  issue: 'unclosed' | 'misplaced'
}

const BREAK = /\r\n|\r|\n/g

/** Nombre de retours à la ligne d'un texte, quelle que soit leur forme (Windows, Unix, Mac). */
const breaks = (text: string) => text.match(BREAK)?.length ?? 0

/**
 * Lit le CSV. Une ligne entièrement vide est ignorée, mais les numéros de ligne restent ceux du
 * fichier ouvert dans un éditeur (en-tête en ligne 1), pour que les erreurs renvoyées par la base
 * pointent au bon endroit, même quand une cellule entre guillemets contient des retours à la ligne.
 */
export function parseCatalogCsv(text: string): ParsedCsv {
  const source = text.replace(/^\uFEFF/, '')
  let headerBreaks = 0
  const result = Papa.parse<Record<string, string | string[]>>(source, {
    header: true,
    skipEmptyLines: false,
    transformHeader: (header) => {
      headerBreaks += breaks(header)
      return header.trim()
    },
  })
  const rows: ImportRow[] = []
  // Un enregistrement occupe une ligne, plus une par retour à la ligne dans ses cellules.
  let line = 2 + headerBreaks
  for (const raw of result.data) {
    const start = line
    const row: Record<string, string> = {}
    for (const [key, value] of Object.entries(raw)) {
      // Cellules en trop sur une ligne : papaparse les range sous __parsed_extra. Elles ne sont
      // pas envoyées, mais leurs retours à la ligne comptent.
      if (key === '__parsed_extra' && Array.isArray(value)) {
        for (const extra of value) line += breaks(extra)
        continue
      }
      if (typeof value !== 'string') continue
      line += breaks(value)
      row[key] = value
    }
    line += 1
    if (Object.values(row).every((v) => v.trim() === '')) continue
    rows.push({ ...row, _line: start } as ImportRow)
  }
  // Seules les erreurs de guillemets rendent la lecture douteuse. Les cellules en trop ou en
  // moins (FieldMismatch) et le séparateur non détecté sont laissés à la base, qui les signale
  // ligne par ligne.
  const quotes = result.errors.find((e) => e.type === 'Quotes')
  const malformed: Malformed | null = quotes
    ? {
        line: 1 + breaks(source.slice(0, quotes.index ?? 0)),
        issue: quotes.code === 'MissingQuotes' ? 'unclosed' : 'misplaced',
      }
    : null
  return { rows, headers: result.meta.fields ?? [], malformed }
}

export function importCatalog(
  rows: readonly ImportRow[],
  dryRun: boolean,
  db: Db = adminClient(),
): Promise<AdminResult<ImportReport>> {
  return run(
    db.rpc('admin_import_catalog', { p_payload: { rows }, p_dry_run: dryRun }),
    (data) => data as ImportReport,
  )
}

/** Lignes du fichier qui portent au moins une erreur. */
export function errorLines(errors: readonly ImportError[]): Set<number> {
  return new Set(errors.flatMap((e) => (e.line === null || e.line === 1 ? [] : [e.line])))
}

const VALUES: Partial<Record<ImportColumn, string>> = {
  type_projet: 'album, ep, single, autre',
  type_titre: 'solo, collaboration, freestyle, autre',
  actif: 'oui ou non',
  duree_s: 'des secondes (201) ou des minutes (3:21)',
  ordre: 'un entier positif',
}

const isColumn = (field: string | null): field is ImportColumn =>
  field !== null && (IMPORT_COLUMNS as readonly string[]).includes(field)

/** Message en français d'une erreur d'import (maquette A3b : « Le titre est vide. »). */
export function describeIssue(e: ImportError, row?: ImportRow): string {
  const field = e.field ?? ''
  const cell = isColumn(e.field) && row ? row[e.field]?.trim() : undefined
  switch (e.issue) {
    case 'empty':
      return 'Le fichier ne contient aucune ligne.'
    case 'too_many_rows':
      return `Le fichier dépasse ${e.detail ?? IMPORT_MAX_ROWS} lignes : coupe-le en plusieurs imports.`
    case 'unknown_column':
      return `Colonne « ${field} » inconnue. Colonnes attendues : ${IMPORT_COLUMNS.join(', ')}.`
    case 'invalid_row':
      return 'Ligne illisible.'
    case 'required':
      return field === 'titre'
        ? 'Le titre est vide.'
        : field === 'projet'
          ? 'Le projet est vide alors que son type ou son année est rempli.'
          : `La colonne « ${field} » est obligatoire pour un nouveau titre.`
    case 'too_long':
      return e.detail ? `Trop long : ${e.detail} caractères au plus.` : 'Trop long.'
    case 'invalid_value': {
      const allowed = isColumn(e.field) ? VALUES[e.field] : undefined
      const what = cell ? `« ${cell} » n’est pas une valeur reconnue.` : 'Valeur non reconnue.'
      return allowed ? `${what} Valeurs : ${allowed}.` : what
    }
    case 'out_of_range':
      return 'Année hors de la plage acceptée (1990 à 2100).'
    case 'not_https':
      return 'Pochette : chemin /images/… (.webp, .png ou .jpg) ou adresse https:// attendu.'
    case 'duplicate':
      return e.detail
        ? `Ce titre apparaît déjà ligne ${e.detail} pour le même projet.`
        : 'Ce titre apparaît deux fois pour le même projet.'
    case 'inconsistent':
      return e.detail
        ? `Différent de la ligne ${e.detail} pour le même projet.`
        : 'Différent d’une autre ligne du même projet.'
  }
}
