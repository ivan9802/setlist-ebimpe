// DEF-33 : dans le vrai moteur de rendu, chaque carte de la galerie (/__cartes, build de démonstration)
// écrit tous les titres et tous les guests, sans débordement ni texte coupé, dans un corps lisible, et
// son PNG a la taille attendue. Les PNG sont enregistrés avec les résultats du test ; avec
// CARTES_OUT=<dossier>, ils y sont aussi copiés (exemples à valider).
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '@playwright/test'

const SETLISTS = [
  { id: 'setlist-10-g2', tracks: 10, height: 1350 },
  { id: 'setlist-20-g5', tracks: 20, height: 1350 },
  { id: 'setlist-21-g10', tracks: 21, height: 1350 },
  { id: 'setlist-30-g10', tracks: 30, height: 1350 },
  { id: 'setlist-30-g10-story', tracks: 30, height: 1920 },
  { id: 'setlist-40-g10', tracks: 40, height: 1920 },
]

test.describe('cartes de set-list : tout est écrit et lisible (DEF-33)', () => {
  // Rendu à taille réelle : un seul profil suffit.
  test.skip(({ isMobile }) => isMobile)

  for (const card of SETLISTS) {
    test(`${card.id} : ${card.tracks} titres, rien de coupé ni de débordant`, async ({
      page,
    }, info) => {
      await page.goto(`/__cartes?carte=${card.id}`)
      const root = page.locator(`[data-card="${card.id}"]`)
      await expect(root.getByRole('listitem')).toHaveCount(card.tracks)
      await page.evaluate(() => document.fonts.ready)

      const layout = await root.evaluate((el) => {
        const box = (node: Element) => node.getBoundingClientRect()
        const cardBox = box(el.firstElementChild ?? el)
        const paper = el.querySelector('[data-part="paper"]')
        const link = [...el.querySelectorAll('p')].find((p) =>
          p.textContent?.includes('Compose la tienne'),
        )
        const items = [...el.querySelectorAll('li')]
        return {
          paperBottom: paper ? box(paper).bottom - cardBox.top : 0,
          linkTop: link ? box(link).top - cardBox.top : 0,
          // Un texte coupé déborde de sa boîte (scrollWidth) ; une ligne hors carte dépasse son bas.
          clipped: items
            .map((li) => li.lastElementChild as HTMLElement)
            .filter((s) => s.scrollWidth > s.clientWidth + 1).length,
          minFont: Math.min(
            ...items.map((li) =>
              Number.parseFloat(getComputedStyle(li.lastElementChild as Element).fontSize),
            ),
          ),
          lastBottom: items.length ? box(items.at(-1) as Element).bottom - cardBox.top : 0,
        }
      })
      info.annotations.push({ type: 'mise en page', description: JSON.stringify(layout) })
      expect(layout.clipped).toBe(0)
      expect(layout.minFont).toBeGreaterThanOrEqual(16)
      // La feuille (titres et guests) s'arrête au-dessus du lien, l'adhésif et l'angle compris.
      expect(layout.paperBottom).toBeLessThanOrEqual(layout.linkTop)

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: `PNG ${card.id}` }).click(),
      ])
      const png = await readFile(await download.path())
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, card.height])
      await writeFile(info.outputPath(`${card.id}.png`), png)
      const out = process.env.CARTES_OUT
      if (out) {
        await mkdir(out, { recursive: true })
        await writeFile(path.join(out, `${card.id}.png`), png)
      }
    })
  }
})
