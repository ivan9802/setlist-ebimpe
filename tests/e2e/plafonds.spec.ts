// DEF-29 : campagne réglée par l'admin à 30 titres et 10 guests. Le compositeur suit la limite et
// les cartes PNG restent lisibles avec 25 titres et 8 guests (le plus gros catalogue fictif).
import { readFile, writeFile } from 'node:fs/promises'
import { makeCatalog } from '../fixtures/catalog.ts'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { expect, mockApi, seedDraft, test } from './fixtures.ts'

const bigCampaign = () => {
  const catalog = makeCatalog()
  return { ...catalog, campaign: { ...catalog.campaign, maxTracks: 30, maxGuests: 10 } }
}

test('limite de 30 titres et 10 guests : compteurs, dépôt et cartes PNG', async ({
  page,
}, testInfo) => {
  await mockApi(page, { get_catalog: bigCampaign() })
  await seedDraft(page, {
    trackIds: Array.from({ length: 25 }, (_, i) => i + 1),
    guestIds: [1, 2, 3, 4, 5, 6, 7, 8],
    nickname: 'ULTRA_225',
  })
  await page.goto('/composer/guests')
  await expect(page.getByText('8 sur 10 guests')).toBeAttached()
  await page.goto('/composer/morceaux')
  await expect(page.getByText('25 sur 30 titres').first()).toBeAttached()

  await page.goto('/composer/recap')
  await page.locator('form button[type="submit"]').click()
  await expect(page).toHaveURL(new RegExp(`/merci/${FIXTURE_CODE}$`))

  for (const [name, height, file] of [
    ["Télécharger l'image de ma set-list", 1350, 'carte-25-titres-8-guests.png'],
    ['Télécharger la story de mon casting', 1920, 'casting-8-guests.png'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name }).click(),
    ])
    const png = await readFile(await download.path())
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, height])
    await writeFile(testInfo.outputPath(file), png)
  }
})
