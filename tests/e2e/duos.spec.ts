// Sprint G5, ADR-012 : le duo rêvé. Choix au récapitulatif, envoi, confirmation, story « Mon
// casting », classement des duos. Accessibilité (axe, sérieux et critiques) et largeur de 320 px.
import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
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

test('duo choisi au récapitulatif : envoyé, sur la feuille, la carte et la story', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await seedDraft(page, { trackIds: [1, 2, 5], guestIds: [1, 2], nickname: 'ULTRA_225' })
  const submit = await mockSubmit(page)
  await page.goto('/composer/recap')

  await expect(page.getByRole('group', { name: 'Tes duos rêvés' })).toBeVisible()
  await page.getByLabel('Artiste Test Bêta sur…').selectOption({ label: 'Tribune nord' })
  await expect(
    page.getByText('Artiste Test Alpha · Artiste Test Bêta sur Tribune nord'),
  ).toBeVisible()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  expect(await seriousViolations(page)).toEqual([])

  await page.locator('form button[type="submit"]').click()
  await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
  expect(submit.bodies()[0]?.duos).toEqual([{ guestId: 2, trackId: 5 }])
  await expect(
    page
      .getByRole('figure', { name: 'La set-list de ULTRA_225' })
      .getByText('Artiste Test Alpha · Artiste Test Bêta sur Tribune nord'),
  ).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger la story de mon casting' }).click(),
  ])
  const png = await readFile(await download.path())
  expect(png.readUInt32BE(16)).toBe(1080)
  expect(png.readUInt32BE(20)).toBe(1920)
})

test('les duos les plus demandés, sous l’onglet Guests des résultats', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/resultats?onglet=guests')
  const duos = page.getByRole('list', { name: 'Les duos les plus demandés' })
  await expect(duos).toBeVisible()
  await expect(duos.getByText('Artiste Test Alpha sur Nuit de stade')).toBeVisible()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  expect(await seriousViolations(page)).toEqual([])
})
