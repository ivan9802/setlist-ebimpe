// Référencement (sprint 3.3, recette §7) : robots.txt et sitemap.xml générés au build depuis une
// seule variable, VITE_INDEX_SITE_URL, l'adresse définitive du site.
// - Vide (préproduction, et production avant l'ouverture) : rien n'est indexable. index.html garde
//   <meta name="robots" content="noindex">, robots.txt ne cite pas de sitemap et sitemap.xml
//   n'existe pas.
// - Renseignée (à l'ouverture) : la balise noindex est retirée, sitemap.xml liste les pages
//   publiques et robots.txt le cite.
// Les pages /t/:code ne sont jamais indexées : le Worker leur pose X-Robots-Tag (RG-PUB-03).

/** Pages publiques indexables, dans l'ordre du sitemap. */
export const INDEXABLE_PATHS = [
  '/',
  '/resultats',
  '/mentions-legales',
  '/confidentialite',
  '/conditions',
] as const

/** Parcours et espaces privés, interdits aux robots. /t/ reste ouvert pour l'aperçu WhatsApp. */
export const DISALLOWED_PATHS = ['/composer/', '/merci/', '/api/', '/admin/'] as const

/**
 * Origine https de l'adresse à indexer, sans barre finale ; null si la variable est vide.
 * Une valeur invalide (http, chemin, faute de frappe) fait échouer le build plutôt que de publier
 * un sitemap faux.
 */
export function indexOrigin(value: string | undefined): string | null {
  if (!value?.trim()) return null
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error(`VITE_INDEX_SITE_URL invalide : « ${value} »`)
  }
  if (url.protocol !== 'https:' || (url.pathname !== '/' && url.pathname !== '') || url.search) {
    throw new Error(`VITE_INDEX_SITE_URL doit être une origine https, sans chemin : « ${value} »`)
  }
  return url.origin
}

export function robotsTxt(origin: string | null): string {
  return (
    [
      '# Généré au build depuis shared/seo.ts : ne pas modifier à la main.',
      '# /t/:code reste lisible par le robot d’aperçu de WhatsApp (CA-15) ; le Worker lui pose',
      '# X-Robots-Tag: noindex (RG-PUB-03).',
      'User-agent: *',
      ...DISALLOWED_PATHS.map((path) => `Disallow: ${path}`),
      ...(origin ? ['', `Sitemap: ${origin}/sitemap.xml`] : []),
    ].join('\n') + '\n'
  )
}

export function sitemapXml(origin: string): string {
  const urls = INDEXABLE_PATHS.map(
    (path) => `  <url><loc>${origin}${path === '/' ? '/' : path}</loc></url>`,
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

/** Retire la balise noindex d'index.html (et son commentaire) quand le site est indexable. */
export function withoutNoindex(html: string): string {
  return html.replace(/[ \t]*(<!--[^>]*-->\s*)?<meta name="robots" content="noindex" \/>\n?/, '')
}
