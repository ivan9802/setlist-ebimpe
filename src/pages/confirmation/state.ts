// État de navigation transmis par le récapitulatif à la confirmation, juste après un dépôt
// confirmé : la feuille s'affiche sans attendre le réseau. Il survit au rechargement (historique
// du navigateur) ; sans lui (autre appareil, lien copié), la page se charge par le code (DA §7.5).

export type SubmittedSetlist = { nickname: string; trackIds: number[]; guestIds: number[] }
export type ConfirmationState = { submitted: SubmittedSetlist }

const isIds = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((id) => Number.isSafeInteger(id) && (id as number) > 0)

/** L'historique peut contenir n'importe quoi : seul un état complet est retenu. */
export function readSubmitted(state: unknown): SubmittedSetlist | null {
  if (typeof state !== 'object' || state === null || !('submitted' in state)) return null
  const value: unknown = state.submitted
  if (typeof value !== 'object' || value === null) return null
  const { nickname, trackIds, guestIds } = value as Record<string, unknown>
  if (typeof nickname !== 'string' || !isIds(trackIds) || !isIds(guestIds)) return null
  if (nickname === '' || trackIds.length === 0) return null
  return { nickname, trackIds, guestIds }
}
