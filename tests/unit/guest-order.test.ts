import { afterEach, describe, expect, it, vi } from 'vitest'
import { sessionSeed, shuffledBySeed } from '../../src/features/guests/order.ts'

const items = Array.from({ length: 8 }, (_, i) => ({ id: i + 1 }))
const ids = (list: { id: number }[]) => list.map((x) => x.id)

afterEach(() => {
  window.sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('ordre des guests (sprint G2, DEF-8)', () => {
  it('même graine, même ordre ; rien ne se perd ni ne se double', () => {
    const a = shuffledBySeed(items, 42)
    expect(ids(shuffledBySeed(items, 42))).toEqual(ids(a))
    expect([...ids(a)].sort((x, y) => x - y)).toEqual(ids(items))
  })

  it('ne dépend pas de l’ordre reçu (celui de l’admin)', () => {
    expect(ids(shuffledBySeed([...items].reverse(), 7))).toEqual(ids(shuffledBySeed(items, 7)))
  })

  it('des graines différentes donnent des ordres différents', () => {
    const orders = new Set(
      [1, 2, 3, 4, 5, 6].map((seed) => ids(shuffledBySeed(items, seed)).join()),
    )
    expect(orders.size).toBeGreaterThan(4)
  })

  it('chaque guest a sa chance d’être en tête', () => {
    const first = new Set(
      Array.from({ length: 200 }, (_, seed) => shuffledBySeed(items, seed + 1)[0]?.id),
    )
    expect(first.size).toBe(items.length)
  })

  it('n’altère pas la liste reçue', () => {
    const copy = [...items]
    shuffledBySeed(items, 3)
    expect(items).toEqual(copy)
  })

  it('la graine reste la même pendant la session', () => {
    const seed = sessionSeed()
    expect(seed).toBeGreaterThan(0)
    expect(sessionSeed()).toBe(seed)
    expect(window.sessionStorage.getItem('hute.guest-order-seed')).toBe(String(seed))
  })

  it('sans sessionStorage (navigateur bridé), une graine en mémoire suffit', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('refusé')
    })
    const seed = sessionSeed()
    expect(sessionSeed()).toBe(seed)
  })
})
