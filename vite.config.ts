import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { mockApi } from './scripts/mock-api.ts'
import { headersFile } from './shared/security-headers.ts'
import { indexOrigin, robotsTxt, sitemapXml, withoutNoindex } from './shared/seo.ts'

/**
 * `_headers` de Cloudflare, généré à chaque build depuis la source unique des en-têtes : la CSP
 * reprend l'URL Supabase et le DSN Sentry de l'environnement construit (architecture §5.1.2).
 */
function securityHeadersFile(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    name: 'hute-security-headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: headersFile({ supabaseUrl: env.VITE_SUPABASE_URL, sentryDsn: env.VITE_SENTRY_DSN }),
      })
    },
  }
}

/**
 * robots.txt, et à l'ouverture sitemap.xml, générés depuis shared/seo.ts. Tant que
 * VITE_INDEX_SITE_URL est vide, le site reste en noindex et sans sitemap (recette §7).
 */
function seoFiles(mode: string): Plugin {
  const origin = indexOrigin(loadEnv(mode, process.cwd(), 'VITE_').VITE_INDEX_SITE_URL)
  return {
    name: 'hute-seo',
    apply: 'build',
    transformIndexHtml: (html) => (origin ? withoutNoindex(html) : html),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt(origin) })
      if (origin)
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml(origin) })
    },
  }
}

// Le service worker (vite-plugin-pwa) arrive avec la PWA (v1.1, D-7).
// `--mode mock` : données fictives servies par le serveur de dev (voir .env.mock).
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    mode === 'mock' && mockApi(),
    securityHeadersFile(mode),
    seoFiles(mode),
  ],
  build: {
    target: 'es2022',
    sourcemap: 'hidden',
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
    // En local, les routes du Worker sont servies par `wrangler dev`. En mode maquette, il n'y a
    // pas de Worker : /api/submit est simulé et /t/:code est servi par l'application.
    proxy:
      mode === 'mock'
        ? {}
        : {
            '/api': 'http://localhost:8787',
            '/t': 'http://localhost:8787',
          },
  },
}))
