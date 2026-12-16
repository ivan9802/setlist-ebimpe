// Gardes de la frontière publique (architecture §5.1.1 et §5.6), appliquées avant tout appel
// externe : type de contenu, origine, taille du corps (lue en flux, jamais au-delà de la limite).
import type { Env } from './env.ts'
import { AppError } from './errors.ts'

/** Taille maximale d'une soumission : 30 titres, 10 guests et 10 duos tiennent en 4 Ko (testé). */
export const MAX_BODY_BYTES = 4096

export function assertJsonContentType(request: Request): void {
  const type = request.headers.get('content-type') ?? ''
  if (!/^application\/json\s*(;|$)/i.test(type)) throw new AppError('validation')
}

/**
 * Origines admises : celle du Worker lui-même (même origine) et la liste ALLOWED_ORIGINS
 * (séparées par des virgules), utile quand le site est servi sous un autre nom de domaine.
 * Un navigateur envoie toujours Origin sur un POST ; son absence trahit un client hors navigateur.
 */
export function assertAllowedOrigin(request: Request, env: Env): void {
  const origin = request.headers.get('origin')
  if (!origin) throw new AppError('forbidden_origin')
  const allowed = new Set(
    (env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((value) => value.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  )
  allowed.add(new URL(request.url).origin)
  if (!allowed.has(origin)) throw new AppError('forbidden_origin')
}

/** Lit le corps sans jamais dépasser MAX_BODY_BYTES, même si Content-Length ment ou manque. */
export async function readBody(request: Request, limit = MAX_BODY_BYTES): Promise<string> {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (declared > limit) throw new AppError('payload_too_large')
  if (!request.body) return ''

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      throw new AppError('payload_too_large')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)
}
