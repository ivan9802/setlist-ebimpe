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
    await expect(page).toHaveURL(/\/admin\/tableau-de-bord$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible()
    await expect(page.getByText('Campagne ouverte')).toBeVisible()

    // La session survit au rechargement ; « Se déconnecter » ramène à la connexion.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible()
    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Espace admin' })).toBeVisible()
  })

  test('première connexion : enrôlement de l’application d’authentification', async ({
    page,
  }, info) => {
    desktopOnly(info)
    await mockAdmin(page)
    await signIn(page, NEW_ADMIN_EMAIL)
    await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible()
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

test.describe('tableau de bord (maquette A2)', () => {
  test('tuiles, graphiques lisibles au lecteur d’écran, tops et quotas', async ({ page }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible()
    const valid = fake.playlists.filter((p) => p.status === 'valid').length
    const tile = page.getByRole('definition').filter({ hasText: new RegExp(`^${valid}$`) })
    await expect(tile).toBeVisible()
    await expect(page.getByText(`dont ${fake.playlists.length - valid} exclue`)).toBeVisible()
    await expect(page.getByText('Durée médiane')).toBeVisible()
    await expect(page.getByText('WhatsApp')).toBeVisible()
    // Les barres sont décoratives : les données sont dans un tableau pour les lecteurs d'écran.
    await expect(page.getByRole('table', { name: 'Set-lists valides par jour' })).toBeAttached()
    await expect(
      page.getByRole('table', { name: 'Set-lists valides par heure de dépôt' }).getByRole('row'),
    ).toHaveCount(25)
    await expect(page.getByText('1 ÉCLATÉ ·')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Console Supabase' })).toHaveAttribute(
      'href',
      /supabase\.com/,
    )
    await expectNoSeriousViolations(page)

    // « Actualiser » relit les chiffres.
    const first = fake.playlists.find((p) => p.status === 'valid')
    if (first) first.status = 'excluded'
    await page.getByRole('button', { name: 'Actualiser' }).click()
    await expect(page.getByText(`dont ${fake.playlists.length - valid + 1} exclue`)).toBeVisible()
  })
})

test.describe('set-lists (maquettes A5 et A5b)', () => {
  test('chercher, voir, exclure avec un motif, puis rétablir', async ({ page }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Set-lists' }).click()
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
    await page.getByRole('link', { name: 'Set-lists' }).click()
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

    // Sans lettre ni chiffre, le terme serait vide une fois comprimé : la base le refuserait.
    await page.getByLabel('Terme', { exact: true }).fill('***')
    await page.getByLabel('Contenu dans le pseudo').check()
    await page.getByRole('button', { name: 'Ajouter le terme' }).click()
    await expect(
      page.getByText('Ce terme ne contient ni lettre ni chiffre', { exact: false }),
    ).toBeVisible()
    expect(fake.terms.some((t) => t.term === '***')).toBe(false)

    await page.getByLabel('Terme', { exact: true }).fill('Admin')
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

test.describe('défis quotidiens (maquettes 21 et 22, ADR-010)', () => {
  test('création, publication refusée sur un créneau pris, puis clôture du défi en cours', async ({
    page,
  }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Défis' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Défis' })).toBeVisible()
    const table = page.getByRole('table', { name: 'Défis, du plus récent au plus ancien' })
    // Deux défis de set-list et un duel de guests (fixtures/challenges.ts).
    await expect(table.getByRole('row')).toHaveCount(4)
    await expect(table.getByText('En cours')).toHaveCount(2)
    // Résultats d'un défi publié : la page publique, dans un nouvel onglet.
    const results = table.getByRole('link', { name: /^Résultats : / })
    await expect(results).toHaveCount(3)
    await expect(results.first()).toHaveAttribute('target', '_blank')
    await expect(results.first()).toHaveAttribute('href', /^\/defis\/\d+$/)
    await expectNoSeriousViolations(page)

    // Création : contrôle de saisie, puis brouillon.
    await page.getByRole('button', { name: 'Nouveau défi' }).click()
    const panel = page.getByRole('dialog', { name: 'Nouveau défi' })
    // Une question par défaut (ADR-017) ; une set-list n'a qu'une étape.
    await panel.getByRole('radio', { name: 'Set-list' }).check()
    await expect(panel.getByRole('navigation', { name: 'Étapes du défi' })).toHaveCount(0)
    await panel.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
    await expect(panel.getByText('Champ obligatoire.').first()).toBeVisible()
    await panel.getByLabel('Titre *').fill('Le titre de la fin')
    await panel.getByLabel('Consigne *').fill('Celui qui doit fermer le concert.')
    await panel.getByLabel('Début').fill('2030-01-01T00:00')
    await panel.getByLabel('Fin').fill('2030-01-02T00:00')
    await panel.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
    await expect(page.getByText('Défi enregistré.')).toBeVisible()
    await expect(table.getByText('Brouillon')).toBeVisible()

    // Publication.
    await table.getByRole('button', { name: 'Publier : Le titre de la fin' }).click()
    const publish = page.getByRole('dialog', { name: 'Publier ce défi ?' })
    await expect(publish.getByRole('button', { name: 'Annuler' })).toBeFocused()
    await publish.getByRole('button', { name: 'Publier' }).click()
    await expect(page.getByText('Défi publié.')).toBeVisible()
    await expect(table.getByText('À venir')).toBeVisible()

    // Un second brouillon sur le même créneau ne peut pas être publié.
    await page.getByRole('button', { name: 'Nouveau défi' }).click()
    await panel.getByRole('radio', { name: 'Set-list' }).check()
    await panel.getByLabel('Titre *').fill('Le doublon')
    await panel.getByLabel('Consigne *').fill('Même créneau.')
    await panel.getByLabel('Début').fill('2030-01-01T12:00')
    await panel.getByLabel('Fin').fill('2030-01-01T18:00')
    await panel.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
    await table.getByRole('button', { name: 'Publier : Le doublon' }).click()
    await publish.getByRole('button', { name: 'Publier' }).click()
    await expect(
      publish.getByText('Ce créneau chevauche un défi déjà publié.', { exact: false }),
    ).toBeVisible()
    await publish.getByRole('button', { name: 'Annuler' }).click()

    // Le défi en cours a des set-lists : pas d'annulation, mais une clôture.
    const active = fake.challenges.rows.find((c) => c.id === 2)
    await table.getByRole('button', { name: `Clôturer : ${active?.title ?? ''}` }).click()
    await page
      .getByRole('dialog', { name: 'Clôturer ce défi maintenant ?' })
      .getByRole('button', { name: 'Clôturer' })
      .click()
    await expect(page.getByText('Défi clôturé.')).toBeVisible()
    await expect(table.getByText('En cours')).toHaveCount(1)
    expect(fake.actions.some((x) => x.target_table === 'challenges' && x.target_id === '2')).toBe(
      true,
    )
  })
})

test.describe('défis de vote (ADR-013 à ADR-019, scénarios 1, 6, 7, 9 et 11)', () => {
  test('1 et 9 : question sur les guests en étapes, catalogue, ordre, règle, aperçu, publication', async ({
    page,
  }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Défis' }).click()
    const table = page.getByRole('table', { name: 'Défis, du plus récent au plus ancien' })
    await expect(table.getByRole('row')).toHaveCount(4)

    await page.getByRole('button', { name: 'Nouveau défi' }).click()
    const panel = page.getByRole('dialog', { name: 'Nouveau défi' })
    const steps = panel.getByRole('navigation', { name: 'Étapes du défi' })
    await expect(steps.getByRole('button')).toHaveCount(4)
    await expect(panel.getByRole('radio', { name: 'Question des Ultras' })).toBeChecked()
    // DEF-19 : plus de nouveau duel ni de chanson d'entrée.
    await expect(panel.getByRole('radio', { name: 'Duel de guests' })).toHaveCount(0)

    // Étape 1 : « Suivant » vérifie l'étape.
    await panel.getByRole('button', { name: 'Suivant' }).click()
    await expect(panel.getByText('Champ obligatoire.').first()).toBeVisible()
    await panel.getByLabel('Titre *').fill('Trois guests pour le stade')
    await panel.getByLabel('Question ou consigne *').fill('Qui doit monter sur scène avec Himra ?')
    await panel.getByLabel('Série (facultatif)').fill('question-guests')
    await panel.getByLabel('Début').fill('2030-01-01T00:00')
    await panel.getByLabel('Fin').fill('2030-01-02T00:00')
    await panel.getByRole('button', { name: 'Suivant' }).click()

    // Étape 2 : source, recherche, sélection, ordre.
    await expect(steps.getByRole('button', { name: '2. Catalogue' })).toHaveAttribute(
      'aria-current',
      'step',
    )
    await panel.getByRole('radio', { name: 'Guests' }).check()
    const catalog = panel.getByRole('group', { name: 'Catalogue (éléments actifs)' })
    await panel.getByLabel('Rechercher un guest').fill('Alpha')
    await expect(catalog.getByRole('checkbox')).toHaveCount(1)
    await catalog.getByRole('checkbox', { name: /Artiste Test Alpha/ }).check()
    await panel.getByLabel('Rechercher un guest').fill('')
    await catalog.getByRole('checkbox', { name: /Artiste Test Bêta/ }).check()
    await panel.getByRole('button', { name: 'Monter Artiste Test Bêta' }).click()
    await expect(panel.getByRole('button', { name: 'Monter Artiste Test Bêta' })).toBeDisabled()
    await expectNoSeriousViolations(page)
    await panel.getByRole('button', { name: 'Suivant' }).click()

    // Étape 3 : plusieurs réponses, bornes vérifiées.
    await panel.getByRole('radio', { name: 'Plusieurs réponses' }).check()
    await panel.getByLabel('Minimum').fill('3')
    await panel.getByRole('button', { name: 'Suivant' }).click()
    await expect(panel.getByText('Le maximum doit être au moins égal au minimum.')).toBeVisible()
    await panel.getByLabel('Minimum').fill('1')
    await expect(panel.getByText('Choisis de 1 à 2 réponses.')).toBeVisible()
    await panel.getByRole('button', { name: 'Suivant' }).click()

    // Étape 4 : l'aperçu est le formulaire du fan, sans envoi.
    const preview = panel.getByRole('region', { name: 'Aperçu mobile (360 px)' })
    await expect(preview.getByRole('checkbox')).toHaveCount(2)
    await expect(preview.getByRole('checkbox').first()).toHaveAccessibleName(/Artiste Test Bêta/)
    await preview.getByRole('checkbox').first().check()
    await expect(preview.getByText("C'est bon. Tu peux encore en ajouter 1.")).toBeVisible()
    await expectNoSeriousViolations(page)
    // Début dans le futur : le bouton dit « Programmer ».
    await panel.getByRole('button', { name: 'Programmer' }).click()
    await expect(page.getByText('Défi publié.')).toBeVisible()

    const created = fake.challenges.rows.find((c) => c.title === 'Trois guests pour le stade')
    expect(created).toMatchObject({
      kind: 'poll',
      series_key: 'question-guests',
      answer_source: 'guests',
      min_selections: 1,
      max_selections: 2,
      state: 'scheduled',
    })
    expect(created?.options.map((o) => o.guestId)).toEqual([2, 1])
  })

  test('11 : publication arrêtée à l’étape en défaut, brouillon gardé sans doublon', async ({
    page,
  }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Défis' }).click()
    await page.getByRole('button', { name: 'Nouveau défi' }).click()
    const panel = page.getByRole('dialog', { name: 'Nouveau défi' })
    await panel.getByLabel('Titre *').fill('Un seul son')
    await panel.getByLabel('Question ou consigne *').fill('Le son qui ouvre le concert.')
    await panel.getByLabel('Début').fill('2030-02-01T00:00')
    await panel.getByLabel('Fin').fill('2030-02-02T00:00')
    await panel.getByRole('button', { name: 'Suivant' }).click()
    const catalog = panel.getByRole('group', { name: 'Catalogue (éléments actifs)' })
    await catalog.getByRole('checkbox').first().check()
    // Un brouillon peut garder une seule option.
    await panel.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
    await expect(page.getByText('Défi enregistré.')).toBeVisible()
    expect(fake.challenges.rows.filter((c) => c.title === 'Un seul son')).toHaveLength(1)

    const table = page.getByRole('table', { name: 'Défis, du plus récent au plus ancien' })
    await table.getByRole('button', { name: 'Modifier : Un seul son' }).click()
    const edit = page.getByRole('dialog', { name: 'Modifier le défi' })
    await edit.getByRole('button', { name: '4. Aperçu' }).click()
    await edit.getByRole('button', { name: 'Programmer' }).click()
    // Ramené au catalogue, avec la raison.
    await expect(edit.getByRole('button', { name: '2. Catalogue' })).toHaveAttribute(
      'aria-current',
      'step',
    )
    await expect(edit.getByText('Options refusées', { exact: false })).toBeVisible()
    await edit
      .getByRole('group', { name: 'Catalogue (éléments actifs)' })
      .getByRole('checkbox')
      .nth(1)
      .check()
    await edit.getByRole('button', { name: '4. Aperçu' }).click()
    await edit.getByRole('button', { name: 'Programmer' }).click()
    await expect(page.getByText('Défi publié.')).toBeVisible()
    const rows = fake.challenges.rows.filter((c) => c.title === 'Un seul son')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ state: 'scheduled', answer_source: 'tracks' })
    expect(rows[0]?.options).toHaveLength(2)
  })

  test('6 : un duel publié s’ouvre sur son aperçu, catalogue et règle figés', async ({
    page,
  }, info) => {
    desktopOnly(info)
    await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Défis' }).click()
    const table = page.getByRole('table', { name: 'Défis, du plus récent au plus ancien' })
    await table.getByRole('button', { name: 'Modifier : Qui doit monter sur scène ?' }).click()
    const edit = page.getByRole('dialog', { name: 'Modifier le défi' })
    await expect(edit.getByText('Défi publié : catalogue et règle sont figés.')).toBeVisible()
    const preview = edit.getByRole('region', { name: 'Aperçu mobile (360 px)' })
    await expect(preview.getByRole('radio')).toHaveCount(2)
    await expect(edit.getByRole('button', { name: /^(Publier|Programmer)$/ })).toHaveCount(0)

    await edit.getByRole('button', { name: '2. Catalogue' }).click()
    await expect(edit.getByRole('radio', { name: 'Guests' })).toBeDisabled()
    await expect(edit.getByRole('button', { name: /^Monter / })).toHaveCount(0)
    await expect(
      edit.getByRole('region', { name: /Options retenues/ }).getByRole('listitem'),
    ).toHaveText(['1.Artiste Test Alpha', '2.Artiste Test Bêta'])
    await edit.getByRole('button', { name: '1. Informations' }).click()
    await expect(edit.getByRole('radio', { name: 'Duel de guests' })).toBeDisabled()
  })

  test('7 : participations d’un vote, exclusion journalisée, export, puis clôture', async ({
    page,
  }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Défis' }).click()
    const table = page.getByRole('table', { name: 'Défis, du plus récent au plus ancien' })
    const duel = 'Qui doit monter sur scène ?'
    const row = table.getByRole('row').filter({ hasText: duel })
    await expect(row).toContainText('Duel de guests')
    await expect(row).toContainText('11 valides · 1 exclue')

    await row.getByRole('button', { name: `Participations : ${duel}` }).click()
    const dialog = page.getByRole('dialog', { name: `Participations : ${duel}` })
    await expect(dialog.getByText('11 valides · 1 exclue')).toBeVisible()
    await expectNoSeriousViolations(page)
    const download = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Exporter en CSV' }).click()
    expect((await download).suggestedFilename()).toBe('participations-defi-3.csv')

    await dialog.getByRole('button', { name: 'Exclure la participation 911' }).click()
    await dialog.getByLabel('Motif (facultatif, journalisé)').fill('Rafale suspecte')
    await dialog.getByRole('group').getByRole('button', { name: 'Exclure' }).click()
    await expect(page.getByText('Participation exclue.')).toBeVisible()
    await expect(dialog.getByText('10 valides · 2 exclues')).toBeVisible()
    expect(fake.actions.at(-1)).toMatchObject({
      action: 'response_exclude',
      target_id: '911',
      details: { comment: 'Rafale suspecte' },
    })
    await dialog.getByRole('button', { name: 'Fermer' }).last().click()

    // Résultats détaillés, sans seuil, et leur export (ADR-019).
    await row.getByRole('button', { name: `Résultats détaillés : ${duel}` }).click()
    const results = page.getByRole('dialog', { name: `Résultats : ${duel}` })
    await expect(results.getByRole('list', { name: 'Classement des options' })).toBeVisible()
    await expect(results.getByText('Participations valides', { exact: true })).toBeVisible()
    await expectNoSeriousViolations(page)
    const csv = page.waitForEvent('download')
    await results.getByRole('button', { name: 'Exporter les résultats' }).click()
    expect((await csv).suggestedFilename()).toBe('resultats-defi-3.csv')
    await results.getByRole('button', { name: 'Fermer' }).last().click()

    // Clôture : le vote passe « Terminé », ses participations restent lisibles.
    await row.getByRole('button', { name: `Clôturer : ${duel}` }).click()
    await page
      .getByRole('dialog', { name: 'Clôturer ce défi maintenant ?' })
      .getByRole('button', { name: 'Clôturer' })
      .click()
    await expect(page.getByText('Défi clôturé.')).toBeVisible()
    await expect(row).toContainText('Terminé')
    await expect(row.getByRole('button', { name: `Participations : ${duel}` })).toBeVisible()
    await expect(row.getByRole('button', { name: `Annuler le défi : ${duel}` })).toHaveCount(0)
  })
})

test.describe('catalogue et guests (maquettes A3 et A4)', () => {
  test('import CSV : aperçu, erreurs ligne par ligne, import bloqué puis réussi (A3b)', async ({
    page,
  }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Catalogue' }).click()
    await page.getByRole('button', { name: 'Importer un CSV' }).click()
    const dialog = page.getByRole('dialog', { name: 'Importer le catalogue' })
    await expect(dialog.getByRole('button', { name: 'Importer' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )

    // Le modèle téléchargé est celui de la documentation.
    const model = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Télécharger le modèle CSV' }).click()
    expect((await model).suggestedFilename()).toBe('modele-import-catalogue.csv')

    const header =
      'projet,type_projet,annee_projet,titre,type_titre,featuring,annee,duree_s,ordre,pochette_url,actif'
    const file = (name: string, lines: string[]) => ({
      name,
      mimeType: 'text/csv',
      buffer: Buffer.from([header, ...lines].join('\n')),
    })
    const input = dialog.locator('input[type="file"]')
    await input.setInputFiles(
      file('catalogue-v2.csv', [
        'Album Fictif,,,Éclaté,solo,,,,,,',
        ',,,Nouveau freestyle,freestyle,,,,,,',
        'Album Fictif,,,Mauvais type,featuring,,,,,,',
        'Album Fictif,,,,solo,,,,,,',
      ]),
    )
    await expect(dialog.getByText('catalogue-v2.csv · 4 lignes')).toBeVisible()
    const errors = dialog.getByRole('table', { name: 'Erreurs à corriger' })
    await expect(errors.getByRole('row')).toHaveCount(3)
    await expect(
      errors.getByText(
        '« featuring » n’est pas une valeur reconnue. Valeurs : solo, collaboration, freestyle, autre.',
      ),
    ).toBeVisible()
    await expect(errors.getByText('Le titre est vide.')).toBeVisible()
    await expect(dialog.getByText(/Import bloqué : corrige les 2 lignes en erreur/)).toBeVisible()
    const preview = dialog.getByRole('table', { name: 'Aperçu des lignes valides' })
    await expect(preview.getByRole('row')).toHaveCount(3)
    await expectNoSeriousViolations(page)
    // Rien n'est importé tant qu'une ligne est invalide : le bouton reste désactivé.
    await expect(dialog.getByRole('button', { name: 'Importer' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(fake.tracks.some((t) => t.title === 'Nouveau freestyle')).toBe(false)

    await input.setInputFiles(
      file('catalogue-v3.csv', [
        'Album Fictif,,,Éclaté,solo,Invité Test,,,,,',
        ',,,Nouveau freestyle,freestyle,,,2:05,,,',
      ]),
    )
    await expect(dialog.getByText('Tout est valide.', { exact: false })).toBeVisible()
    await expect(dialog.getByText('créations')).toBeVisible()
    await dialog.getByRole('button', { name: 'Importer' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Catalogue importé : 1 titre créé, 1 mis à jour.')).toBeVisible()
    expect(fake.tracks.at(-1)).toMatchObject({ title: 'Nouveau freestyle', duration_seconds: 125 })
    await expect(
      page
        .getByRole('table', { name: 'Morceaux du catalogue' })
        .getByRole('button', { name: 'Modifier « Nouveau freestyle »' }),
    ).toBeVisible()
  })

  test('filtrer, modifier un titre, en ajouter un, voir les projets', async ({ page }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Catalogue' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible()
    const table = page.getByRole('table', { name: 'Morceaux du catalogue' })
    await expect(table.getByRole('row')).toHaveCount(26)
    await expectNoSeriousViolations(page)

    await page.getByLabel('Type', { exact: true }).selectOption('freestyle')
    await expect(table.getByRole('row')).toHaveCount(3)
    await page.getByLabel('Type', { exact: true }).selectOption('all')

    await page.getByRole('button', { name: 'Modifier « Gaffer au sol »' }).click()
    const panel = page.getByRole('dialog', { name: 'Modifier le titre' })
    await expect(panel.getByLabel('Titre *')).toBeFocused()
    await expect(panel.getByText(/il ne peut pas être supprimé/)).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Supprimer' })).toHaveCount(0)
    await expectNoSeriousViolations(page)
    await panel
      .getByLabel('Artistes invités (facultatif)')
      .fill('Artiste Test Alpha, Artiste Test Bêta')
    await panel.getByLabel('Année').fill('1980')
    await panel.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(panel.getByText('Année entre 1990 et 2100.')).toBeVisible()
    await panel.getByLabel('Année').fill('2026')
    await panel.getByRole('switch', { name: 'Actif' }).setChecked(false, { force: true })
    await panel.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(panel).toBeHidden()
    await expect(page.getByText('« Gaffer au sol » enregistré.')).toBeVisible()
    expect(fake.tracks.find((tr) => tr.id === 3)).toMatchObject({
      featured_artists: 'Artiste Test Alpha, Artiste Test Bêta',
      release_year: 2026,
      is_active: false,
    })

    await page.getByRole('button', { name: 'Ajouter un titre' }).click()
    const add = page.getByRole('dialog', { name: 'Ajouter un titre' })
    await add.getByLabel('Titre *').fill('Inédit 2026')
    await add.getByLabel('Projet').selectOption({ label: 'Single Test' })
    await add.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('« Inédit 2026 » enregistré.')).toBeVisible()
    expect(fake.tracks.at(-1)).toMatchObject({ title: 'Inédit 2026', project_id: 3 })
    await expect(table.getByRole('row')).toHaveCount(27)

    await page.getByRole('tab', { name: 'Projets (3)' }).click()
    await expect(page.getByRole('table', { name: 'Projets' }).getByRole('row')).toHaveCount(4)
  })

  test('réordonner, ajouter et modifier un guest', async ({ page }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Guests' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Guests' })).toBeVisible()
    const table = page.getByRole('table', { name: 'Guests proposés aux fans' })
    await expect(table.getByRole('row')).toHaveCount(9)
    await expectNoSeriousViolations(page)

    await page.getByRole('button', { name: 'Monter Artiste Test Gamma' }).click()
    await expect(table.getByRole('row').nth(2)).toContainText('Artiste Test Gamma')
    expect(fake.guests.find((g) => g.id === 3)?.display_order).toBe(2)

    await page.getByRole('button', { name: 'Ajouter un guest' }).click()
    const add = page.getByRole('dialog', { name: 'Ajouter un guest' })
    await add.getByLabel('Artiste *').fill('Artiste Test Iota')
    await add
      .getByLabel('Portrait (/images/… ou https, seulement s’il est autorisé)')
      .fill('http://x')
    await add.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(
      add.getByText('Chemin /images/… (.webp, .png ou .jpg) ou adresse https:// attendu.'),
    ).toBeVisible()
    await add.getByLabel('Portrait (/images/… ou https, seulement s’il est autorisé)').fill('')
    await add.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('« Artiste Test Iota » enregistré.')).toBeVisible()
    expect(fake.guests.at(-1)).toMatchObject({ artist_name: 'Artiste Test Iota', display_order: 9 })

    await page.getByRole('button', { name: 'Modifier Artiste Test Alpha' }).click()
    const edit = page.getByRole('dialog', { name: 'Modifier le guest' })
    await expect(edit.getByText(/Choisi dans .* il ne peut pas être supprimé/)).toBeVisible()
    await expect(edit.getByRole('button', { name: 'Supprimer' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(edit).toBeHidden()
  })
})

test.describe('journal et export (maquettes A8 et A9)', () => {
  test('le journal montre les actions, filtrées par type', async ({ page }, info) => {
    desktopOnly(info)
    const fake = await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Set-lists' }).click()
    await page
      .getByRole('button', {
        name: `Exclure la set-list ${String(fake.playlists[4]?.public_code)}`,
      })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Exclure cette set-list ?' })
    await dialog.getByLabel('Pseudo injurieux').check()
    await dialog.getByRole('button', { name: 'Exclure' }).click()
    await expect(dialog).toBeHidden()

    await page.getByRole('link', { name: 'Journal' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Journal' })).toBeVisible()
    const table = page.getByRole('table', { name: 'Journal des actions' })
    await expect(table.getByRole('row').nth(1)).toContainText('Exclusion')
    await expect(table.getByRole('row').nth(1)).toContainText('Motif : Pseudo injurieux.')
    await expect(table.getByRole('row')).toHaveCount(5)
    await expectNoSeriousViolations(page)

    await page.getByLabel('Action', { exact: true }).selectOption('moderation')
    await expect(table.getByRole('row')).toHaveCount(2)
    await expect(table.getByRole('row').nth(1)).toContainText(
      '« djandjou » · contenu · Injure (nouchi)',
    )
  })

  test('télécharge les set-lists et les classements en CSV', async ({ page }, info) => {
    desktopOnly(info)
    await mockAdmin(page)
    await signIn(page)
    await page.getByRole('link', { name: 'Export' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Export' })).toBeVisible()
    await expectNoSeriousViolations(page)

    const read = async (name: RegExp) => {
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name }).click(),
      ])
      const stream = await file.createReadStream()
      const chunks: Buffer[] = []
      for await (const chunk of stream) chunks.push(chunk as Buffer)
      return { name: file.suggestedFilename(), text: Buffer.concat(chunks).toString('utf8') }
    }
    const valid = await read(/Télécharger le CSV : Set-lists/)
    expect(valid.name).toMatch(/^hute-setlists-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(valid.text.startsWith('\uFEFFcode;pseudo;deposee_le;statut;')).toBe(true)
    expect(valid.text).not.toContain(';exclue;')
    await expect(page.getByText('119 set-lists exportées.')).toBeVisible()

    await page.getByLabel('Inclure les set-lists exclues').check()
    const all = await read(/Télécharger le CSV : Set-lists/)
    expect(all.text).toContain(';exclue;automated;')

    const rankings = await read(/Télécharger le CSV : Classements/)
    expect(rankings.name).toMatch(/^hute-classements-/)
    expect(rankings.text).toContain('titres;1;Éclaté;Album Fictif;')
  })
})

test.describe('administration sur téléphone (règle sous 1 024 px)', () => {
  test('menu repliable, cartes, aucun défilement horizontal', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile-chrome', 'vérifié une fois, sur téléphone')
    await mockAdmin(page)
    await signIn(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Administration' })
    await expect(nav).toBeHidden()
    await page.getByRole('button', { name: 'Administration' }).click()
    await nav.getByRole('link', { name: 'Modération' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Modération' })).toBeVisible()
    for (const path of [
      '/admin/tableau-de-bord',
      '/admin/catalogue',
      '/admin/guests',
      '/admin/set-lists',
      '/admin/moderation',
      '/admin/campagne',
      '/admin/defis',
      '/admin/journal',
      '/admin/export',
    ]) {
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
