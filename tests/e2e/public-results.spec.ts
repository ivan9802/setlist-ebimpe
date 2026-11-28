import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { statsBelowThreshold, statsFull } from '../fixtures/stats.ts'
import { expect, mockApi, test } from './fixtures.ts'

async function axeBlocking(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
}

test.describe('set-list partagée /t/:code (maquettes 07 et 07b)', () => {
  test('le visiteur voit la set-list puis compose la sienne (UC-10)', async ({ page }) => {
    await page.goto(`/t/${FIXTURE_CODE}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('La set-list de Fan_Test')
    await expect(page.getByText('Déposée le 10/12/2026')).toBeVisible()
    await expect(page.getByRole('figure').getByRole('listitem')).toHaveCount(12)
    await page.getByRole('link', { name: 'Composer ma set-list' }).click()
    await expect(page).toHaveURL(/\/composer\/morceaux$/)
  })

  test('« Partager » copie le lien dans un navigateur sans partage natif', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto(`/t/${FIXTURE_CODE}`)
    await page.getByRole('button', { name: 'Partager' }).click()
    await expect(page.getByText('Lien copié.')).toBeVisible()
  })

  test('set-list exclue : plus disponible, avec composer et résultats (07b)', async ({ page }) => {
    await mockApi(page, { get_public_playlist: null })
    await page.goto(`/t/${FIXTURE_CODE}`)
    await expect(
      page.getByRole('heading', { name: "Cette set-list n'est plus disponible." }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Voir les résultats' })).toBeVisible()
    expect(await axeBlocking(page)).toEqual([])
  })
})

test.describe('résultats /resultats (maquettes 08, 08b et 11)', () => {
  test('totaux, top 10 et onglet Guests au clavier, gardé dans l’adresse', async ({ page }) => {
    await page.goto('/resultats')
    await expect(
      page.getByRole('list', { name: 'Titres les plus demandés' }).getByRole('listitem'),
    ).toHaveCount(10)
    await expect(page.getByText('Mis à jour à 21:42')).toBeVisible()
    await page.getByRole('tab', { name: 'Titres' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: 'Guests' })).toHaveAttribute('aria-selected', 'true')
    await expect(page).toHaveURL(/\?onglet=guests$/)
    await expect(page.getByRole('list', { name: 'Guests les plus demandés' })).toBeVisible()
    expect(await axeBlocking(page)).toEqual([])
    await page.reload()
    await expect(page.getByRole('tab', { name: 'Guests' })).toHaveAttribute('aria-selected', 'true')
  })

  test('sous 10 set-lists : les premiers résultats arrivent bientôt (RG-RES-04)', async ({
    page,
  }) => {
    await mockApi(page, { get_stats: statsBelowThreshold() })
    await page.goto('/resultats')
    await expect(
      page.getByRole('heading', { name: 'Les premiers résultats arrivent bientôt.' }),
    ).toBeVisible()
    await expect(page.getByRole('tablist')).toHaveCount(0)
  })

  test('une actualisation ratée garde les derniers chiffres (UC-09, 2a)', async ({ page }) => {
    await mockApi(page, { get_stats: statsFull() })
    await page.goto('/resultats')
    await expect(page.getByText('Mis à jour à 21:42')).toBeVisible()
    await mockApi(page, { get_stats: new Error('saturé') })
    await page.getByRole('button', { name: 'Actualiser' }).click()
    await expect(page.getByText('Actualisation impossible · mis à jour à 21:42')).toBeVisible()
    await expect(page.getByText('Les derniers chiffres restent affichés.')).toBeVisible()
    await expect(
      page.getByRole('list', { name: 'Titres les plus demandés' }).getByRole('listitem'),
    ).toHaveCount(10)
  })
})

test.describe('pages légales, 404 et hors connexion (maquettes 11 à 16)', () => {
  test('les trois pages légales sont atteignables depuis le pied de page', async ({ page }) => {
    await page.goto('/')
    for (const [link, title] of [
      ['Mentions légales', 'Mentions légales'],
      ['Confidentialité', 'Confidentialité'],
      ['Conditions', 'Conditions'],
    ] as const) {
      await page.getByRole('contentinfo').getByRole('link', { name: link, exact: true }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
    }
  })

  test('404 : retour à l’accueil', async ({ page }) => {
    await page.goto('/page-inexistante')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      "Cette page n'est pas sur la set-list.",
    )
    await page.getByRole('link', { name: "Retour à l'accueil", exact: true }).click()
    await expect(page).toHaveURL(/\/$/)
  })

  test('le bandeau hors connexion apparaît quand le réseau tombe', async ({ page, context }) => {
    await page.goto('/resultats')
    await expect(page.getByText('Mis à jour à 21:42')).toBeVisible()
    await context.setOffline(true)
    await expect(page.getByText('Hors connexion. Ta set-list reste gardée ici.')).toBeVisible()
    await context.setOffline(false)
    await expect(page.getByText('Hors connexion. Ta set-list reste gardée ici.')).toHaveCount(0)
  })
})
