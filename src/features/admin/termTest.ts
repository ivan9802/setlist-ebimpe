// Test d'un terme avant de l'ajouter (maquette A6) : quels pseudos récents bloquerait-il ? Même
// comparaison que la base (private.squash_text et private.nickname_is_blocked, migration 0002 ;
// docs/moderation/termes-interdits.md §1). Un test unitaire vérifie que les tables de
// correspondance n'ont pas divergé de la migration.
import type { MatchMode } from './data.ts'

/** Chiffres et symboles lus comme des lettres (« c0nn4rd » → « connard »). */
export const LOOKALIKE_FROM = '01345789@$!'
export const LOOKALIKE_TO = 'oieastbgasi'

/** Séparateurs de mots d'un pseudo. */
export const WORD_SEPARATORS = /[ _.'-]+/

/** Équivalent de unaccent pour les lettres qu'on trouve dans un pseudo. */
function unaccent(value: string): string {
  return value
    .replace(/[œŒ]/g, 'oe')
    .replace(/[æÆ]/g, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
}

/**
 * Forme comprimée : minuscules, sans accents, sosies remplacés, lettres répétées ramenées à deux.
 * `strip` retire aussi tout ce qui n'est ni lettre ni chiffre (mode « contenu »).
 */
export function squash(value: string, strip: boolean): string {
  let v = unaccent(value.toLowerCase())
  v = [...v]
    .map((c) => {
      const i = LOOKALIKE_FROM.indexOf(c)
      return i === -1 ? c : LOOKALIKE_TO[i]
    })
    .join('')
  if (strip) v = v.replace(/[^\p{L}\p{N}]/gu, '')
  return v.replace(/(.)\1\1+/gu, '$1$1')
}

/**
 * Vrai si le terme, une fois comprimé comme le fait le trigger blocked_terms_set_squashed, est
 * vide : la base le refuserait (HUTE_TERM_EMPTY). Seul le mode « contenu » retire la ponctuation,
 * donc « *** » est refusé en contenu mais accepté en mot entier.
 */
export function isEmptyTerm(term: string, mode: MatchMode): boolean {
  return squash(term, mode === 'substring') === ''
}

export function isBlockedBy(nickname: string, term: string, mode: MatchMode): boolean {
  // Comme le trigger blocked_terms_set_squashed : le terme n'est dépouillé qu'en mode « contenu ».
  const target = squash(term, mode === 'substring')
  if (!target) return false
  if (mode === 'substring') return squash(nickname, true).includes(target)
  return nickname
    .split(WORD_SEPARATORS)
    .filter(Boolean)
    .some((word) => squash(word, false) === target)
}

/** Pseudos (sans doublon, dans l'ordre reçu) que le terme bloquerait. */
export function blockedNicknames(
  nicknames: readonly string[],
  term: string,
  mode: MatchMode,
): string[] {
  return [...new Set(nicknames.filter((n) => isBlockedBy(n, term, mode)))]
}
