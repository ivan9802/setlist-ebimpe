// Défis quotidiens, sprint 2 (ADR-010, ADR-011) : le bloc « DÉFI DU JOUR » de l'accueil mène au
// compositeur habituel, le défi y est rappelé, et la set-list part avec son identifiant. Un défi
// clôturé pendant la composition : la set-list est gardée et repart sans ce défi.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import {
  ACTIVE_CHALLENGE_TITLE,
  challengeStatsFull,
  challengeStatsWaiting,
  challengesActive,
  challengesCompleted,
  challengesNone,
  challengesUpcoming,
} from '../fixtures/challenges-public.ts'
import { FIXTURE_CODE, publicPlaylist } from '../fixtures/stats.ts'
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
    // Carte (1 080 × 1 350) et story (1 080 × 1 920) portent le titre du défi.
    await expect(page.getByText(`Défi : ${ACTIVE_CHALLENGE_TITLE}`)).toHaveCount(2)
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

test.describe('résultats par défi (sprint 3)', () => {
  test('accueil → résultats du défi : top 5 et suite du classement', async ({ page }) => {
    await mockApi(page, {
      get_challenges: challengesActive(),
      get_challenge_stats: challengeStatsFull(),
    })
    await page.goto('/')
    await page.getByRole('link', { name: 'Voir les résultats du défi' }).click()
    await expect(page).toHaveURL(/\/defis\/2$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ACTIVE_CHALLENGE_TITLE)
    await expect(
      page.getByRole('list', { name: 'Top 5 du défi' }).getByRole('listitem'),
    ).toHaveCount(5)
    await expect(
      page.getByRole('list', { name: 'Classement du défi, places 6 à 20' }).getByRole('listitem'),
    ).toHaveCount(2)
    await page.getByRole('link', { name: 'Tous les défis' }).click()
    await expect(page).toHaveURL(/\/defis$/)
    await expect(
      page.getByRole('link', { name: 'Résultats du défi Le titre qui ouvre le concert' }),
    ).toBeVisible()
  })

  test('défi inconnu : message, sans erreur', async ({ page }) => {
    await mockApi(page, { get_challenges: challengesActive() })
    await page.goto('/defis/77')
    await expect(page.getByRole('heading', { level: 1, name: 'Défi introuvable' })).toBeVisible()
    await expect(page.getByText("Ce défi n'existe pas ou n'est plus public.")).toBeVisible()
  })

  test('set-list publique d’un défi : le défi est affiché', async ({ page }) => {
    await mockApi(page, {
      get_public_playlist: {
        ...publicPlaylist(),
        challenge: { id: 2, title: ACTIVE_CHALLENGE_TITLE },
      },
    })
    await page.goto(`/t/${FIXTURE_CODE}`)
    // /t/:code passe par le Worker (aperçu de partage) avant la SPA : jusqu'à 3 s sur une machine
    // chargée, puis la page et ses données. Les 5 s par défaut ne suffisaient pas toujours.
    await expect(page.getByText(`Défi : ${ACTIVE_CHALLENGE_TITLE}`).first()).toBeVisible({
      timeout: 15_000,
    })
  })
})

// Sprint 4 : accessibilité (axe, WCAG AA) et largeur, dans chaque état des défis.
test.describe('défis : accessibilité et petits écrans', () => {
  const blocking = async (page: Page) => {
    const { violations } = await new AxeBuilder({ page }).analyze()
    return violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
  }
  const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

  const CASES = [
    { name: 'accueil, défi en cours', path: '/', challenges: challengesActive() },
    { name: 'accueil, défi à venir', path: '/', challenges: challengesUpcoming() },
    { name: 'accueil, défi terminé', path: '/', challenges: challengesCompleted() },
    { name: 'compositeur avec défi', path: '/composer/morceaux', challenges: challengesActive() },
    { name: 'récapitulatif avec défi', path: '/composer/recap', challenges: challengesActive() },
    { name: 'liste des défis', path: '/defis', challenges: challengesActive() },
    { name: 'résultats d’un défi', path: '/defis/2', challenges: challengesActive() },
    {
      name: 'résultats d’un défi, sous le seuil',
      path: '/defis/2',
      challenges: challengesActive(),
      stats: challengeStatsWaiting(),
    },
    { name: 'liste des défis, aucun ouvert', path: '/defis', challenges: challengesCompleted() },
    { name: 'défi introuvable', path: '/defis/77', challenges: challengesActive(), stats: null },
    { name: 'vote introuvable', path: '/defis/77/voter', challenges: challengesActive() },
  ]

  for (const c of CASES) {
    test(`${c.name} : un h1, aucune violation axe sérieuse, rien ne déborde à 320 px`, async ({
      page,
    }) => {
      await mockApi(page, {
        get_challenges: c.challenges,
        get_challenge_stats: c.stats === undefined ? challengeStatsFull() : c.stats,
      })
      await seedDraft(page, {
        trackIds: Array.from({ length: 20 }, (_, i) => i + 1),
        nickname: 'Mohamed_Abdoul_Karim_225',
      })
      await page.setViewportSize({ width: 320, height: 800 })
      await page.goto(c.path)
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(page.getByText(/défi/i).first()).toBeVisible()
      expect(await overflow(page)).toBeLessThanOrEqual(0)
      expect(await blocking(page)).toEqual([])
    })
  }
})
