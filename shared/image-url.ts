// Adresse d'une image du catalogue (pochette, portrait) : https://… ou chemin du site /images/…
// (audit de production T-26 : images servies par Cloudflare depuis public/images/).
// Même motif, caractère pour caractère, que les contraintes de
// supabase/migrations/20261130000100_image_paths.sql (vérifié par tests/unit/sql-contracts.test.ts).
export const IMAGE_URL_PATTERN = String.raw`^(https://\S+|/images/[A-Za-z0-9_-][A-Za-z0-9._-]*(/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\.(webp|png|jpe?g))$`

const IMAGE_URL = new RegExp(IMAGE_URL_PATTERN)

export function isImageUrl(value: string): boolean {
  return IMAGE_URL.test(value)
}
