// /casting : choisir ses guests et signer de son pseudo sans composer de set-list, puis la story
// « Mon casting » en vrai PNG. Rien n'est déposé. Accessibilité (axe) et largeur de 320 px.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { expect, mockSubmit, seedDraft, test } from './fixtures.ts'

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
  // Trois analyses axe et un vrai PNG : plus long que la moyenne quand les suites tournent ensemble.
  test.slow()
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && !r.url().endsWith('/api/share')) writes.push(r.url())
  })
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/')
  // Mis en avant dès le haut de l'accueil, sans passer par le compositeur.
  await page
    .getByRole('link', { name: /Je choisis mes guests/ })
    .first()
    .click()
  await expect(page).toHaveURL(/\/casting$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'QUI VEUX-TU VOIR SUR SCÈNE ?' }),
  ).toBeVisible()

  // La suite reste à portée de pouce, même avec toute la liste à faire défiler.
  const next = page.getByRole('button', { name: 'Voir mon casting' })
  await expect(next).toBeInViewport()
  await next.click()
  await expect(page.getByRole('alert')).toHaveText('Choisis au moins un guest.')
  await page.getByRole('searchbox', { name: 'Chercher un artiste' }).fill('beta')
  await page.getByRole('button', { name: /^Artiste Test Bêta/ }).click()
  await page.getByRole('searchbox', { name: 'Chercher un artiste' }).fill('')
  await page.getByRole('button', { name: /^Artiste Test Alpha/ }).click()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  expect(await seriousViolations(page)).toEqual([])
  await next.click()

  await expect(page.getByRole('heading', { name: 'TON CASTING EST PRÊT ?' })).toBeFocused()
  await expect(page.getByRole('list', { name: 'Mon casting, dans l’ordre' })).toHaveText(
    /01.*Artiste Test Bêta.*02.*Artiste Test Alpha/,
  )
  await page.getByLabel('Ton pseudo').fill('ULTRA_225')
  expect(await seriousViolations(page)).toEqual([])
  await page.getByRole('button', { name: 'Créer ma carte casting' }).click()

  await expect(page.getByRole('heading', { name: 'TON CASTING EST PRÊT.' })).toBeFocused()
  await expect(
    page.getByRole('img', { name: /^Aperçu de ta carte : le casting de ULTRA_225, 2 guests/ }),
  ).toBeVisible()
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

test('set-list sans guest, puis casting : deux participations, deux cartes qui ne se mélangent pas', async ({
  page,
}) => {
  // Scénario 1 : la set-list se dépose sans aucun guest.
  await seedDraft(page, { trackIds: [1, 2], nickname: 'ULTRA_225' })
  const submit = await mockSubmit(page, [{ status: 201, code: FIXTURE_CODE }])
  await page.goto('/composer/recap')
  await page.locator('form button[type="submit"]').click()
  await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
  expect(submit.bodies()[0]).toMatchObject({ trackIds: [1, 2], guestIds: [] })

  // Scénario 3 : les guests, proposés ensuite comme une autre participation, facultative.
  await expect(page.getByRole('heading', { name: 'Et tes guests ?' })).toBeVisible()
  await page.getByRole('link', { name: 'Choisir mes guests' }).click()
  await expect(page).toHaveURL(/\/casting$/)
  await page.getByRole('button', { name: /^Artiste Test Gamma/ }).click()
  await page.getByRole('button', { name: 'Voir mon casting' }).click()
  await page.getByLabel('Ton pseudo').fill('ULTRA_225')
  await page.getByRole('button', { name: 'Créer ma carte casting' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Télécharger ma story' }).click()
  expect((await download).suggestedFilename()).toBe('mon-casting-himra.png')
  // La carte casting ne porte que les guests : aucun titre de la set-list.
  const story = page.locator('[data-card="casting-story"], [data-part="paper"]').last()
  await expect(story).toContainText('Artiste Test Gamma')
  await expect(story).not.toContainText('Nuit de stade')
  // Une seule écriture en tout : la set-list. Le casting n'envoie rien.
  expect(submit.bodies()).toHaveLength(1)
})
