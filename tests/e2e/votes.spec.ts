// Défis de vote, sprint 2 (ADR-013 à ADR-016), scénarios E2E 1, 2, 3, 8, 9 et 10 du cadrage :
// duel de guests, votes répétés, chanson d'entrée, plusieurs défis actifs, vote fermé, et le
// compositeur de set-list inchangé. Accessibilité (axe, sérieux et critiques) et largeur de 320 px.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  ACTIVE_CHALLENGE_TITLE,
  DUEL_TITLE,
  ENTRANCE_TITLE,
  challengeAt,
  challengesWithVotes,
  duelOptions,
  duelStatsFull,
  entranceOptions,
  entranceStatsWaiting,
} from '../fixtures/challenges-public.ts'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { expect, mockApi, mockSubmit, mockVote, seedDraft, test } from './fixtures.ts'

async function seriousViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const options = (id: number) => (id === 4 ? duelOptions() : id === 5 ? entranceOptions() : null)
const stats = (id: number) =>
  id === 4 ? duelStatsFull() : id === 5 ? entranceStatsWaiting() : null

async function withVotes(page: Page) {
  await mockApi(page, {
    get_challenges: challengesWithVotes(),
    get_challenge_options: options,
    get_challenge_stats: stats,
  })
}

test.describe('défis de vote', () => {
  test('8 : accueil à plusieurs défis actifs, de types différents (axe, 320 px)', async ({
    page,
  }) => {
    await withVotes(page)
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto('/')
    await expect(page.getByRole('region', { name: ACTIVE_CHALLENGE_TITLE })).toBeVisible()
    const votes = page.getByRole('region', { name: 'Votes en cours' })
    await expect(votes.getByRole('article')).toHaveCount(2)
    await expect(votes.getByRole('article', { name: DUEL_TITLE })).toContainText('Duel de guests')
    await expect(votes.getByRole('article', { name: ENTRANCE_TITLE })).toContainText(
      "Chanson d'entrée",
    )
    await expect(votes).toContainText('42 participations')
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    expect(await seriousViolations(page)).toEqual([])

    await page.goto('/defis')
    const running = page.getByRole('heading', { name: 'En cours' }).locator('..')
    await expect(running.getByRole('listitem')).toHaveCount(3)
  })

  test('1 et 2 : duel de guests, vote, confirmation, revote avec une clé neuve', async ({
    page,
  }) => {
    await withVotes(page)
    const vote = await mockVote(page)
    await page.goto('/')
    await page
      .getByRole('region', { name: 'Votes en cours' })
      .getByRole('link', { name: `${DUEL_TITLE} : VOTER` })
      .click()
    await expect(page).toHaveURL(/\/defis\/4\/voter$/)
    await expect(page.getByRole('heading', { level: 1, name: DUEL_TITLE })).toBeVisible()
    await expect(page.getByText('Ce sont des souhaits de fans, pas une annonce.')).toBeVisible()
    await expect(page.locator('main img')).toHaveCount(0)
    expect(await seriousViolations(page)).toEqual([])

    await page.getByRole('radio', { name: /Artiste Test Alpha/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByRole('heading', { name: 'Vote enregistré' })).toBeFocused()
    await expect(page.getByText('Ton choix : Artiste Test Alpha')).toBeVisible()

    await page.getByRole('button', { name: 'Voter encore' }).click()
    await page.getByRole('radio', { name: /Artiste Test Bêta/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByText('Ton choix : Artiste Test Bêta')).toBeVisible()

    const [first, second] = vote.bodies()
    expect(vote.urls()).toEqual(['/api/challenges/4/responses', '/api/challenges/4/responses'])
    expect(first?.optionId).toBe(41)
    expect(second?.optionId).toBe(42)
    expect(first?.turnstileToken).toBeTruthy()
    expect(first?.idempotencyKey).not.toBe(second?.idempotencyKey)

    await page.getByRole('link', { name: 'Voir les résultats' }).first().click()
    await expect(page).toHaveURL(/\/defis\/4$/)
    const list = page.getByRole('list', { name: 'Résultats du vote' })
    await expect(list.getByRole('listitem').first()).toContainText('Artiste Test Alpha')
    await expect(list).toContainText('61,9')
  })

  test('3 : chanson d’entrée, 320 px, une panne puis le même vote renvoyé', async ({ page }) => {
    await withVotes(page)
    const vote = await mockVote(page, ['abort', { status: 201 }])
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto('/defis/5/voter')
    await expect(page.getByRole('heading', { level: 1, name: ENTRANCE_TITLE })).toBeVisible()
    await expect(page.getByRole('radio')).toHaveCount(3)
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    expect(await seriousViolations(page)).toEqual([])
    await page.getByRole('radio', { name: /Nuit de stade/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByText('Ton choix : Nuit de stade')).toBeVisible()
    const [first, second] = vote.bodies()
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey)

    await page.goto('/defis/5')
    await expect(page.getByText(/8 participations pour l'instant/)).toBeVisible()
  })

  test('9 : un vote fermé refuse toute nouvelle participation', async ({ page }) => {
    const data = challengesWithVotes()
    const closed = challengeAt(Date.now(), {
      status: 'completed',
      id: 4,
      kind: 'guest_duel',
      title: DUEL_TITLE,
    })
    await mockApi(page, {
      get_challenges: {
        ...data,
        active: data.active?.filter((c) => c.id !== 4),
        history: [closed],
      },
      get_challenge_options: options,
      get_challenge_stats: stats,
    })
    const vote = await mockVote(page)
    await page.goto('/defis/4/voter')
    await expect(page.getByText('Ce vote est terminé. Merci pour ta participation.')).toBeVisible()
    await expect(page.getByRole('radio')).toHaveCount(0)

    // Clôture pendant le choix : le serveur répond 409, le fan le sait.
    await mockVote(page, [{ status: 409, error: { code: 'challenge_closed' } }])
    await page.goto('/defis/5/voter')
    await page.getByRole('radio', { name: /Éclaté/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByRole('alert')).toContainText('vient de se terminer')
    expect(vote.bodies()).toHaveLength(0)
  })

  test('10 : le compositeur de set-list fonctionne comme avant, avec des votes ouverts', async ({
    page,
  }) => {
    await withVotes(page)
    await seedDraft(page, { trackIds: [1, 2, 3], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page)
    await page.goto('/')
    await page
      .getByRole('region', { name: ACTIVE_CHALLENGE_TITLE })
      .getByRole('link', { name: 'RELEVER LE DÉFI' })
      .click()
    await expect(page).toHaveURL(/\/composer\/morceaux$/)
    await page.goto('/composer/recap')
    await page.locator('form button[type="submit"]').click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    // Rattaché au défi de set-list, jamais à un vote.
    expect(submit.bodies()[0]?.challengeId).toBe(2)
  })
})
