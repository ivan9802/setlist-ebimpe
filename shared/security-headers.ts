// En-têtes de sécurité : source unique (architecture §5.1.2, §9 et §14 ; plan, tâche 3.4).
// - Pages et fichiers statiques : `_headers` généré au build (vite.config.ts) à partir de
//   `securityHeaders()`, appliqué par Cloudflare aux fichiers servis.
// - Pages renvoyées par le Worker (/t/:code) : les mêmes en-têtes, complétés si le fichier
//   statique ne les a pas déjà posés.
// - Réponses JSON de l'API : `API_SECURITY_HEADERS`, une CSP qui n'autorise rien.
// La CSP n'autorise ni 'unsafe-inline' ni 'unsafe-eval' : aucun script ni style en ligne.

/** Origines externes connues au build (variables VITE_*), facultatives. */
export type ExternalSources = {
  /** URL du projet Supabase (lecture des fonctions publiques, images de Storage). */
  supabaseUrl?: string | undefined
  /** DSN Sentry (envoi des erreurs) ; seul son hôte est retenu. */
  sentryDsn?: string | undefined
}

/** Turnstile : script du widget et cadre de la vérification (RG-VAL-04). */
export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com'

/** Origine d'une URL absolue http(s), ou null (URL relative comme /__mock__, vide ou invalide). */
export function originOf(url: string | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : null
  } catch {
    return null
  }
}

export function contentSecurityPolicy({ supabaseUrl, sentryDsn }: ExternalSources = {}): string {
  const supabase = originOf(supabaseUrl)
  const sentry = originOf(sentryDsn)
  const directives: [string, ...(string | null)[]][] = [
    ['default-src', "'self'"],
    ['script-src', "'self'", TURNSTILE_ORIGIN],
    ['style-src', "'self'"],
    // data: : grain du fond (SVG en ligne dans le CSS) et rendu de la carte PNG (html-to-image) ;
    // blob: : téléchargement de la carte.
    ['img-src', "'self'", 'data:', 'blob:', supabase],
    ['font-src', "'self'", 'data:'],
    ['connect-src', "'self'", supabase, sentry],
    ['frame-src', TURNSTILE_ORIGIN],
    ['worker-src', "'self'"],
    ['manifest-src', "'self'"],
    ['media-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['frame-ancestors', "'none'"],
  ]
  return directives
    .map(([name, ...sources]) => [name, ...new Set(sources.filter(Boolean))].join(' '))
    .join('; ')
}

/** En-têtes des pages et des fichiers statiques. */
export function securityHeaders(sources: ExternalSources = {}): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy(sources),
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy':
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), browsing-topics=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  }
}

/** En-têtes des réponses JSON de l'API : rien ne doit s'y exécuter ni s'y afficher en cadre. */
export const API_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
}

/** Mise en cache des fichiers versionnés (architecture §5.8) : noms hachés ou versionnés. */
const IMMUTABLE = 'public, max-age=31536000, immutable'

/** Contenu du fichier `_headers` de Cloudflare (une règle par motif, en-têtes indentés). */
export function headersFile(sources: ExternalSources = {}): string {
  const block = (pattern: string, headers: Record<string, string>) =>
    [pattern, ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`)].join('\n')
  return (
    [
      '# Généré au build depuis shared/security-headers.ts : ne pas modifier à la main.',
      block('/*', securityHeaders(sources)),
      block('/assets/*', { 'Cache-Control': IMMUTABLE }),
      block('/fonts/*', { 'Cache-Control': IMMUTABLE }),
    ].join('\n\n') + '\n'
  )
}
