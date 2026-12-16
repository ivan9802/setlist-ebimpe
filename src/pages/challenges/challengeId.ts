/** Identifiant de défi lu dans l'adresse : entier de 1 à 32 767, sinon null. */
export function challengeIdOf(param: string | undefined): number | null {
  if (!param || !/^[1-9][0-9]{0,4}$/.test(param)) return null
  const id = Number(param)
  return id <= 32_767 ? id : null
}
