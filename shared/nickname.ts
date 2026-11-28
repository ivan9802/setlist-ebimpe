// Règles du pseudonyme appliquées à l'identique dans le navigateur et le Worker (RG-PSE-06).
// RG-PSE-02 (longueur), RG-PSE-03 (alphabet) et RG-PSE-07 (données de contact). Les termes
// interdits (RG-PSE-05) ne sont vérifiés que par la base, pour ne pas publier la liste (ADR-006).
// Les valeurs de NicknameIssue sont des clés de message : le Worker les renvoie dans
// `error.fields.nickname`, le navigateur les traduit (lib/messages.fr.ts).
import { NICKNAME_MAX, NICKNAME_MIN } from './constants.ts'

export const NICKNAME_ISSUES = [
  'required',
  'too_short',
  'too_long',
  'charset',
  'no_alnum',
  'phone',
  'link',
  'email',
] as const

export type NicknameIssue = (typeof NICKNAME_ISSUES)[number]

export function isNicknameIssue(value: unknown): value is NicknameIssue {
  return typeof value === 'string' && (NICKNAME_ISSUES as readonly string[]).includes(value)
}

/**
 * RG-PSE-02 : NFC, espaces de début et de fin retirés, espaces multiples réduits à un seul.
 * L'apostrophe typographique des claviers de téléphone (’) devient l'apostrophe droite autorisée
 * par RG-PSE-03 : sans cela, « N’Cho » tapé sur un iPhone serait refusé.
 */
export function normalizeNickname(raw: string): string {
  return raw.normalize('NFC').replace(/[‘’ʼ]/gu, "'").trim().replace(/\s+/gu, ' ')
}

/** RG-PSE-03 : lettres (accentuées comprises), chiffres, espace, `_`, `-`, `.`, `'`. */
const ALPHABET = /^[\p{L}\p{M}\p{Nd} _.'-]+$/u
const ALNUM = /[\p{L}\p{Nd}]/u
const DIGIT = /\p{Nd}/gu
/** RG-PSE-07 : 8 chiffres ou plus, séparés ou non, ressemblent à un numéro de téléphone. */
const PHONE_DIGITS = 8
const LINK = /www|http|\.(com|ci|net|org|fr)$/u
const EMAIL = /gmail|yahoo|hotmail|outlook|icloud/u

/** Première règle enfreinte par le pseudo, ou null s'il est acceptable côté format. */
export function nicknameIssue(raw: string): NicknameIssue | null {
  const value = normalizeNickname(raw)
  if (value === '') return 'required'
  // Longueur en caractères (points de code), comme varchar(24) dans PostgreSQL.
  const length = [...value].length
  if (length > NICKNAME_MAX) return 'too_long'
  if (length < NICKNAME_MIN) return 'too_short'
  if (!ALPHABET.test(value)) return 'charset'
  if (!ALNUM.test(value)) return 'no_alnum'
  if ((value.match(DIGIT) ?? []).length >= PHONE_DIGITS) return 'phone'
  const lower = value.toLowerCase()
  if (LINK.test(lower)) return 'link'
  if (EMAIL.test(lower)) return 'email'
  return null
}
