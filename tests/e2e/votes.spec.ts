// Défis de vote, sprint 2 (ADR-013 à ADR-016), scénarios E2E 1, 2, 3, 8, 9 et 10 du cadrage :
// duel de guests, votes répétés, chanson d'entrée, plusieurs défis actifs, vote fermé, et le
// compositeur de set-list inchangé. Moteur, sprint 3 (ADR-017, ADR-018) : question des Ultras à
// plusieurs choix, scénarios 12 à 16. Carte au pseudo (DEF-27), scénario 18. Accessibilité (axe,
// sérieux et critiques) et largeur de 320 px.
import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import type { Download, Page } from '@playwright/test'
import type { ChallengeStats } from '../../shared/api-types.ts'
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
  POLL_TITLE,
  challengesWithPoll,
  pollOptions,
  pollStatsFull,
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
    await expect(page.getByRole('heading', { name: 'Ton choix est fait' })).toBeFocused()
    await expect(page.getByText('Ton choix : Artiste Test Alpha')).toBeVisible()

    await page.getByRole('button', { name: 'VOTER ENCORE' }).click()
    await page.getByRole('radio', { name: /Artiste Test Bêta/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByText('Ton choix : Artiste Test Bêta')).toBeVisible()

    const [first, second] = vote.bodies()
    expect(vote.urls()).toEqual(['/api/challenges/4/responses', '/api/challenges/4/responses'])
    expect(first?.optionIds).toEqual([41])
    expect(second?.optionIds).toEqual([42])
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

  test('12 à 14 : question à plusieurs choix, de l’accueil à la confirmation (axe, 320 px)', async ({
    page,
  }) => {
    await mockApi(page, {
      get_challenges: challengesWithPoll(),
      get_challenge_options: (id: number) => (id === 6 ? pollOptions() : options(id)),
      get_challenge_stats: (id: number) => (id === 6 ? pollStatsFull() : stats(id)),
    })
    const vote = await mockVote(page)
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto('/')
    const card = page
      .getByRole('region', { name: 'Votes en cours' })
      .getByRole('article', { name: POLL_TITLE })
    await expect(card).toContainText('Question des Ultras')
    await expect(card).toContainText('Choisis de 2 à 3 réponses.')
    await card.getByRole('link', { name: `${POLL_TITLE} : VOTER` }).click()
    await expect(page).toHaveURL(/\/defis\/6\/voter$/)

    const boxes = page.getByRole('checkbox')
    await expect(boxes).toHaveCount(4)
    await expect(page.getByText('Ce sont des souhaits de fans, pas une annonce.')).toBeVisible()
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    expect(await seriousViolations(page)).toEqual([])

    // 13 : sous le minimum, rien ne part ; au maximum, les autres cases se bloquent.
    await page.getByRole('checkbox', { name: /Bêta/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByRole('alert')).toHaveText(
      'Choisis au moins 2 réponses avant de valider.',
    )
    await page.getByRole('checkbox', { name: /Alpha/ }).check()
    await expect(page.getByText("C'est bon. Tu peux encore en ajouter 1.")).toBeVisible()
    await page.getByRole('checkbox', { name: /Delta/ }).check()
    await expect(page.getByRole('checkbox', { name: /Gamma/ })).toBeDisabled()
    expect(await seriousViolations(page)).toEqual([])
    await page.getByRole('button', { name: 'Valider mon vote' }).click()

    // 14 : confirmation de tous les choix, puis revote avec une clé neuve.
    await expect(page.getByRole('heading', { name: 'Ton choix est fait' })).toBeFocused()
    await expect(
      page.getByText('Tes choix : Artiste Test Bêta, Artiste Test Alpha, Artiste Test Delta'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'VOTER ENCORE' }).click()
    await page.getByRole('checkbox', { name: /Gamma/ }).check()
    await page.getByRole('checkbox', { name: /Delta/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByText('Tes choix : Artiste Test Gamma, Artiste Test Delta')).toBeVisible()
    const [first, second] = vote.bodies()
    expect(first?.optionIds).toEqual([62, 61, 64])
    expect(second?.optionIds).toEqual([63, 64])
    expect(first?.idempotencyKey).not.toBe(second?.idempotencyKey)
  })

  test('15 et 16 : nombre de choix refusé par le serveur, puis résultats au-delà de 100 %', async ({
    page,
  }) => {
    await mockApi(page, {
      get_challenges: challengesWithPoll(),
      get_challenge_options: (id: number) => (id === 6 ? pollOptions() : options(id)),
      get_challenge_stats: (id: number) => (id === 6 ? pollStatsFull() : stats(id)),
    })
    await mockVote(page, [
      { status: 400, error: { code: 'validation', fields: { optionIds: 'count' } } },
    ])
    await page.goto('/defis/6/voter')
    await page.getByRole('checkbox', { name: /Alpha/ }).check()
    await page.getByRole('checkbox', { name: /Bêta/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByRole('alert')).toContainText(
      'Le nombre de choix ne correspond plus à la consigne',
    )

    await page.goto('/defis/6')
    const list = page.getByRole('list', { name: 'Résultats du vote' })
    await expect(list.getByRole('listitem')).toHaveCount(4)
    await expect(list).toContainText('83,3')
    await expect(
      page.getByText('Plusieurs réponses possibles : le total des pourcentages dépasse 100 %.'),
    ).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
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

  test('4 : carte personnelle et story en vrais PNG, partage natif sur mobile', async ({
    page,
  }, info) => {
    await withVotes(page)
    await mockVote(page)
    // Téléphone qui sait partager un fichier : on retient ce qui part dans la feuille de partage.
    await page.addInitScript(() => {
      const w = window as unknown as {
        __shared?: { name: string; type: string; w: number; h: number; text?: string }
      }
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: ShareData) => {
          const file = data.files?.[0]
          if (!file) return
          const view = new DataView(await file.arrayBuffer())
          w.__shared = {
            name: file.name,
            type: file.type,
            w: view.getUint32(16),
            h: view.getUint32(20),
            ...(data.text ? { text: data.text } : {}),
          }
        },
      })
    })
    await page.goto('/defis/4/voter')
    await page.getByRole('radio', { name: /Artiste Test Bêta/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByRole('heading', { name: 'Partage ton vote' })).toBeVisible()
    await page.getByPlaceholder('Entre ton pseudo Ultra').fill('Ultra E2E')
    await page.getByRole('button', { name: 'METTRE MON PSEUDO SUR LA CARTE' }).click()
    await expect(page.getByRole('img', { name: /Aperçu de ta carte/ })).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])

    const card = await pngOf(page, 'Télécharger la carte de mon vote')
    expect(card).toEqual({ name: 'mon-vote-defi-4.png', w: 1080, h: 1350 })
    const story = await pngOf(page, 'Télécharger la carte de mon vote au format story')
    expect(story).toEqual({ name: 'mon-vote-defi-4-story.png', w: 1080, h: 1920 })

    await page.getByRole('button', { name: "Partager l'image" }).click()
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __shared?: unknown }).__shared))
      .toMatchObject({ name: 'mon-vote-defi-4.png', type: 'image/png', w: 1080, h: 1350 })
    const shared = await page.evaluate(
      () => (window as unknown as { __shared: { text: string } }).__shared.text,
    )
    expect(shared).toContain('« Artiste Test Bêta »')
    expect(shared).toContain('/defis/4/voter')
    // Repli toujours là : WhatsApp et le lien.
    await expect(page.getByRole('link', { name: 'Partager sur WhatsApp' })).toHaveAttribute(
      'href',
      /wa\.me\/\?text=.*defis%2F4%2Fvoter/,
    )
    if (info.project.name.startsWith('mobile')) expect(await overflow(page)).toBeLessThanOrEqual(0)
  })

  test('17 : question à plusieurs choix, carte de mes choix en carré et résultats en vrais PNG', async ({
    page,
  }, info) => {
    await mockApi(page, {
      get_challenges: challengesWithPoll(),
      get_challenge_options: (id: number) => (id === 6 ? pollOptions() : options(id)),
      get_challenge_stats: (id: number) => (id === 6 ? pollStatsFull() : stats(id)),
    })
    await mockVote(page)
    await page.goto('/defis/6/voter')
    await page.getByRole('checkbox', { name: /Gamma/ }).check()
    await page.getByRole('checkbox', { name: /Alpha/ }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await expect(page.getByRole('heading', { name: 'Partage ton vote' })).toBeVisible()
    // Sans pseudo : la carte se génère quand même.
    await page.getByRole('button', { name: 'METTRE MON PSEUDO SUR LA CARTE' }).click()
    expect(await seriousViolations(page)).toEqual([])
    if (info.project.name.startsWith('mobile')) expect(await overflow(page)).toBeLessThanOrEqual(0)
    const square = await pngOf(page, 'Télécharger la carte de mon vote au format carré')
    expect(square).toEqual({ name: 'mon-vote-defi-6-carre.png', w: 1080, h: 1080 })
    await expect(page.getByRole('link', { name: 'Partager sur WhatsApp' })).toHaveAttribute(
      'href',
      /Artiste%20Test%20Gamma.*Artiste%20Test%20Alpha/,
    )

    await page.goto('/defis/6')
    await expect(page.getByRole('heading', { name: 'Partage les résultats' })).toBeVisible()
    const results = await pngOf(page, 'Télécharger les résultats au format carré')
    expect(results).toEqual({ name: 'resultats-defi-6-carre.png', w: 1080, h: 1080 })
  })

  test('18 : carte au pseudo, cas le plus chargé, sans chevauchement ni pseudo envoyé (DEF-27)', async ({
    page,
  }, info) => {
    const PSEUDO = 'ÉlodieLaReineDesUltras24'
    const labels = Array.from({ length: 9 }, (_, i) => `Un guest au nom très long numéro ${i + 1}`)
    const rule = { minSelections: 1, maxSelections: 9 }
    const data = challengesWithPoll()
    data.active = (data.active ?? []).map((c) =>
      c.id === 6
        ? {
            ...c,
            ...rule,
            title: 'Les neuf guests que tout le stade veut voir monter avec Himra',
            description:
              'Choisis autant de guests que tu veux : la consigne la plus longue possible.',
          }
        : c,
    )
    const opts = pollOptions()
    await mockApi(page, {
      get_challenges: data,
      get_challenge_options: (id: number) =>
        id === 6
          ? {
              ...opts,
              ...rule,
              options: labels.map((label, i) => ({
                id: 61 + i,
                position: i + 1,
                guestId: i + 1,
                trackId: null,
                label,
                detail: null,
              })),
            }
          : options(id),
      get_challenge_stats: stats,
    })
    const votes = await mockVote(page)
    const traffic: string[] = []
    page.on('request', (r) => traffic.push(`${r.url()} ${r.postData() ?? ''}`))

    await page.goto('/defis/6/voter')
    for (const label of labels.slice(0, 8))
      await page.getByRole('checkbox', { name: label }).check()
    await page.getByRole('button', { name: 'Valider mon vote' }).click()
    await page.getByPlaceholder('Entre ton pseudo Ultra').fill(PSEUDO)
    await page.getByRole('button', { name: 'METTRE MON PSEUDO SUR LA CARTE' }).click()
    await expect(page.getByRole('img', { name: /Aperçu de ta carte/ })).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
    if (info.project.name.startsWith('mobile')) expect(await overflow(page)).toBeLessThanOrEqual(0)

    // Les trois cartes hors écran, mesurées dans le vrai navigateur.
    const layout = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-format]')].map((card) => {
        // Un élément absent mesure 0 : le test échoue sur les comparaisons, sans assertion non nulle.
        const box = (sel: string) =>
          card.querySelector(sel)?.getBoundingClientRect() ?? new DOMRect()
        const paper = box('[data-part="paper"]')
        const nick =
          card.querySelector<HTMLElement>('[data-part="nickname"]') ?? document.createElement('p')
        const items = [...card.querySelectorAll('ol li')].map((li) => li.getBoundingClientRect())
        return {
          format: card.dataset.format,
          text: nick.textContent,
          gap: box('[data-part="cta"]').top - paper.bottom,
          nickInside: nick.getBoundingClientRect().right <= paper.right,
          nickFits: nick.scrollWidth <= nick.clientWidth + 1,
          itemsInside: items.every((r) => r.right <= paper.right && r.bottom <= paper.bottom),
          shown: items.length,
          rest: /\+ \d+ autres?/.test(card.textContent ?? ''),
          among: card.textContent?.includes('parmi 9 propositions'),
        }
      }),
    )
    expect(layout.map((l) => l.format)).toEqual(['card', 'story', 'square'])
    for (const l of layout) {
      expect(l).toMatchObject({
        text: PSEUDO,
        nickInside: true,
        nickFits: true,
        itemsInside: true,
        // Tous les choix, sans « + N autres » (mission cartes, T5).
        shown: 8,
        rest: false,
        among: true,
      })
      expect(l.gap, `${l.format} : la feuille ne touche pas l’appel à voter`).toBeGreaterThan(0)
    }
    for (const [button, size] of [
      ['Télécharger la carte de mon vote', [1080, 1350]],
      ['Télécharger la carte de mon vote au format story', [1080, 1920]],
      ['Télécharger la carte de mon vote au format carré', [1080, 1080]],
    ] as const) {
      const png = await pngOf(page, button)
      expect([png.w, png.h]).toEqual(size)
    }

    // Le pseudo ne part nulle part : ni dans le vote, ni dans une autre requête, ni en stockage.
    expect(Object.keys(votes.bodies()[0] ?? {}).sort()).toEqual([
      'idempotencyKey',
      'optionIds',
      'turnstileToken',
      'website',
    ])
    const encoded = encodeURIComponent(PSEUDO)
    expect(traffic.filter((t) => t.includes(PSEUDO) || t.includes(encoded))).toEqual([])
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    )
    expect(stored).not.toContain('Ultras24')
  })

  test('5 : les résultats et leur carte apparaissent au seuil de 10', async ({ page }) => {
    const at = (n: number): ChallengeStats => ({
      ...duelStatsFull(),
      totals: { participations: n, trackSelections: 0 },
      options:
        n < 10
          ? null
          : [
              { optionId: 41, label: 'Artiste Test Alpha', responses: 4, percent: 40 },
              { optionId: 42, label: 'Artiste Test Bêta', responses: 6, percent: 60 },
            ],
    })
    let current = at(9)
    await mockApi(page, {
      get_challenges: challengesWithVotes(),
      get_challenge_options: options,
      get_challenge_stats: () => current,
    })
    await page.goto('/defis/4')
    await expect(page.getByText(/9 participations pour l'instant/)).toBeVisible()
    await expect(page.getByRole('list', { name: 'Résultats du vote' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Partage les résultats' })).toHaveCount(0)

    current = at(10)
    await page.getByRole('button', { name: 'Actualiser' }).click()
    const list = page.getByRole('list', { name: 'Résultats du vote' })
    // Classés par participations : Bêta (60 %) avant Alpha, même si l'admin l'a mis en second.
    await expect(list.getByRole('listitem').first()).toContainText('Artiste Test Bêta')
    await expect(list.getByRole('listitem').first()).toContainText('60')
    await expect(page.getByRole('heading', { name: 'Partage les résultats' })).toBeVisible()
    expect(await pngOf(page, 'Télécharger la carte des résultats')).toEqual({
      name: 'resultats-defi-4.png',
      w: 1080,
      h: 1350,
    })
    expect(await pngOf(page, 'Télécharger les résultats au format story')).toEqual({
      name: 'resultats-defi-4-story.png',
      w: 1080,
      h: 1920,
    })
  })
})

/** Télécharge une image par son bouton ; nom, signature PNG et taille lue dans l'en-tête IHDR. */
async function pngOf(page: Page, button: string) {
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: button, exact: true }).click()
  const download: Download = await waiting
  const png = await readFile(await download.path())
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  return { name: download.suggestedFilename(), w: png.readUInt32BE(16), h: png.readUInt32BE(20) }
}
