// /casting : choisir ses guests et signer de son pseudo sans composer de set-list, puis la story
// « Mon casting » en vrai PNG. Rien n'est déposé. Accessibilité (axe) et largeur de 320 px.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

async function seriousViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('accueil → carte casting : guests, pseudo, story PNG, aucun dépôt (320 px, axe)', async ({
  page,
}) => {
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && !r.url().endsWith('/api/share')) writes.push(r.url())
  })
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/')
  // Mis en avant dès le haut de l'accueil, sans passer par le compositeur.
  await page.getByRole('link', { name: 'Choisir juste mes guests' }).click()
  await expect(page).toHaveURL(/\/casting$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Ma carte casting' })).toBeVisible()

  await page.getByRole('button', { name: 'Créer ma carte' }).click()
  await expect(page.getByText('Choisis au moins un guest.')).toBeVisible()
  await page.getByRole('button', { name: /^Artiste Test Bêta/ }).click()
  await page.getByRole('button', { name: /^Artiste Test Alpha/ }).click()
  await page.getByLabel('Ton pseudo').fill('ULTRA_225')
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  expect(await seriousViolations(page)).toEqual([])
  await page.getByRole('button', { name: 'Créer ma carte' }).click()

  await expect(page.getByRole('heading', { name: 'Ta carte est prête' })).toBeFocused()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Télécharger ma story' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('mon-casting-himra.png')
  const path = await file.path()
  const { readFile } = await import('node:fs/promises')
  const png = await readFile(path)
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920])
  await expect(page.getByRole('link', { name: 'Partager sur WhatsApp' })).toHaveAttribute(
    'href',
    /wa\.me\/\?text=.*%2Fcasting/,
  )
  expect(await seriousViolations(page)).toEqual([])
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  // Aucune écriture : ni set-list, ni vote, ni pseudo envoyé.
  expect(writes).toEqual([])
})

test('« Casting » dans l’en-tête et depuis le choix des titres, à 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/resultats')
  const nav = page.getByRole('navigation', { name: 'Navigation principale' })
  await nav.getByRole('link', { name: 'Casting' }).click()
  await expect(page).toHaveURL(/\/casting$/)
  await expect(nav.getByRole('link', { name: 'Casting' })).toHaveAttribute('aria-current', 'page')
  expect(await overflow(page)).toBeLessThanOrEqual(0)

  await page.goto('/composer/morceaux')
  await page.getByRole('link', { name: 'Ta carte casting' }).click()
  await expect(page).toHaveURL(/\/casting$/)
})
