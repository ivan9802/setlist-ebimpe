// Recette du parcours fan (cadrage §11) : critères d'acceptation que les autres fichiers ne
// prouvaient pas encore de bout en bout. Chaque test porte le numéro du critère qu'il vérifie.
import type { Locator, Page, TestInfo } from '@playwright/test'
import { catalogClosed } from '../fixtures/catalog.ts'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { expect, mockApi, mockSubmit, seedDraft, test } from './fixtures.ts'

const deposit = (page: Page) => page.locator('form button[type="submit"]')

/** Certains tests n'ont de sens qu'une fois : sur ordinateur (clavier, tailles imposées). */
const desktopOnly = (info: TestInfo) =>
  test.skip(info.project.name !== 'desktop-chrome', 'vérifié une fois, sur ordinateur')

/** Appuie sur Tab jusqu'à atteindre l'élément voulu, comme le ferait une personne au clavier. */
async function tabTo(page: Page, target: Locator, max = 120) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return
  }
  throw new Error(`Élément jamais atteint au clavier : ${target.toString()}`)
}

/** Somme des décalages de mise en page sans action de l'utilisateur (CLS). */
function layoutShift(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let total = 0
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number
            hadRecentInput: boolean
          })[]) {
            if (!entry.hadRecentInput) total += entry.value
          }
        }).observe({ type: 'layout-shift', buffered: true })
        setTimeout(() => resolve(total), 500)
      }),
  )
}

test.describe('recette du parcours (cadrage §11.1)', () => {
  test('CA-05 : l’ordre réordonné au clavier est celui qui part au serveur', async ({
    page,
  }, info) => {
    desktopOnly(info)
    await seedDraft(page, { trackIds: [1, 2, 3], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page)
    await page.goto('/composer/morceaux')
    const live = page.locator('[id^="DndLiveRegion"]')
    await page.getByRole('button', { name: 'Déplacer Éclaté' }).focus()
    await page.keyboard.press('Space')
    await expect(live).toContainText('position 1 sur 3')
    await page.waitForTimeout(150)
    await page.keyboard.press('ArrowDown')
    await expect(live).toContainText('Éclaté amené en position 2 sur 3.')
    await page.keyboard.press('Space')
    await expect(live).toContainText('Éclaté déposé en position 2 sur 3.')
    await page.getByRole('button', { name: 'Continuer' }).last().click()
    await expect(page).toHaveURL(/\/composer\/guests$/)
    // L'adresse change avant l'affichage de l'étape (chargée à la demande) : attendre son titre,
    // sinon le clic peut tomber sur le « Continuer » de l'étape Titres encore affichée.
    await expect(page.getByRole('heading', { level: 1, name: /guests que je veux/ })).toBeVisible()
    await page.getByRole('button', { name: 'Continuer' }).click()
    await expect(page).toHaveURL(/\/composer\/recap$/)
    // Le récapitulatif montre l'ordre choisi, puis c'est cet ordre qui est déposé.
    await expect(page.getByRole('figure').getByRole('listitem').first()).toContainText(
      'Nuit de stade',
    )
    await deposit(page).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    expect(submit.bodies()[0]?.trackIds).toEqual([2, 1, 3])
  })

  test('CA-07 : sans guest (« Passer cette étape »), la participation est acceptée', async ({
    page,
  }) => {
    await seedDraft(page, { trackIds: [1, 4], guestIds: [1], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page)
    await page.goto('/composer/guests')
    // Avec un guest choisi, « Passer » n'est pas proposé (DEF-6) : le fan le retire d'abord.
    await expect(page.getByRole('button', { name: 'Passer cette étape' })).toHaveCount(0)
    await page.getByRole('button', { name: /^Artiste Test Alpha/ }).click()
    await page.getByRole('button', { name: 'Passer cette étape' }).click()
    await expect(page).toHaveURL(/\/composer\/recap$/)
    await deposit(page).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    expect(submit.bodies()[0]?.guestIds).toEqual([])
    await expect(page.getByRole('figure').getByText('Mon casting')).toHaveCount(0)
  })

  test('CA-11 : campagne close, le dépôt est impossible et mène aux résultats', async ({
    page,
  }) => {
    await mockApi(page, { get_catalog: catalogClosed() })
    await seedDraft(page, { trackIds: [1, 2], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page)
    await page.goto('/composer/recap')
    await expect(
      page.getByRole('alert').filter({ hasText: 'Les set-lists sont closes.' }),
    ).toBeVisible()
    await expect(deposit(page)).toHaveAttribute('aria-disabled', 'true')
    await page.getByRole('link', { name: 'Voir les résultats' }).click()
    await expect(page).toHaveURL(/\/resultats$/)
    expect(submit.bodies()).toHaveLength(0)
  })

  test('CA-11 : campagne close entre-temps (refus du serveur), orientée vers les résultats', async ({
    page,
  }) => {
    await seedDraft(page, { trackIds: [1, 2], nickname: 'ULTRA_225' })
    await mockSubmit(page, [{ status: 409, error: { code: 'closed' } }])
    await page.goto('/composer/recap')
    await deposit(page).click()
    await expect(page.getByRole('link', { name: 'Voir les résultats' })).toBeVisible()
    await expect(deposit(page)).toHaveAttribute('aria-disabled', 'true')
  })

  test('CA-13 : coupure, rechargement, la sélection est intacte et part une seule fois', async ({
    page,
  }) => {
    await seedDraft(page, { trackIds: [3, 1, 2], guestIds: [2], nickname: 'ULTRA_225' })
    const submit = await mockSubmit(page, ['abort', { status: 201, code: FIXTURE_CODE }])
    await page.goto('/composer/recap')
    await deposit(page).click()
    await expect(page.getByRole('alert')).toContainText("Ta set-list n'est pas partie.")
    // Le fan ferme l'onglet ou recharge : rien n'est perdu (RG-BRO-01).
    await page.waitForTimeout(400)
    await page.reload()
    await expect(page.getByRole('figure').getByRole('listitem')).toHaveCount(3)
    await expect(page.getByLabel('Ton pseudo')).toHaveValue('ULTRA_225')
    await deposit(page).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    const [first, second] = submit.bodies()
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey)
    expect(second?.trackIds).toEqual([3, 1, 2])
  })
})

test.describe('CA-NF-04 : parcours complet au clavier seul', () => {
  test('de l’accueil au partage, sans souris', async ({ page }, info) => {
    desktopOnly(info)
    const submit = await mockSubmit(page)
    await page.goto('/')
    await tabTo(page, page.getByRole('link', { name: /Je compose ma set-list/ }).first())
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/composer\/morceaux$/)

    await tabTo(page, page.getByRole('button', { name: 'Ajouter Éclaté' }))
    await page.keyboard.press('Enter')
    await tabTo(page, page.getByRole('button', { name: 'Ajouter Nuit de stade' }))
    await page.keyboard.press('Space')
    await tabTo(page, page.getByRole('button', { name: 'Continuer' }).last())
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/composer\/guests$/)

    await tabTo(page, page.getByRole('button', { name: /^Artiste Test Gamma/ }))
    await page.keyboard.press('Space')
    await tabTo(page, page.getByRole('button', { name: 'Continuer' }))
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/composer\/recap$/)

    await tabTo(page, page.getByLabel('Ton pseudo'))
    await page.keyboard.type('Clavier_225')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    expect(submit.bodies()[0]).toMatchObject({
      nickname: 'Clavier_225',
      trackIds: [1, 2],
      guestIds: [3],
    })

    await tabTo(page, page.getByRole('button', { name: 'Copier le lien de ma set-list' }))
    await page.keyboard.press('Enter')
    await expect(page.getByText('Lien copié.')).toBeVisible()
  })
})

test.describe('CA-NF-08 : aucun défilement horizontal, de 360 à 1 440 px', () => {
  // Les 6 largeurs de CA-NF-08, plus 320 px (petits téléphones encore en circulation) et 896 px
  // (début de la composition ordinateur, PC agrandi à 150 %).
  const WIDTHS = [320, 360, 390, 768, 896, 1024, 1280, 1440]
  const PAGES = [
    '/',
    '/composer/morceaux',
    '/composer/guests',
    '/composer/recap',
    `/merci/${FIXTURE_CODE}`,
    `/t/${FIXTURE_CODE}`,
    '/resultats',
    '/resultats?onglet=guests',
    '/mentions-legales',
    '/confidentialite',
    '/conditions',
    '/page-inexistante',
  ]

  test('toutes les pages publiques et du parcours', async ({ page }, info) => {
    desktopOnly(info)
    test.setTimeout(120_000)
    await seedDraft(page, {
      trackIds: Array.from({ length: 20 }, (_, i) => i + 1),
      guestIds: [1, 2, 3, 4, 5],
      nickname: 'Mohamed_Abdoul_Karim_225',
    })
    const overflows: string[] = []
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      for (const path of PAGES) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        if (overflow > 0) overflows.push(`${width} px ${path} : +${overflow} px`)
      }
    }
    expect(overflows).toEqual([])
  })
})

test.describe('CA-NF-10 : animations réduites', () => {
  test.use({ reducedMotion: 'reduce' })

  test('rien ne s’anime, et le partage répond tout de suite après le dépôt', async ({ page }) => {
    await seedDraft(page, { trackIds: [1, 2, 3], guestIds: [1], nickname: 'ULTRA_225' })
    await page.goto('/')
    await page.mouse.wheel(0, 2000)
    await page.waitForTimeout(300)
    const running = () =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) => a.playState === 'running' && Number(a.effect?.getTiming().duration ?? 0) > 0,
            ).length,
      )
    expect(await running()).toBe(0)

    await page.goto('/composer/recap')
    await deposit(page).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    // « Aucune animation ne retarde une action » : dès que la page est là, le bouton principal
    // l'est aussi, sans attendre la fin d'une séquence d'arrivée.
    // Le titre de la confirmation, pas celui du récapitulatif encore affiché pendant le chargement.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Ta set-list est sur scène.' }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Partager sur WhatsApp' })).toBeVisible({
      timeout: 100,
    })
    expect(await running()).toBe(0)
  })
})

test.describe('CA-NF-01 : stabilité de la mise en page (CLS < 0,1)', () => {
  for (const path of ['/', '/composer/morceaux', '/resultats', `/t/${FIXTURE_CODE}`]) {
    test(`${path} : les données arrivent sans décaler la page`, async ({ page }) => {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForTimeout(1000)
      expect(await layoutShift(page)).toBeLessThan(0.1)
    })
  }
})
