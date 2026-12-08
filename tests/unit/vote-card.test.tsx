// Cartes d'un vote (ADR-015, DEF-13) : contenu des quatre modèles, deux formats, classement.
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import {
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
  ] as const)('format %s : %s, pas de format carré', (format, expected) => {
    const { container } = render(
      <VoteCard {...common} format={format} kind="guest_duel" variant="personal" choice="Alpha" />,
    )
    expect(size(container.firstElementChild)).toBe(expected)
  })

  it('duel personnel : monogramme, choix, adversaire, souhait de fans, aucune image', () => {
    const { container } = render(
      <VoteCard
        {...common}
        format="card"
        kind="guest_duel"
        variant="personal"
        choice="Artiste Test Alpha"
        other="Artiste Test Bêta"
      />,
    )
    const text = container.textContent ?? ''
    expect(text).toContain('Mon choix')
    expect(text).toContain('AR')
    expect(text).toContain('contre Artiste Test Bêta')
    expect(text).toContain('Duel de guests')
    expect(text).toContain('des souhaits, pas une annonce')
    expect(text).toContain('Vote aussi : hute.test/defis/4')
    expect(container.querySelector('img')).toBeNull()
  })

  it('chanson d’entrée personnelle : libellé dédié, pas de monogramme', () => {
    const { container } = render(
      <VoteCard
        {...common}
        format="story"
        kind="entrance_song"
        variant="personal"
        choice="Éclaté"
      />,
    )
    expect(container.textContent).toContain("Ma chanson d'entrée")
    expect(container.textContent).toContain('Éclaté')
    expect(container.textContent).not.toContain('contre')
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
    expect(items[0]).toMatch(/^B2\s*22,5\s%$/)
    expect(items[1]).toMatch(/^D4/)
    expect(container.textContent).toContain('+ 2 autres titres')
    expect(container.textContent).toContain('40 participations')
    expect(container.textContent).toContain('Mis à jour le')
    expect(container.textContent).toContain('Tous les résultats : hute.test/defis/4')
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
