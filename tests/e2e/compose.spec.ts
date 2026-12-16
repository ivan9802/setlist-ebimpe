import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { FAKE_TURNSTILE_TOKEN } from '../fixtures/turnstile.ts'
import { expect, mockSubmit, seedDraft, test } from './fixtures.ts'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function axeBlocking(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
}

const guest = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}`) })
const deposit = (page: Page) => page.locator('form button[type="submit"]')

test.describe('étape Guests (maquettes 04 et 04b)', () => {
  test('choisir deux guests, puis continuer vers le récapitulatif', async ({ page }) => {
    await seedDraft(page, { trackIds: [1, 2] })
    await page.goto('/composer/guests')
    await guest(page, 'Artiste Test Alpha').click()
    await guest(page, 'Artiste Test Bêta').click()
    await expect(guest(page, 'Artiste Test Alpha')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('2 sur 5 guests')).toBeAttached()
    await page.getByRole('button', { name: 'Continuer' }).click()
    await expect(page).toHaveURL(/\/composer\/recap$/)
    await expect(page.getByText('Artiste Test Alpha · Artiste Test Bêta')).toBeVisible()
  })

  test('CA-06 : le 6e guest est refusé, la raison est écrite', async ({ page }) => {
    await seedDraft(page, { trackIds: [1], guestIds: [1, 2, 3, 4, 5] })
    await page.goto('/composer/guests')
    const zeta = guest(page, 'Artiste Test Zêta')
    await expect(zeta).toHaveAttribute('aria-disabled', 'true')
    await expect(
      page.getByText('Ton casting est complet. Retire un guest pour en choisir un autre.'),
    ).toBeVisible()
    await zeta.click({ force: true })
    await expect(page.getByText('5 sur 5 guests')).toBeAttached()
  })

  test('aucune violation axe sérieuse, casting complet affiché', async ({ page }) => {
    await seedDraft(page, { trackIds: [1], guestIds: [1, 2, 3, 4, 5] })
    await page.goto('/composer/guests')
    await expect(guest(page, 'Artiste Test Alpha')).toBeVisible()
    const blocking = await axeBlocking(page)
    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([])
  })
})

test.describe('récapitulatif et dépôt (maquettes 05 et 05b)', () => {
  test('parcours complet : accueil, titres, guests, pseudo, dépôt, confirmation', async ({
    page,
  }) => {
    const submit = await mockSubmit(page, [{ status: 201, code: FIXTURE_CODE }])
    await page.goto('/')
    await page
      .getByRole('link', { name: /Je compose ma set-list/ })
      .first()
      .click()
    await expect(page).toHaveURL(/\/composer\/morceaux$/)
    await page.getByRole('button', { name: 'Ajouter Nuit de stade' }).click()
    await page.getByRole('button', { name: 'Ajouter Éclaté' }).click()
    await page.getByRole('button', { name: 'Continuer' }).last().click()
    await expect(page).toHaveURL(/\/composer\/guests$/)
    await guest(page, 'Artiste Test Gamma').click()
    await page.getByRole('button', { name: 'Continuer' }).click()
    await expect(page).toHaveURL(/\/composer\/recap$/)
    await page.getByLabel('Ton pseudo').fill('  Bintou_Yop ')
    await deposit(page).click()

    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    const [body] = submit.bodies()
    expect(body).toMatchObject({
      nickname: 'Bintou_Yop',
      trackIds: [2, 1],
      guestIds: [3],
      noticeVersion: '1.0',
      turnstileToken: FAKE_TURNSTILE_TOKEN,
      website: '',
    })
    expect(body?.idempotencyKey).toMatch(UUID_V4)
    expect(typeof body?.composeDurationS).toBe('number')
    // RG-BRO-02 : le brouillon est effacé après une validation confirmée.
    expect(await page.evaluate(() => window.localStorage.getItem('hute:draft:v1'))).toBeNull()
  })

  test('6e et 6f : réseau coupé, « Réessayer » avec la même clé, un seul code', async ({
    page,
  }) => {
    await seedDraft(page, { trackIds: [1, 2, 3], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page, ['abort', { status: 200, code: FIXTURE_CODE }])
    await page.goto('/composer/recap')
    await deposit(page).click()
    await expect(page.getByRole('alert')).toContainText(
      "Ta set-list n'est pas partie. Elle est gardée ici.",
    )
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    const [first, second] = submit.bodies()
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey)
  })

  test('double appui pendant l’envoi : une seule requête', async ({ page }) => {
    await seedDraft(page, { trackIds: [1], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page, [{ status: 201, code: FIXTURE_CODE }], {
      delayMs: 600,
    })
    await page.goto('/composer/recap')
    await deposit(page).click()
    await expect(deposit(page)).toHaveText(/Envoi…/)
    await deposit(page).click({ force: true })
    await page.getByLabel('Ton pseudo').press('Enter')
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    expect(submit.bodies()).toHaveLength(1)
  })

  test('6a : pseudo refusé par le serveur, erreur sous le champ et focus', async ({ page }) => {
    await seedDraft(page, { trackIds: [1], nickname: 'HIMRA_Officiel' })
    await mockSubmit(page, [{ status: 400, error: { code: 'nickname_blocked' } }])
    await page.goto('/composer/recap')
    await deposit(page).click()
    const field = page.getByLabel('Ton pseudo')
    await expect(page.getByText("Ce pseudo n'est pas accepté. Choisis-en un autre.")).toBeVisible()
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
  })

  test('aucune violation axe sérieuse, avec une erreur de pseudo affichée', async ({ page }) => {
    await seedDraft(page, { trackIds: [1, 2], guestIds: [1] })
    await page.goto('/composer/recap')
    const field = page.getByLabel('Ton pseudo')
    await field.fill('0707 07 07 07')
    await field.blur()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    const blocking = await axeBlocking(page)
    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([])
  })
})
