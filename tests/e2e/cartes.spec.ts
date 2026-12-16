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

const VOTES = [
  {
    id: 'vote-duel',
    height: 1350,
    badges: 1,
    texts: ['Albinny', 'Philipayne', 'VS', 'Le choix de', 'ULTRA_225'],
  },
  { id: 'vote-duel-story', height: 1920, badges: 1, texts: ['VS'] },
  { id: 'vote-duel-square', height: 1080, badges: 1, texts: ['VS'] },
  { id: 'vote-duel-sans-portrait', height: 1350, badges: 1, texts: ['Mon choix'] },
  {
    id: 'vote-entree',
    height: 1350,
    badges: 0,
    texts: ["Y'a pas drap", 'Et toi, tu choisis quoi ?', 'Tchoukou Tchoukou Drill'],
  },
  {
    id: 'vote-question-guests',
    height: 1350,
    badges: 0,
    texts: ['Guest sans portrait', 'Le choix de', 'Philipayne'],
  },
  {
    id: 'vote-question-longue',
    height: 1350,
    badges: 0,
    texts: ['parmi 20 propositions', 'Guest proposé numéro 10'],
  },
  // Carte collective : pas d'appel à voter, le contenu s'arrête au-dessus du rappel du souhait.
  {
    id: 'resultats-duel',
    height: 1350,
    badges: 0,
    texts: ['Les résultats des Ultras', /1\s250/, /58\s%/, /42\s%/],
  },
  {
    id: 'resultats-question-story',
    height: 1920,
    badges: 0,
    texts: ['Les résultats des Ultras', '125', '+ 2 autres', "Kwaku DMC, Reggie, O'Kenneth"],
  },
]

test.describe('cartes de défi : contexte, options et choix lisibles (DEF-33, DEF-34)', () => {
  test.skip(({ isMobile }) => isMobile)

  for (const card of VOTES) {
    test(`${card.id} : question, options et choix sans débordement`, async ({ page }, info) => {
      await page.goto(`/__cartes?carte=${card.id}`)
      const root = page.locator(`[data-card="${card.id}"]`)
      await expect(root.locator('[data-part="body"]')).toBeAttached()
      await page.evaluate(() => document.fonts.ready)
      // Les portraits du duel sont chargés avant la mesure et le rendu.
      await root.evaluate((el) =>
        Promise.all([...el.querySelectorAll('img')].map((img) => img.decode().catch(() => null))),
      )
      for (const text of card.texts)
        await expect(root.getByText(text, { exact: false }).first()).toBeAttached()
      await expect(root.locator('[data-part="badge"]')).toHaveCount(card.badges)

      const layout = await root.evaluate((el) => {
        const frame = el.querySelector('[data-part="body"]')?.parentElement as HTMLElement
        const body = el.querySelector('[data-part="body"]') as HTMLElement
        const below = (el.querySelector('[data-part="cta"]') ??
          el.querySelector('[data-part="footer"]')) as HTMLElement
        return {
          bodyBottom: body.offsetTop + body.offsetHeight,
          ctaTop: below.offsetTop,
          clipped: [...body.querySelectorAll('p, span, li')].filter(
            (n) => (n as HTMLElement).scrollWidth > (n as HTMLElement).clientWidth + 1,
          ).length,
          frame: frame.offsetHeight,
          images: [...el.querySelectorAll('img')].map((img) => img.naturalWidth),
        }
      })
      info.annotations.push({ type: 'mise en page', description: JSON.stringify(layout) })
      expect(layout.clipped).toBe(0)
      expect(layout.bodyBottom).toBeLessThanOrEqual(layout.ctaTop)
      expect(layout.images.every((w) => w > 0)).toBe(true)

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

test.describe('story « Mon casting » : affiche personnelle, aucun nom coupé', () => {
  test.skip(({ isMobile }) => isMobile)

  for (const n of [3, 5, 10]) {
    test(`casting-${n} : ${n} artistes numérotés, la feuille au-dessus de l’appel`, async ({
      page,
    }, info) => {
      const id = `casting-${n}`
      await page.goto(`/__cartes?carte=${id}`)
      const root = page.locator(`[data-card="${id}"]`)
      await expect(root.locator('[data-part="paper"]')).toBeAttached()
      await page.evaluate(() => document.fonts.ready)
      await expect(root.locator('[data-part="paper"] li')).toHaveCount(n)
      await expect(root.locator('[data-part="counts"]')).toHaveText(
        new RegExp(`Mon casting · ${n} artistes`, 'i'),
      )
      const layout = await root.evaluate((el) => {
        const paper = el.querySelector('[data-part="paper"]') as HTMLElement
        const cta = el.querySelector('[data-part="cta"]') as HTMLElement
        const nick = el.querySelector('[data-part="nickname"]') as HTMLElement
        return {
          paperBottom: paper.offsetTop + paper.offsetHeight,
          ctaTop: cta.offsetTop,
          nickFits: nick.scrollWidth <= 936,
          clipped: [...paper.querySelectorAll('li span')].filter(
            (s) => (s as HTMLElement).scrollWidth > (s as HTMLElement).clientWidth + 1,
          ).length,
          minFont: Math.min(
            ...[...paper.querySelectorAll('li span')].map((s) =>
              parseFloat(getComputedStyle(s).fontSize),
            ),
          ),
          images: el.querySelectorAll('img').length,
        }
      })
      info.annotations.push({ type: 'mise en page', description: JSON.stringify(layout) })
      expect(layout.clipped).toBe(0)
      expect(layout.nickFits).toBe(true)
      expect(layout.paperBottom).toBeLessThanOrEqual(layout.ctaTop - 16)
      expect(layout.minFont).toBeGreaterThanOrEqual(24)
      expect(layout.images).toBe(0)

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: `PNG ${id}` }).click(),
      ])
      const png = await readFile(await download.path())
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920])
      await writeFile(info.outputPath(`${id}.png`), png)
      const out = process.env.CARTES_OUT
      if (out) {
        await mkdir(out, { recursive: true })
        await writeFile(path.join(out, `${id}.png`), png)
      }
    })
  }
})
