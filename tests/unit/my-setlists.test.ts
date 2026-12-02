// Set-lists déposées depuis cet appareil : codes seulement, 5 au plus, les plus récentes d'abord.
import { describe, expect, it } from 'vitest'
import {
  MY_SETLISTS_KEY,
  MY_SETLISTS_MAX,
  forgetSetlist,
  isMySetlist,
  readMySetlists,
  rememberSetlist,
} from '../../src/features/share/mySetlists.ts'
import { createSafeStorage } from '../../src/lib/storage.ts'

const memory = () => createSafeStorage(() => undefined)
const code = (n: number) => `K7QM2XH9P${'ABCDEFGHJK'[n]}`

describe('mes set-lists (stockage local)', () => {
  it('retient le code et l’instant, la plus récente d’abord, sans doublon', () => {
    const storage = memory()
    rememberSetlist(code(0), storage, 1)
    rememberSetlist(code(1), storage, 2)
    rememberSetlist(code(0), storage, 3)
    expect(readMySetlists(storage)).toEqual([
      { code: code(0), at: 3 },
      { code: code(1), at: 2 },
    ])
    expect(isMySetlist(code(1), storage)).toBe(true)
    expect(isMySetlist(code(2), storage)).toBe(false)
  })

  it(`n’en garde que ${MY_SETLISTS_MAX}`, () => {
    const storage = memory()
    for (let i = 0; i < 7; i++) rememberSetlist(code(i), storage, i)
    const list = readMySetlists(storage)
    expect(list).toHaveLength(MY_SETLISTS_MAX)
    expect(list[0]?.code).toBe(code(6))
  })

  it('oublie une set-list retirée, et vide la clé quand il n’en reste aucune', () => {
    const storage = memory()
    rememberSetlist(code(0), storage, 1)
    rememberSetlist(code(1), storage, 2)
    forgetSetlist(code(1), storage)
    expect(readMySetlists(storage).map((s) => s.code)).toEqual([code(0)])
    forgetSetlist(code(0), storage)
    expect(storage.get(MY_SETLISTS_KEY)).toBeNull()
  })

  it('ignore un code mal formé et un stockage abîmé', () => {
    const storage = memory()
    rememberSetlist('pas-un-code', storage, 1)
    expect(readMySetlists(storage)).toEqual([])
    storage.set(MY_SETLISTS_KEY, '{pas du json')
    expect(readMySetlists(storage)).toEqual([])
    storage.set(
      MY_SETLISTS_KEY,
      JSON.stringify([
        { code: 'x', at: 1 },
        { code: code(0), at: 2 },
      ]),
    )
    expect(readMySetlists(storage)).toEqual([{ code: code(0), at: 2 }])
  })
})
