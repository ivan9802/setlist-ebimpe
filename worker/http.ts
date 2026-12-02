import { API_SECURITY_HEADERS } from '../shared/security-headers.ts'

/**
 * Réponse JSON de l'API : jamais mise en cache, type MIME strict, en-têtes de sécurité des réponses
 * dynamiques (architecture §5.1.1, headers). Pas d'en-tête CORS : l'API ne sert que la même origine.
 */
export function json(body: unknown, status = 200, extra?: HeadersInit): Response {
  return jsonText(JSON.stringify(body), status, extra)
}

/** Comme `json`, pour un corps déjà sérialisé (lectures servies depuis le cache du Worker). */
export function jsonText(text: string, status = 200, extra?: HeadersInit): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cross-origin-resource-policy': 'same-origin',
    'x-robots-tag': 'noindex',
    ...API_SECURITY_HEADERS,
  })
  if (extra) new Headers(extra).forEach((value, key) => headers.set(key, value))
  return new Response(text, { status, headers })
}
