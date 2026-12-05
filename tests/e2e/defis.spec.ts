// Défis quotidiens, sprint 2 (ADR-010, ADR-011) : le bloc « DÉFI DU JOUR » de l'accueil mène au
// compositeur habituel, le défi y est rappelé, et la set-list part avec son identifiant. Un défi
// clôturé pendant la composition : la set-list est gardée et repart sans ce défi.
import type { Page } from '@playwright/test'
import {
  ACTIVE_CHALLENGE_TITLE,
  challengesActive,
  challengesNone,
} from '../fixtures/challenges-public.ts'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { expect, mockApi, mockSubmit, seedDraft, test } from './fixtures.ts'

const deposit = (page: Page) => page.locator('form button[type="submit"]')

test.describe('défi du jour', () => {
  test('accueil → RELEVER LE DÉFI → compositeur → dépôt rattaché au défi', async ({ page }) => {
    await mockApi(page, { get_challenges: challengesActive() })
    await seedDraft(page, { trackIds: [1, 2, 3], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page)
    await page.goto('/')
    const block = page.getByRole('region', { name: ACTIVE_CHALLENGE_TITLE })
    await expect(block).toContainText('Défi du jour')
    await expect(block).toContainText('En cours')
    await block.getByRole('link', { name: 'RELEVER LE DÉFI' }).click()
    await expect(page).toHaveURL(/\/composer\/morceaux$/)
    await expect(page.getByText(ACTIVE_CHALLENGE_TITLE)).toBeVisible()
    await page.goto('/composer/recap')
    await expect(page.getByText('Ta set-list répond au défi :')).toBeVisible()
    await deposit(page).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    expect(submit.bodies()[0]?.challengeId).toBe(2)
  })

  test('sans défi : pas de bloc, la set-list part sans défi', async ({ page }) => {
    await mockApi(page)
    await seedDraft(page, { trackIds: [1, 2], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText('Défi du jour')).toHaveCount(0)
    await page.goto('/composer/recap')
    await deposit(page).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    expect(submit.bodies()[0]?.challengeId).toBeNull()
  })

  test('défi clôturé pendant la composition : set-list gardée, renvoi sans défi', async ({
    page,
  }) => {
    await mockApi(page, { get_challenges: challengesActive() })
    await seedDraft(page, { trackIds: [1, 2], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page, [
      { status: 409, error: { code: 'challenge_closed' } },
      { status: 201, code: FIXTURE_CODE },
    ])
    await page.goto('/composer/recap')
    await expect(page.getByText('Ta set-list répond au défi :')).toBeVisible()
    // La relecture qui suit le refus ne trouve plus aucun défi en cours.
    await mockApi(page, { get_challenges: challengesNone() })
    await deposit(page).click()
    await expect(page.getByRole('alert')).toContainText('Ce défi est terminé')
    await page.getByRole('button', { name: 'Envoyer sans défi' }).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    const [first, second] = submit.bodies()
    expect(first?.challengeId).toBe(2)
    expect(second?.challengeId).toBeNull()
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey)
  })
})
