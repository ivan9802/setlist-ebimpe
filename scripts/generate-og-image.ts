// Génère public/og-default.png (1200 × 630, 300 Ko au plus) à partir de scripts/og-image/og-default.html.
// Usage : npm run og:image (Chromium de Playwright ; CHROMIUM_PATH pour en imposer un autre).
import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const source = new URL('./og-image/og-default.html', import.meta.url)
const output = fileURLToPath(new URL('../public/og-default.png', import.meta.url))
const MAX_BYTES = 300 * 1024

const executablePath = process.env.CHROMIUM_PATH
const browser = await chromium.launch(executablePath ? { executablePath } : {})
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  })
  await page.goto(source.href)
  await page.evaluate(() => document.fonts.ready)
  const missing = await page.evaluate(() =>
    [
      '900 10px "Big Shoulders Display"',
      '400 10px "Instrument Sans"',
      '600 10px "Instrument Sans"',
    ].filter((font) => !document.fonts.check(font)),
  )
  if (missing.length > 0) throw new Error(`Polices non chargées : ${missing.join(', ')}`)
  await page.screenshot({ path: output, type: 'png' })
} finally {
  await browser.close()
}

const bytes = statSync(output).size
if (bytes > MAX_BYTES) throw new Error(`og-default.png pèse ${bytes} octets (300 Ko au plus)`)
console.log(`public/og-default.png : 1200 × 630, ${Math.round(bytes / 1024)} Ko`)
