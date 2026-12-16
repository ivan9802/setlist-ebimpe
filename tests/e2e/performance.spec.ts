// Mesure du premier chargement (mission phase 7) : octets transférés, LCP et CLS sur mobile, réseau
// « 4G lente » (1,6 Mbit/s, 150 ms) et processeur ×4, comme le profil mobile de Lighthouse.
// Seul le poids est vérifié (500 Ko, CLAUDE.md) : LCP et CLS varient d'une machine à l'autre et sont
// publiés dans le rapport du test (annotations), à relever plusieurs fois.
// Reproduire : `npm run build:mock && npx playwright test performance --project=mobile-chrome`,
// ou contre la préproduction : `BASE_URL=https://… npx playwright test performance --project=mobile-chrome`.
import { expect, test } from '@playwright/test'

const PAYLOAD_BUDGET = 500 * 1024
const ROUTES = ['/', '/composer/morceaux', '/defis', '/resultats']

test.describe('performance du premier chargement', () => {
  // CDP et le profil mobile : Chromium mobile seulement.
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || !isMobile)

  for (const route of ROUTES) {
    test(`${route} : moins de 500 Ko transférés ; LCP et CLS relevés`, async ({ page }, info) => {
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 150,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
      })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      let bytes = 0
      cdp.on('Network.loadingFinished', (event) => {
        bytes += event.encodedDataLength
      })
      await page.goto(route, { waitUntil: 'networkidle' })
      // Entrées en tampon, relues une fois la page chargée.
      const { lcp, cls } = await page.evaluate(
        () =>
          new Promise<{ lcp: number; cls: number }>((resolve) => {
            let lcp = 0
            let cls = 0
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) lcp = Math.max(lcp, entry.startTime)
            }).observe({ type: 'largest-contentful-paint', buffered: true })
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries() as (PerformanceEntry & {
                value: number
                hadRecentInput: boolean
              })[])
                if (!entry.hadRecentInput) cls += entry.value
            }).observe({ type: 'layout-shift', buffered: true })
            setTimeout(() => resolve({ lcp, cls }), 500)
          }),
      )
      const measure = `${route} : ${(bytes / 1024).toFixed(1)} Ko, LCP ${Math.round(lcp)} ms, CLS ${cls.toFixed(3)}`
      info.annotations.push({ type: 'mesure', description: measure })
      console.log(`MESURE ${measure}`)
      expect(bytes).toBeLessThan(PAYLOAD_BUDGET)
    })
  }
})
