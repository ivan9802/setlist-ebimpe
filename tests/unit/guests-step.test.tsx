import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router'
import { ToastProvider } from '../../src/components/ui/Toast.tsx'
import { draftStore } from '../../src/features/draft/store.ts'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import type { Stats } from '../../shared/api-types.ts'
import { catalogWithoutGuests, makeCatalog } from '../fixtures/catalog.ts'
import { statsBelowThreshold, statsFull } from '../fixtures/stats.ts'

const rpc = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...args),
  readPublic: (fn: string, options: unknown) => rpc(fn, {}, options),
}))
const { GuestsStep, crowdPercents } = await import('../../src/pages/compose/GuestsStep.tsx')

/** Réponses par fonction : catalogue et classements (get_stats) séparés. */
function answer(stats: Stats = statsBelowThreshold(), catalog = makeCatalog()) {
  rpc.mockImplementation((fn: string) =>
    Promise.resolve({ ok: true, value: fn === 'get_stats' ? stats : catalog }),
  )
}

function Location() {
  return <p data-testid="lieu">{useLocation().pathname}</p>
}

function renderStep(entry: InitialEntry = '/composer/guests') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ToastProvider>
        <Routes>
          <Route path="/composer/guests" element={<GuestsStep />} />
          <Route path="/composer/recap" element={<h1>Récap</h1>} />
          <Route path="/composer/morceaux" element={<h1>Morceaux</h1>} />
        </Routes>
        <Location />
      </ToastProvider>
    </MemoryRouter>,
  )
}

const card = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

beforeEach(() => {
  window.localStorage.clear()
  draftStore.reset()
  draftStore.addTrack(1, 20)
  answer()
})

afterEach(() => {
  resetResourceCache()
  rpc.mockReset()
})

describe('étape Guests (maquettes 04 et 04b)', () => {
  it('présente les guests comme des souhaits, avec un compteur sur 5 (RG-GST-05)', async () => {
    renderStep()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Les guests que je veux voir sur scène' }),
    ).toBeTruthy()
    expect(screen.getByText('Ce sont des souhaits de fans, pas une annonce.')).toBeTruthy()
    await screen.findByRole('list', { name: 'Guests proposés' })
    expect(screen.getAllByRole('listitem')).toHaveLength(8)
    expect(screen.getByText('0 sur 5 guests')).toBeTruthy()
  })

  it('ajoute puis retire un guest ; la carte dit son état', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    const alpha = card('Artiste Test Alpha')
    expect(alpha.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(alpha)
    expect(alpha.getAttribute('aria-pressed')).toBe('true')
    expect(within(alpha).getByText('Dans mon casting')).toBeTruthy()
    expect(screen.getByText('1 sur 5 guests')).toBeTruthy()
    fireEvent.click(alpha)
    expect(draftStore.getSnapshot().guestIds).toEqual([])
  })

  it('refuse un 6e guest avec la raison écrite, et laisse retirer (CA-06)', async () => {
    for (const id of [1, 2, 3, 4, 5]) draftStore.toggleGuest(id, 5)
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    const reason = screen.getByText(
      'Ton casting est complet. Retire un guest pour en choisir un autre.',
    )
    const zeta = card('Artiste Test Zêta')
    expect(zeta.getAttribute('aria-disabled')).toBe('true')
    expect(zeta.getAttribute('aria-describedby')).toBe(reason.id)
    expect(within(zeta).getByText('Casting complet')).toBeTruthy()
    fireEvent.click(zeta)
    expect(draftStore.getSnapshot().guestIds).toHaveLength(5)
    fireEvent.click(card('Artiste Test Alpha'))
    expect(draftStore.getSnapshot().guestIds).toEqual([2, 3, 4, 5])
  })

  it('sans guest, « Passer cette étape » mène au récapitulatif (CA-07, UC-05 3a)', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    fireEvent.click(screen.getByRole('button', { name: 'Passer cette étape' }))
    expect(draftStore.getSnapshot().guestIds).toEqual([])
    expect(screen.getByTestId('lieu').textContent).toBe('/composer/recap')
  })

  it('avec un casting, « Passer » disparaît : rien ne s’efface sans le demander (DEF-6)', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    fireEvent.click(card('Artiste Test Alpha'))
    expect(screen.queryByRole('button', { name: 'Passer cette étape' })).toBeNull()
    fireEvent.click(card('Artiste Test Alpha'))
    expect(screen.getByRole('button', { name: 'Passer cette étape' })).toBeTruthy()
    fireEvent.click(card('Artiste Test Alpha'))
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    expect(draftStore.getSnapshot().guestIds).toEqual([1])
  })

  it('une carte choisie montre la part des Ultras qui veulent ce guest', async () => {
    answer(statsFull())
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    const alpha = card('Artiste Test Alpha')
    expect(within(alpha).queryByText(/des Ultras le veulent aussi/)).toBeNull()
    fireEvent.click(alpha)
    expect(await within(alpha).findByText(/^44\s% des Ultras le veulent aussi$/)).toBeTruthy()
    expect(alpha.getAttribute('aria-pressed')).toBe('true')
  })

  it('sous le seuil de publication, aucune part n’est affichée', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    fireEvent.click(card('Artiste Test Alpha'))
    await Promise.resolve()
    expect(screen.queryByText(/des Ultras le veulent aussi/)).toBeNull()
  })

  it('« Continuer » garde le casting et mène au récapitulatif', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    fireEvent.click(card('Artiste Test Bêta'))
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }))
    expect(draftStore.getSnapshot().guestIds).toEqual([2])
    expect(screen.getByTestId('lieu').textContent).toBe('/composer/recap')
  })

  it('arrivé depuis l’accueil sans titre, la suite mène aux titres', async () => {
    draftStore.reset()
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    fireEvent.click(screen.getByRole('button', { name: 'Choisir mes titres' }))
    expect(screen.getByTestId('lieu').textContent).toBe('/composer/morceaux')
  })

  it('saute l’étape quand aucun guest n’est actif (UC-05, 1a), sans boucler au retour', async () => {
    rpc.mockResolvedValue({ ok: true, value: catalogWithoutGuests() })
    const { unmount } = renderStep()
    expect(await screen.findByRole('heading', { name: 'Récap' })).toBeTruthy()
    unmount()
    resetResourceCache()
    renderStep({ pathname: '/composer/guests', state: { back: true } })
    expect(await screen.findByRole('heading', { name: 'Morceaux' })).toBeTruthy()
  })

  it('montre des silhouettes pendant le chargement, une bannière en cas d’échec', async () => {
    rpc.mockResolvedValueOnce({ ok: false, error: { code: 'network', status: null } })
    renderStep()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(await screen.findByText('Impossible de charger les guests.')).toBeTruthy()
    rpc.mockResolvedValue({ ok: true, value: makeCatalog() })
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('list', { name: 'Guests proposés' })).toBeTruthy()
  })
})

describe('étape Guests : découvrir un guest (sprint G2)', () => {
  it('la carte affiche la catégorie sous le nom', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    expect(within(card('Artiste Test Alpha')).getByText('Rap')).toBeTruthy()
    expect(within(card('Artiste Test Bêta')).getByText('Afro')).toBeTruthy()
  })

  it('un bouton « i » seulement pour les guests qui ont une description', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    expect(screen.getByRole('button', { name: 'À propos de Artiste Test Alpha' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'À propos de Artiste Test Gamma' })).toBeNull()
  })

  it('la fiche montre la description, rappelle le souhait, et ajoute au casting', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    fireEvent.click(screen.getByRole('button', { name: 'À propos de Artiste Test Alpha' }))
    const sheet = screen.getByRole('dialog', { name: 'Artiste Test Alpha' })
    expect(within(sheet).getByText(/Artiste fictif n° 1/)).toBeTruthy()
    expect(within(sheet).getByText(/ni annoncée ni confirmée/)).toBeTruthy()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Ajouter à mon casting' }))
    expect(draftStore.getSnapshot().guestIds).toEqual([1])
    fireEvent.click(screen.getByRole('button', { name: 'À propos de Artiste Test Alpha' }))
    expect(
      within(screen.getByRole('dialog', { name: 'Artiste Test Alpha' })).getByRole('button', {
        name: 'Retirer de mon casting',
      }),
    ).toBeTruthy()
  })

  it('casting complet : la fiche explique la limite au lieu de proposer l’ajout', async () => {
    for (const id of [3, 4, 5, 6, 7]) draftStore.toggleGuest(id, 5)
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    fireEvent.click(screen.getByRole('button', { name: 'À propos de Artiste Test Bêta' }))
    const sheet = screen.getByRole('dialog', { name: 'Artiste Test Bêta' })
    expect(within(sheet).queryByRole('button', { name: 'Ajouter à mon casting' })).toBeNull()
    expect(within(sheet).getByText(/Ton casting est complet/)).toBeTruthy()
  })

  it('l’ordre des cartes est mélangé, et le même à chaque retour sur l’étape', async () => {
    const order = () =>
      screen.getAllByRole('listitem').map((li) => li.querySelector('button')?.textContent)
    const view = renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    const first = order()
    view.unmount()
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    expect(order()).toEqual(first)
  })
})

describe('crowdPercents', () => {
  it('arrondit la part de chaque guest choisi au moins une fois', () => {
    const stats = statsFull()
    stats.guests = [
      { guestId: 1, name: 'A', selections: 10, percent: 43.6 },
      { guestId: 2, name: 'B', selections: 1, percent: 0.4 },
      { guestId: 3, name: 'C', selections: 0, percent: 0 },
    ]
    expect([...crowdPercents(stats)]).toEqual([
      [1, 44],
      [2, 0],
    ])
  })

  it('ignore une réponse absente, sous le seuil ou mal formée', () => {
    expect(crowdPercents(undefined).size).toBe(0)
    expect(crowdPercents(statsBelowThreshold()).size).toBe(0)
    expect(crowdPercents(makeCatalog() as unknown as Stats).size).toBe(0)
  })
})
