// GET /t/:code (architecture §5.7.1, §5.8 et §8.3, RG-PUB-01 à 04, CA-15) : la page de la SPA,
// enrichie des balises d'aperçu (Open Graph) pour WhatsApp et les réseaux. L'aperçu ne reprend que
// le pseudo de l'auteur, le titre du défi s'il y en a un (contrats-defis.md §3.4) et l'image de
// campagne. La set-list elle-même est lue ensuite par la SPA.
// Code invalide, inconnu, set-list exclue ou base injoignable : page générique, toujours 200
// (la SPA affiche l'écran « introuvable »). Jamais indexée (RG-PUB-03).
import { PUBLIC_CODE_PATTERN } from '../../shared/api-types.ts'
import { securityHeaders } from '../../shared/security-headers.ts'
import { rpc } from '../db.ts'
import type { Env } from '../env.ts'

export const OG_CACHE_SECONDS = 60
export const OG_IMAGE_PATH = '/og-default.png'
const SITE_NAME = 'HIMRA ULTRA TRACKLIST EXPERIENCE'
const DESCRIPTION =
  "Compose la set-list que tu rêves d'entendre au Stade d'Ebimpé. Initiative indépendante de fans."

type Preview = { nickname: string | null; challengeTitle?: string | null }

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)

/** Code public extrait de /t/:code (barre finale tolérée), ou null s'il est mal formé. */
export function codeFromPath(pathname: string): string | null {
  const match = /^\/t\/([^/]+)\/?$/.exec(pathname)
  const code = match?.[1] ?? ''
  return PUBLIC_CODE_PATTERN.test(code) ? code : null
}

/** Balises d'aperçu, insérées avant </head> ; le <title> existant est remplacé. */
export function injectPreview(
  html: string,
  {
    origin,
    code,
    nickname,
    challengeTitle = null,
  }: {
    origin: string
    code: string | null
    nickname: string | null
    challengeTitle?: string | null
  },
): string {
  const title = nickname ? `La set-list de ${nickname}` : SITE_NAME
  const description =
    nickname && challengeTitle ? `Défi : ${challengeTitle}. ${DESCRIPTION}` : DESCRIPTION
  const url = code ? `${origin}/t/${code}` : origin
  const tags = [
    ['og:type', 'website'],
    ['og:site_name', SITE_NAME],
    ['og:locale', 'fr_FR'],
    ['og:title', title],
    ['og:description', description],
    ['og:url', url],
    ['og:image', `${origin}${OG_IMAGE_PATH}`],
    ['og:image:width', '1200'],
    ['og:image:height', '630'],
    ['og:image:alt', SITE_NAME],
  ]
    .map(
      ([property, content]) =>
        `<meta property="${property}" content="${escapeHtml(content ?? '')}" />`,
    )
    .concat([
      '<meta name="twitter:card" content="summary_large_image" />',
      `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
      `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
      `<meta name="twitter:image" content="${escapeHtml(`${origin}${OG_IMAGE_PATH}`)}" />`,
    ])
    .join('\n    ')

  const titled = /<title>[\s\S]*?<\/title>/i.test(html)
    ? html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)
    : html
  return titled.replace(/<\/head>/i, `    ${tags}\n  </head>`)
}

/** Pseudo et défi d'une set-list valide (null sinon), mis en cache 60 s au point de présence (§5.8). */
async function previewFor(code: string, env: Env, ctx?: ExecutionContext): Promise<Preview> {
  const cache = typeof caches === 'undefined' ? null : caches.default
  const key = new Request(`https://og-cache.hute.internal/${code}`)
  const hit = await cache?.match(key)
  if (hit) return (await hit.json()) as Preview

  let preview: Preview
  try {
    const playlist = await rpc<{
      nickname?: unknown
      challenge?: { title?: unknown } | null
    } | null>(env, 'get_public_playlist', { p_code: code })
    const title = playlist?.challenge?.title
    preview = {
      nickname: typeof playlist?.nickname === 'string' ? playlist.nickname : null,
      challengeTitle: typeof title === 'string' ? title : null,
    }
  } catch {
    // Base injoignable : page générique, rien n'est mis en cache.
    return { nickname: null }
  }

  if (cache) {
    const stored = new Response(JSON.stringify(preview), {
      headers: {
        'content-type': 'application/json',
        'cache-control': `max-age=${OG_CACHE_SECONDS}`,
      },
    })
    const put = cache.put(key, stored)
    if (ctx) ctx.waitUntil(put)
    else await put
  }
  return preview
}

export async function playlistOg(
  request: Request,
  env: Env,
  ctx?: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url)
  const shell = await env.ASSETS.fetch(new Request(new URL('/', url), { headers: request.headers }))
  if (!shell.ok || !(shell.headers.get('content-type') ?? '').includes('text/html')) return shell

  const code = codeFromPath(url.pathname)
  const { nickname, challengeTitle = null } = code
    ? await previewFor(code, env, ctx)
    : { nickname: null }
  const html = injectPreview(await shell.text(), {
    origin: url.origin,
    code: nickname ? code : null,
    nickname,
    challengeTitle,
  })

  const headers = new Headers(shell.headers)
  for (const name of ['content-length', 'etag', 'last-modified', 'content-encoding'])
    headers.delete(name)
  headers.set('content-type', 'text/html; charset=utf-8')
  headers.set('cache-control', 'no-cache')
  headers.set('x-robots-tag', 'noindex')
  // Normalement posés par `_headers` sur la page de la SPA ; complétés s'ils manquent (§5.1.2).
  for (const [name, value] of Object.entries(securityHeaders({ supabaseUrl: env.SUPABASE_URL }))) {
    if (!headers.has(name)) headers.set(name, value)
  }
  return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers })
}
