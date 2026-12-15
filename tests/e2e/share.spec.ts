import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { expect, mockApi, seedDraft, test } from './fixtures.ts'

/** Dépose une set-list de 7 titres et arrive sur la confirmation. */
async function deposit(page: Page) {
  await seedDraft(page, {
    trackIds: [1, 2, 3, 4, 5, 6, 7],
    guestIds: [1, 2],
    nickname: 'ULTRA_225',
  })
  await page.goto('/composer/recap')
  await page.locator('form button[type="submit"]').click()
  await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
  // DEF-32 : en tête, l'aperçu du PNG qui sera partagé.
  await expect(
    page.getByRole('img', { name: /^Aperçu de ta carte : la set-list de ULTRA_225/ }),
  ).toBeVisible()
}

/** Canaux comptés par le Worker (POST /api/share), dans l'ordre des appuis. */
function sharedChannels(page: Page): string[] {
  const channels: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/share')) {
      channels.push((request.postDataJSON() as { channel: string }).channel)
    }
  })
  return channels
}

test.describe('confirmation et partage (maquette 06, UC-07)', () => {
  test('la carte téléchargée est un PNG de 1 080 × 1 350 (CDC : carte portrait)', async ({
    page,
  }) => {
    await deposit(page)
    await page.getByText('Ma set-list en texte et son code').click()
    await expect(page.getByText(FIXTURE_CODE, { exact: true })).toBeVisible()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: "Télécharger l'image de ma set-list" }).click(),
    ])
    expect(download.suggestedFilename()).toBe(`ma-set-list-${FIXTURE_CODE}.png`)
    const png = await readFile(await download.path())
    // Signature PNG, puis largeur et hauteur dans l'en-tête IHDR.
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    expect(png.readUInt32BE(16)).toBe(1080)
    expect(png.readUInt32BE(20)).toBe(1350)
  })

  test('la story téléchargée est un PNG de 1 080 × 1 920 (statut, story)', async ({ page }) => {
    await deposit(page)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: "Télécharger l'image au format story" }).click(),
    ])
    expect(download.suggestedFilename()).toBe(`ma-set-list-${FIXTURE_CODE}-story.png`)
    const png = await readFile(await download.path())
    expect(png.readUInt32BE(16)).toBe(1080)
    expect(png.readUInt32BE(20)).toBe(1920)
  })

  test('la story « Mon casting » est un PNG de 1 080 × 1 920 (sprint G4)', async ({ page }) => {
    await deposit(page)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Télécharger la story de mon casting' }).click(),
    ])
    expect(download.suggestedFilename()).toBe(`mon-casting-${FIXTURE_CODE}-story.png`)
    const png = await readFile(await download.path())
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    expect(png.readUInt32BE(16)).toBe(1080)
    expect(png.readUInt32BE(20)).toBe(1920)
  })

  test('l’auteur retrouve sa set-list depuis l’accueil, puis ses actions sur /t/:code', async ({
    page,
  }) => {
    await deposit(page)
    await page.goto('/')
    await page.getByRole('link', { name: 'Revoir et partager' }).click()
    await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))
    await page.goto(`/t/${FIXTURE_CODE}`)
    await expect(
      page.getByRole('button', { name: "Télécharger l'image au format story" }),
    ).toBeVisible()
  })

  test('WhatsApp et le lien sont comptés par canal (RG-PAR-02, RG-PAR-03)', async ({
    page,
    context,
  }) => {
    await context.route('https://wa.me/**', (route) => route.fulfill({ body: 'WhatsApp' }))
    const channels = sharedChannels(page)
    await deposit(page)
    const whatsapp = page.getByRole('link', { name: 'Partager sur WhatsApp' })
    const href = (await whatsapp.getAttribute('href')) ?? ''
    expect(decodeURIComponent(href)).toContain(`/t/${FIXTURE_CODE}`)
    const [popup] = await Promise.all([page.waitForEvent('popup'), whatsapp.click()])
    await popup.close()
    await page.getByRole('button', { name: 'Copier le lien de ma set-list' }).click()
    await expect(page.getByText('Lien copié.')).toBeVisible()
    await expect.poll(() => channels).toEqual(['whatsapp', 'copy'])
  })

  test('ouverte par l’adresse seule, la page se charge par le code (DA §7.5)', async ({ page }) => {
    await page.goto(`/merci/${FIXTURE_CODE}`)
    await page.getByText('Ma set-list en texte et son code').click()
    await expect(page.getByRole('figure', { name: 'La set-list de Fan_Test' })).toBeVisible()
    await page.getByRole('button', { name: '+ 7 autres titres' }).click()
    await expect(page.getByRole('figure').getByRole('listitem')).toHaveCount(12)
  })

  test('sous la carte, les résultats puis « COMPOSER UNE NOUVELLE SET-LIST » (DEF-32)', async ({
    page,
  }) => {
    await deposit(page)
    const results = page.getByRole('region', { name: 'Les résultats des Ultras' })
    await expect(results.getByRole('list', { name: 'Titres les plus demandés' })).toBeVisible()
    await page.getByRole('button', { name: 'COMPOSER UNE NOUVELLE SET-LIST' }).click()
    await expect(page).toHaveURL(/\/composer\/morceaux$/)
    await expect(page.getByText('0 sur 20 titres').first()).toBeAttached()
  })

  test('code inconnu ou set-list exclue : plus disponible (RG-PUB-02)', async ({ page }) => {
    await mockApi(page, { get_public_playlist: null })
    await page.goto(`/merci/${FIXTURE_CODE}`)
    await expect(
      page.getByRole('heading', { name: "Cette set-list n'est plus disponible." }),
    ).toBeVisible()
    await page.getByRole('link', { name: 'Composer ma set-list' }).click()
    await expect(page).toHaveURL(/\/composer\/morceaux$/)
  })

  test('aucune violation axe sérieuse sur la confirmation', async ({ page }) => {
    await deposit(page)
    // La feuille et la souche entrent en fondu : les contrastes se mesurent une fois posées.
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== 'running'),
    )
    const { violations } = await new AxeBuilder({ page }).analyze()
    const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([])
  })
})
