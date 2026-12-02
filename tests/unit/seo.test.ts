// Référencement (sprint 3.3) : rien d'indexable tant que VITE_INDEX_SITE_URL est vide ; à
// l'ouverture, sitemap.xml des pages publiques, cité par robots.txt, et noindex retiré.
import { describe, expect, it } from 'vitest'
import {
  INDEXABLE_PATHS,
  indexOrigin,
  robotsTxt,
  sitemapXml,
  withoutNoindex,
} from '../../shared/seo.ts'
import html from '../../index.html?raw'

describe('référencement', () => {
  it('adresse : vide = non indexable ; https sans chemin exigé', () => {
    expect(indexOrigin(undefined)).toBeNull()
    expect(indexOrigin('  ')).toBeNull()
    expect(indexOrigin('https://hute.exemple.workers.dev/')).toBe(
      'https://hute.exemple.workers.dev',
    )
    expect(() => indexOrigin('http://hute.exemple.workers.dev')).toThrow(/https/)
    expect(() => indexOrigin('https://hute.exemple.workers.dev/fr')).toThrow(/sans chemin/)
    expect(() => indexOrigin('hute')).toThrow(/invalide/)
  })

  it('robots.txt : parcours et admin fermés, /t/ ouvert, sitemap seulement à l’ouverture', () => {
    const before = robotsTxt(null)
    expect(before).toContain('Disallow: /composer/')
    expect(before).toContain('Disallow: /admin/')
    expect(before).not.toContain('Disallow: /t/')
    expect(before).not.toContain('Sitemap')
    expect(robotsTxt('https://hute.exemple.workers.dev')).toContain(
      'Sitemap: https://hute.exemple.workers.dev/sitemap.xml',
    )
  })

  it('sitemap.xml : les pages publiques, sans /t/ ni le parcours', () => {
    const xml = sitemapXml('https://hute.exemple.workers.dev')
    expect(xml.match(/<loc>/g)).toHaveLength(INDEXABLE_PATHS.length)
    expect(xml).toContain('<loc>https://hute.exemple.workers.dev/</loc>')
    expect(xml).toContain('<loc>https://hute.exemple.workers.dev/resultats</loc>')
    expect(xml).not.toMatch(/\/t\/|composer|admin/)
  })

  it('index.html : la balise noindex et son commentaire sont retirés, le reste est intact', () => {
    expect(html).toContain('<meta name="robots" content="noindex" />')
    const open = withoutNoindex(html)
    expect(open).not.toMatch(/robots|VITE_INDEX_SITE_URL/)
    expect(open).toContain('<meta name="color-scheme" content="dark" />')
    expect(open).toContain('<title>HIMRA ULTRA TRACKLIST EXPERIENCE</title>')
    expect(html.length - open.length).toBeLessThan(200)
  })
})
