// État de navigation transmis par le récapitulatif à la confirmation, juste après un dépôt
// confirmé : la feuille s'affiche sans attendre le réseau. Il survit au rechargement (historique
// du navigateur) ; sans lui (autre appareil, lien copié), la page se charge par le code (DA §7.5).
import type { Duo } from '../../../shared/api-types.ts'

export type SubmittedSetlist = {
  nickname: string
  trackIds: number[]
  guestIds: number[]
  /** ADR-012 : duos envoyés, absents s'il n'y en a pas. */
  duos?: Duo[] | undefined
  /** Défi auquel la set-list a été envoyée (ADR-011), pour la carte de partage. */
  challengeTitle?: string | undefined
}
export type ConfirmationState = { submitted: SubmittedSetlist }

const isIds = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((id) => Number.isSafeInteger(id) && (id as number) > 0)

const isDuos = (value: unknown): value is Duo[] =>
  Array.isArray(value) &&
  value.every(
    (d: unknown) =>
      typeof d === 'object' && d !== null && isIds([(d as Duo).guestId, (d as Duo).trackId]),
  )

/** L'historique peut contenir n'importe quoi : seul un état complet est retenu. */
export function readSubmitted(state: unknown): SubmittedSetlist | null {
  if (typeof state !== 'object' || state === null || !('submitted' in state)) return null
  const value: unknown = state.submitted
  if (typeof value !== 'object' || value === null) return null
  const { nickname, trackIds, guestIds, challengeTitle, duos } = value as Record<string, unknown>
  if (typeof nickname !== 'string' || !isIds(trackIds) || !isIds(guestIds)) return null
  if (nickname === '' || trackIds.length === 0) return null
  return {
    nickname,
    trackIds,
    guestIds,
    ...(isDuos(duos) && duos.length > 0 ? { duos } : {}),
    ...(typeof challengeTitle === 'string' && challengeTitle !== '' ? { challengeTitle } : {}),
  }
}
