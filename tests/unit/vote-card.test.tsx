// Cartes d'un vote (ADR-015, ADR-020) : modèles personnel et collectif, trois formats, classement.
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import {
  OPTIONS_SHOWN,
  RESULTS_SHOWN,
  VoteCard,
  fitFontSize,
  rankResults,
  type VoteResultLine,
} from '../../src/features/votes/VoteCard.tsx'

const common = { title: 'Qui doit monter sur scène ?', link: 'hute.test/defis/4' }
const at = '2026-12-07T14:02:00Z'
const lines = (labels: string[], responses: number[]): VoteResultLine[] =>
  labels.map((label, i) => {
    const total = responses.reduce((a, b) => a + b, 0)
    return {
      optionId: i + 1,
      label,
      responses: responses[i] ?? 0,
      percent: Math.round(((responses[i] ?? 0) * 1000) / total) / 10,
    }
  })

const size = (el: Element | null) => {
  const style = (el as HTMLElement | null)?.style
  return `${style?.width}x${style?.height}`
}

describe('VoteCard', () => {
  it.each([
    ['card', '1080pxx1350px'],
    ['story', '1080pxx1920px'],
    ['square', '1080pxx1080px'],
  ] as const)('format %s : %s', (format, expected) => {
    const { container } = render(
      <VoteCard
        {...common}
        format={format}
        kind="guest_duel"
        variant="personal"
        choices={['Alpha']}
      />,
    )
    expect(size(container.firstElementChild)).toBe(expected)
  })

  it('carré : la mise en page de la carte, réduite à 80 % (DEF-20)', () => {
    const { container } = render(
      <VoteCard {...common} format="square" kind="poll" variant="personal" choices={['A']} />,
    )
    const inner = container.firstElementChild?.firstElementChild as HTMLElement
    expect(inner.style.transform).toBe('scale(0.8)')
    expect(inner.style.height).toBe('1350px')
  })

  describe('pseudo sur la carte personnelle (DEF-27)', () => {
    const nickOf = (el: Element) => el.querySelector<HTMLElement>('[data-part="nickname"]')

    it('carte collective : le type refuse un pseudo, rien ne s’affiche', () => {
      const { container } = render(
        <VoteCard
          {...common}
          format="card"
          kind="poll"
          variant="results"
          results={lines(['Un', 'Deux'], [6, 4])}
          participations={10}
          computedAt={at}
          // @ts-expect-error DEF-27 : jamais de pseudo sur les résultats.
          nickname="Intrus"
        />,
      )
      expect(nickOf(container)).toBeNull()
      expect(container.textContent).not.toContain('Intrus')
    })

    it('pseudo vide ou nul : la carte d’avant, sans en-tête de pseudo', () => {
      for (const nickname of ['', null]) {
        const { container, unmount } = render(
          <VoteCard
            {...common}
            format="card"
            kind="poll"
            variant="personal"
            choices={['Un', 'Deux']}
            nickname={nickname}
          />,
        )
        expect(nickOf(container)).toBeNull()
        expect(container.textContent).toContain('Mes choix')
        unmount()
      }
    })
  })

  it('question collective à plusieurs réponses : la note « plusieurs réponses »', () => {
    const { container } = render(
      <VoteCard
        {...common}
        format="square"
        kind="poll"
        multiple
        variant="results"
        results={lines(['A', 'B'], [9, 7])}
        participations={12}
        computedAt={at}
      />,
    )
    expect(container.textContent).toContain('plusieurs réponses par participation')
    // Carte collective : un tableau d'affichage, total en très grand, sans feuille de papier.
    expect(container.querySelector('[data-part="total"]')?.textContent).toBe('12participations')
    expect(container.textContent).toContain('Les résultats des Ultras')
    expect(container.querySelector('[data-part="paper"]')).toBeNull()
  })

  it('résultats d’une chanson d’entrée : classés, 6 au plus, total et date', () => {
    const labels = ['A1', 'B2', 'C3', 'D4', 'E5', 'F6', 'G7', 'H8']
    const { container } = render(
      <VoteCard
        {...common}
        format="card"
        kind="entrance_song"
        variant="results"
        results={lines(labels, [1, 9, 2, 8, 3, 7, 4, 6])}
        participations={40}
        computedAt={at}
      />,
    )
    const items = [...container.querySelectorAll('li')].map((li) => li.textContent)
    expect(items).toHaveLength(RESULTS_SHOWN)
    expect(items[0]).toMatch(/^01B2\s*22,5\s%$/)
    expect(items[1]).toMatch(/^02D4/)
    expect(container.textContent).toContain('+ 2 autres')
    expect(container.querySelector('[data-part="total"]')?.textContent).toBe('40participations')
    expect(container.textContent).toContain('Mis à jour le')
    expect(container.textContent).toContain('Tous les résultats : hute.test/defis/4')
  })
})

describe('carte personnelle d’un défi : contexte, options, choix (DEF-33, DEF-34)', () => {
  const duelOptions = [
    { label: 'Artiste Test Alpha', guest: true, image: '/images/guests/alpha.webp' },
    { label: 'Artiste Test Bêta', guest: true },
  ]
  const period = { startsAt: '2026-12-15T08:00:00Z', endsAt: '2026-12-17T22:00:00Z' }

  it('duel : campagne, type, période, question, les deux options en VS, mon choix marqué', () => {
    const { container } = render(
      <VoteCard
        {...common}
        format="card"
        kind="guest_duel"
        question="Quel artiste préfères-tu voir aux côtés de HIMRA ?"
        guests
        variant="personal"
        options={duelOptions}
        choices={['Artiste Test Bêta']}
        period={period}
      />,
    )
    const text = container.textContent ?? ''
    expect(text).toContain("HIMRA ULTRA · 26.12 · Stade d'Ebimpé")
    expect(text).toMatch(/Duel de guests · du 15\/12(\/2026)? au 17\/12/)
    expect(text).toContain(common.title)
    expect(container.querySelector('[data-part="question"]')?.textContent).toBe(
      'Quel artiste préfères-tu voir aux côtés de HIMRA ?',
    )
    // La carte personnelle porte la feuille crème scotchée de la set-list.
    expect(container.querySelector('[data-part="paper"]')).not.toBeNull()
    expect(text).toContain('VS')
    const panels = container.querySelectorAll('[data-part="duel"] > div')
    expect([...panels].map((p) => p.hasAttribute('data-mine'))).toEqual([false, true])
    expect(panels[1]?.textContent).toContain('Mon choix')
    // Portrait validé pour Alpha (DEF-34) ; Bêta sans portrait : monogramme.
    expect(panels[0]?.querySelector('img')?.getAttribute('src')).toBe('/images/guests/alpha.webp')
    expect(panels[1]?.querySelector('img')).toBeNull()
    expect(panels[1]?.textContent).toContain('AR')
    expect(text).toContain('Et toi, tu choisis qui ?')
    expect(text).toContain('Vote aussi : hute.test/defis/4')
    expect(text).toContain('des souhaits, pas une annonce')
  })

  it('pseudo : « Le choix de » suivi du pseudo et du choix', () => {
    const { container } = render(
      <VoteCard
        {...common}
        format="card"
        kind="guest_duel"
        variant="personal"
        options={duelOptions}
        choices={['Artiste Test Alpha']}
        nickname="Fan d'Alpha"
      />,
    )
    expect(container.textContent).toContain('Le choix de')
    expect(container.querySelector('[data-part="nickname"]')?.textContent).toBe("Fan d'Alpha")
    const mine = container.querySelector('[data-part="duel"] [data-mine]')
    expect(mine?.textContent).toContain('Artiste Test Alpha')
  })

  it(`jusqu’à ${OPTIONS_SHOWN} options : mes choix numérotés, les autres propositions rappelées`, () => {
    const options = ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six'].map((label) => ({ label }))
    const { container } = render(
      <VoteCard
        {...common}
        format="card"
        kind="poll"
        multiple
        variant="personal"
        options={options}
        choices={['Cinq', 'Deux']}
      />,
    )
    const items = [...container.querySelectorAll('[data-part="choices"] li')]
    expect(items.map((li) => li.textContent)).toEqual(['01Cinq', '02Deux'])
    expect(container.querySelector('[data-part="others"]')?.textContent).toBe(
      'parmi 6 propositions · les autres : Un · Trois · Quatre · Six',
    )
    expect(container.textContent).toContain('Mes choix')
    expect(container.textContent).toContain('Et toi, tu choisis quoi ?')
  })

  it('plus de 6 options : tous mes choix, dans mon ordre, sans « + N autres »', () => {
    const options = Array.from({ length: 20 }, (_, i) => ({ label: `Option ${i + 1}` }))
    const choices = options
      .slice(0, 12)
      .map((o) => o.label)
      .reverse()
    const { container } = render(
      <VoteCard
        {...common}
        format="card"
        kind="poll"
        variant="personal"
        options={options}
        choices={choices}
      />,
    )
    const items = [...container.querySelectorAll('li')].map((li) => li.textContent)
    expect(items).toEqual(choices.map((c, i) => `${String(i + 1).padStart(2, '0')}${c}`))
    // Au-delà de 6 options, le nombre seulement : la liste des 8 autres chargerait la feuille.
    expect(container.querySelector('[data-part="others"]')?.textContent).toBe(
      'parmi 20 propositions',
    )
    expect(container.textContent).not.toMatch(/\+ \d+ autres?/)
  })

  it('sans la liste des options : mes choix seuls, comme avant', () => {
    const { container } = render(
      <VoteCard
        {...common}
        format="story"
        kind="entrance_song"
        variant="personal"
        choices={['Éclaté']}
      />,
    )
    expect(container.textContent).toContain('Mon choix')
    expect(container.textContent).toContain('Éclaté')
  })
})

describe('règles de calcul', () => {
  it('rankResults : plus de réponses d’abord, ordre de l’admin à égalité', () => {
    const ranked = rankResults([
      { id: 'a', responses: 3 },
      { id: 'b', responses: 5 },
      { id: 'c', responses: 3 },
    ])
    expect(ranked.map((x) => x.id)).toEqual(['b', 'a', 'c'])
  })

  it('fitFontSize : plafonné, puis réduit pour tenir sur la ligne', () => {
    expect(fitFontSize('Éclaté', 110, 784)).toBe(110)
    expect(fitFontSize('Un titre vraiment très long pour la carte', 110, 784)).toBeLessThan(40)
  })
})
