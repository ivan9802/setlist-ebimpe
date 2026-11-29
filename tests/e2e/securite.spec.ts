// En-têtes de sécurité servis comme en production (plan, tâche 3.4 ; architecture §5.1.2 et §14).
// Les violations de la CSP sont détectées pour tous les tests par le fixture commun.
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { expect, test } from './fixtures.ts'

test.describe('en-têtes de sécurité', () => {
  for (const path of ['/', '/composer/morceaux', `/t/${FIXTURE_CODE}`]) {
    test(`${path} : CSP sans script en ligne, page non intégrable dans un cadre`, async ({
      page,
    }) => {
      const response = await page.goto(path)
      const headers = response?.headers() ?? {}
      const csp = headers['content-security-policy'] ?? ''
      expect(csp).toContain("default-src 'self'")
      expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com")
      expect(csp).toContain('frame-src https://challenges.cloudflare.com')
      expect(csp).toContain("frame-ancestors 'none'")
      expect(csp).toContain("object-src 'none'")
      expect(csp).not.toContain('unsafe-inline')
      expect(csp).not.toContain('unsafe-eval')
      expect(headers['x-frame-options']).toBe('DENY')
      expect(headers['x-content-type-options']).toBe('nosniff')
      expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
      expect(headers['permissions-policy']).toContain('camera=()')
    })
  }

  test('/api/health : CSP qui n’autorise rien, jamais en cache', async ({ request }) => {
    const response = await request.get('/api/health')
    expect(response.headers()['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    )
    expect(response.headers()['cache-control']).toBe('no-store')
  })

  test('les fichiers hachés sont mis en cache pour un an', async ({ page }) => {
    const responses: { url: string; cache: string | undefined }[] = []
    page.on('response', (r) => {
      if (new URL(r.url()).pathname.startsWith('/assets/')) {
        responses.push({ url: r.url(), cache: r.headers()['cache-control'] })
      }
    })
    await page.goto('/')
    await expect(page.locator('h1')).toBeVisible()
    expect(responses.length).toBeGreaterThan(0)
    for (const r of responses) expect(r.cache, r.url).toBe('public, max-age=31536000, immutable')
  })
})
