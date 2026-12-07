// Étape Guests, sprints G1 à G3 : avis des Ultras, catégorie, fiche « i », ordre par session.
// Accessibilité (axe, sérieux et critiques) et largeur de 320 px, sur téléphone et ordinateur.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  challengesGuestsActive,
  challengeStatsFull,
  GUESTS_CHALLENGE_TITLE,
} from '../fixtures/challenges-public.ts'
import { expect, mockApi, seedDraft, test } from './fixtures.ts'

async function seriousViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const cardOrder = (page: Page) =>
  page
    .getByRole('list', { name: 'Guests proposés' })
    .getByRole('button', { pressed: false })
    .evaluateAll((els) => els.map((e) => e.textContent ?? ''))

test.beforeEach(async ({ page }) => {
  await seedDraft(page, { trackIds: [1, 2] })
})

test('carte choisie : catégorie et avis des Ultras, sans débordement à 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/composer/guests')
  const alpha = page.getByRole('button', { name: /^Artiste Test Alpha/ })
  await expect(alpha).toContainText('Rap')
  await alpha.click()
  await expect(alpha).toContainText(/% des Ultras le veulent aussi/)
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  expect(await seriousViolations(page)).toEqual([])
})

test('fiche « i » : description, souhait, ajout au casting, focus rendu', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/composer/guests')
  const info = page.getByRole('button', { name: 'À propos de Artiste Test Alpha' })
  await info.click()
  const sheet = page.getByRole('dialog', { name: 'Artiste Test Alpha' })
  await expect(sheet).toBeVisible()
  await expect(sheet).toContainText('Artiste fictif n° 1')
  await expect(sheet).toContainText('ni annoncée ni confirmée')
  expect(await seriousViolations(page)).toEqual([])
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await sheet.getByRole('button', { name: 'Ajouter à mon casting' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('button', { name: /^Artiste Test Alpha/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await info.click()
  await page.keyboard.press('Escape')
  await expect(info).toBeFocused()
})

test('l’ordre des cartes reste le même pendant la session', async ({ page }) => {
  await page.goto('/composer/guests')
  await expect(page.getByRole('list', { name: 'Guests proposés' })).toBeVisible()
  const first = await cardOrder(page)
  await page.reload()
  await expect(page.getByRole('list', { name: 'Guests proposés' })).toBeVisible()
  expect(await cardOrder(page)).toEqual(first)
})

test.describe('défi sur les guests (sprint G3)', () => {
  test('l’accueil mène à l’étape Guests ; les résultats montrent les guests en premier', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await mockApi(page, {
      get_challenges: challengesGuestsActive(),
      get_challenge_stats: challengeStatsFull(),
    })
    await page.goto('/')
    await page.getByRole('link', { name: 'RELEVER LE DÉFI' }).click()
    await expect(page).toHaveURL(/\/composer\/guests$/)

    await page.goto('/composer/morceaux')
    await expect(page.getByRole('link', { name: 'Aller aux guests' })).toBeVisible()

    await page.goto('/defis/2')
    await expect(
      page.getByRole('heading', { level: 1, name: GUESTS_CHALLENGE_TITLE }),
    ).toBeVisible()
    const guests = page.getByRole('list', { name: 'Les guests du défi' })
    await expect(guests).toBeVisible()
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('Les guests du défi')
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    expect(await seriousViolations(page)).toEqual([])
  })
})
