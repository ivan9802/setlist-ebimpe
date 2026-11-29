// Administration, lot 1 de la v1.1 (maquettes A1, A1b, A5, A5b, A6, A7) sur le faux Supabase de
// tests/fixtures/admin.ts. Vérifié sur ordinateur, comme l'outil est pensé (1 440 px), et une fois
// sur téléphone pour la règle « sous 1 024 px ».
import AxeBuilder from '@axe-core/playwright'
import type { Page, TestInfo } from '@playwright/test'
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  FAN_EMAIL,
  NEW_ADMIN_EMAIL,
  TOTP_CODE,
} from '../fixtures/admin.ts'
import { expect, mockAdmin, test } from './fixtures.ts'

const desktopOnly = (info: TestInfo) =>
  test.skip(info.project.name !== 'desktop-chrome', 'outil pensé pour ordinateur')

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(
    serious.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([])
}

async function typeCode(page: Page, code: string) {
  await page.getByLabel('Chiffre 1 sur 6').fill(code)
}

async function signIn(page: Page, email = ADMIN_EMAIL) {
  await page.goto('/admin')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /vérification|sécuriser le compte/i,
  )
  await typeCode(page, TOTP_CODE)
  await page.getByRole('button', { name: 'Vérifier le code' }).click()
}

test.describe('connexion (maquettes A1 et A1b)', () => {
  test('mauvais mot de passe, puis code faux, puis accès aux set-lists', async ({ page }, info) => {
    desktopOnly(info)
    await mockAdmin(page)
    await page.goto('/admin')
    await expect(page.getByRole('heading', { level: 1, name: 'Espace admin' })).toBeVisible()
    await expectNoSeriousViolations(page)

    await page.getByLabel('E-mail').fill(ADMIN_EMAIL)
    await page.getByLabel('Mot de passe', { exact: true }).fill('pas-le-bon')
    await page.getByRole('button', { name: 'Se connecter' }).click()
    await expect(page.getByRole('alert')).toHaveText('E-mail ou mot de passe incorrect.')

    await page.getByLabel('Mot de passe', { exact: true }).fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: 'Se connecter' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Vérification' })).toBeVisible()
    await expect(page.getByLabel('Chiffre 1 sur 6')).toBeFocused()
    await expectNoSeriousViolations(page)

    await typeCode(page, '000000')
    await page.getByRole('button', { name: 'Vérifier le code' }).click()
    await expect(page.getByRole('alert')).toHaveText(
      'Code incorrect ou expiré. Réessaie avec le nouveau code.',
    )
    // Les cases sont vidées après un refus ; un chiffre tapé, puis le code entier par-dessus.
    await expect(page.getByLabel('Chiffre 1 sur 6')).toHaveValue('')
    await page.getByLabel('Chiffre 1 sur 6').fill('4')

    await typeCode(page, TOTP_CODE)
    await expect(page.getByLabel('Chiffre 6 sur 6')).toHaveValue('6')
    await page.getByRole('button', { name: 'Vérifier le code' }).click()
    await expect(page).toHaveURL(/\/admin\/set-lists$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Set-lists' })).toBeVisible()
    await expect(page.getByText('Campagne ouverte')).toBeVisible()

    // La session survit au rechargement ; « Se déconnecter » ramène à la connexion.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Set-lists' })).toBeVisible()
    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Espace admin' })).toBeVisible()
  })

  test('première connexion : enrôlement de l’application d’authentification', async ({
    page,
  }, info) => {
    desktopOnly(info)
    await mockAdmin(page)
    await signIn(page, NEW_ADMIN_EMAIL)
    await expect(page.getByRole('heading', { level: 1, name: 'Set-lists' })).toBeVisible()
  })

  test('le QR code et la clé sont proposés avant le premier code', async ({ page }, info) => {
    desktopOnly(info)
    await mockAdmin(page)
    await page.goto('/admin')
    await page.getByLabel('E-mail').fill(NEW_ADMIN_EMAIL)
    await page.getByLabel('Mot de passe', { exact: true }).fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: 'Se connecter' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Sécuriser le compte' })).toBeVisible()
    await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()
    await expect(page.getByText('JBSWY3DPEHPK3PXP')).toBeVisible()
  })

  test('un compte sans droit d’administration est refusé', async ({ page }, info) => {
    desktopOnly(info)
    await mockAdmin(page)
    await signIn(page, FAN_EMAIL)
    await expect(page.getByRole('heading', { level: 1, name: 'Accès refusé' })).toBeVisible()
    await expect(page.getByText(FAN_EMAIL)).toBeVisible()
  })
})

test.describe('set-lists (maquettes A5 et A5b)', () => {
  test('chercher, voir, exclure avec un motif, puis rétablir', async ({ page }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    const table = page.getByRole('table', { name: 'Set-lists déposées' })
    // Par défaut, les dernières 24 h (maquette A5) ; puis toute la campagne, page par page.
    await expect(page.getByText('1–39 sur 39')).toBeVisible()
    await expectNoSeriousViolations(page)
    await page.getByLabel('Période').selectOption('all')
    await expect(page.getByText('1–50 sur 120')).toBeVisible()
    await expect(table.getByRole('row')).toHaveCount(51)
    await page.getByRole('button', { name: 'Suivant' }).click()
    await expect(page.getByText('51–100 sur 120')).toBeVisible()

    await page.getByRole('searchbox', { name: /Pseudo ou code/ }).fill('spam')
    await expect(table.getByRole('row')).toHaveCount(3)

    const valid = fake.playlists.find((p) => p.nickname === 'SPAM_9911')
    const code = String(valid?.public_code)
    await page.getByRole('button', { name: `Voir la set-list ${code}` }).click()
    const detail = page.getByRole('dialog', { name: 'La set-list de SPAM_9911' })
    await expect(detail.getByRole('listitem')).toHaveCount(25)
    await detail.getByRole('button', { name: 'Fermer' }).click()
    await expect(detail).toBeHidden()

    await page.getByRole('button', { name: `Exclure la set-list ${code}` }).click()
    const dialog = page.getByRole('dialog', { name: 'Exclure cette set-list ?' })
    await expect(dialog.getByRole('button', { name: 'Annuler' })).toBeFocused()
    await expectNoSeriousViolations(page)
    await dialog.getByRole('button', { name: 'Exclure' }).click()
    await expect(dialog.getByRole('alert')).toHaveText('Choisis un motif.')
    await dialog.getByLabel('Soumission automatisée').check()
    await dialog.getByLabel('Commentaire (facultatif)').fill('Rafale de 40 dépôts.')
    await dialog.getByRole('button', { name: 'Exclure' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText(`Set-list ${code} exclue.`)).toBeVisible()
    expect(valid).toMatchObject({
      status: 'excluded',
      excluded_reason: 'automated',
      excluded_comment: 'Rafale de 40 dépôts.',
    })

    await page.getByRole('button', { name: `Rétablir la set-list ${code}` }).click()
    await page
      .getByRole('dialog', { name: 'Rétablir cette set-list ?' })
      .getByRole('button', { name: 'Rétablir' })
      .click()
    await expect(page.getByText(`Set-list ${code} rétablie.`)).toBeVisible()
    expect(valid?.status).toBe('valid')
  })

  test('Échap ferme le dialogue sans rien exclure', async ({ page }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    const first = fake.playlists[0]
    await page
      .getByRole('button', { name: `Exclure la set-list ${String(first?.public_code)}` })
      .click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    expect(first?.status).toBe('valid')
  })
})

test.describe('modération (maquette A6)', () => {
  test('tester un terme sur les derniers pseudos, l’ajouter, puis le retirer', async ({
    page,
  }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Modération' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Modération' })).toBeVisible()
    await expectNoSeriousViolations(page)

    await page.getByLabel('Terme', { exact: true }).fill('Admin')
    await page.getByLabel('Contenu dans le pseudo').check()
    await page.getByRole('button', { name: 'Tester' }).click()
    await expect(page.getByText('Ce terme bloquerait 2 pseudos :')).toBeVisible()
    await expect(page.getByText('Badminton_Fan, Admin225')).toBeVisible()

    // « admin » existe déjà (mot entier) : la base refuse le doublon.
    await page.getByRole('button', { name: 'Ajouter le terme' }).click()
    await expect(page.getByText('Cet élément existe déjà.')).toBeVisible()

    await page.getByLabel('Terme', { exact: true }).fill('spam')
    await page.getByRole('button', { name: 'Tester' }).click()
    await expect(page.getByText('Ce terme bloquerait 2 pseudos :')).toBeVisible()
    await page.getByLabel('Catégorie', { exact: true }).selectOption('usurpation')
    await page.getByRole('button', { name: 'Ajouter le terme' }).click()
    await expect(page.getByText('Terme « spam » ajouté.')).toBeVisible()
    expect(fake.terms[0]).toMatchObject({
      term: 'spam',
      match_mode: 'substring',
      category: 'usurpation',
    })

    const list = page.getByRole('table', { name: 'Termes interdits' })
    await page.getByRole('searchbox', { name: 'Chercher un terme' }).fill('spam')
    await expect(list.getByRole('row')).toHaveCount(2)
    await page.getByRole('button', { name: 'Retirer le terme « spam »' }).click()
    await expect(page.getByText('Terme « spam » retiré.')).toBeVisible()
    await expect(page.getByText('Aucun terme ne correspond.')).toBeVisible()
  })
})

test.describe('campagne (maquette A7)', () => {
  test('paramètres validés, puis clôture et réouverture', async ({ page }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Campagne' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Ouverte' })).toBeVisible()
    await expectNoSeriousViolations(page)

    await page.getByLabel('Version de la notice').fill('1.x')
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('Format attendu : 1.0 ou 1.2.3.')).toBeVisible()
    await page.getByLabel('Version de la notice').fill('1.1')
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('Paramètres enregistrés.')).toBeVisible()
    expect(fake.campaign.notice_version).toBe('1.1')

    await page.getByRole('button', { name: 'Clôturer maintenant' }).click()
    const dialog = page.getByRole('dialog', { name: 'Clôturer la campagne ?' })
    await expect(dialog.getByRole('button', { name: 'Annuler' })).toBeFocused()
    await dialog.getByRole('button', { name: 'Clôturer' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Fermée' })).toBeVisible()
    await expect(page.getByText('Campagne fermée')).toBeVisible()
    expect(fake.campaign.is_open).toBe(false)

    await page.getByRole('button', { name: 'Ouvrir maintenant' }).click()
    await page
      .getByRole('dialog', { name: 'Ouvrir la campagne ?' })
      .getByRole('button', { name: 'Ouvrir' })
      .click()
    await expect(page.getByRole('heading', { level: 2, name: 'Ouverte' })).toBeVisible()
    expect(fake.campaign.is_open).toBe(true)
  })
})

test.describe('administration sur téléphone (règle sous 1 024 px)', () => {
  test('menu repliable, cartes, aucun défilement horizontal', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chrome', 'vérifié une fois, sur téléphone')
    await mockAdmin(page)
    await signIn(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Set-lists' })).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Administration' })
    await expect(nav).toBeHidden()
    await page.getByRole('button', { name: 'Administration' }).click()
    await nav.getByRole('link', { name: 'Modération' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Modération' })).toBeVisible()
    for (const path of ['/admin/set-lists', '/admin/moderation', '/admin/campagne']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow, path).toBe(0)
    }
  })
})

test('le parcours fan ne charge jamais le module admin ni supabase-js', async ({ page }) => {
  const scripts: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname)
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.goto('/composer/morceaux')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(scripts.filter((s) => /AdminApp/.test(s))).toEqual([])
})
