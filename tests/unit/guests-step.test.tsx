import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router'
import { ToastProvider } from '../../src/components/ui/Toast.tsx'
import { draftStore } from '../../src/features/draft/store.ts'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { catalogWithoutGuests, makeCatalog } from '../fixtures/catalog.ts'

const rpc = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...args),
  readPublic: (fn: string, options: unknown) => rpc(fn, {}, options),
}))
const { GuestsStep } = await import('../../src/pages/compose/GuestsStep.tsx')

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
  rpc.mockResolvedValue({ ok: true, value: makeCatalog() })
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

  it('continue sans guest (CA-07) ou passe l’étape en vidant le casting (UC-05, 3a)', async () => {
    renderStep()
    await screen.findByRole('list', { name: 'Guests proposés' })
    fireEvent.click(card('Artiste Test Alpha'))
    fireEvent.click(screen.getByRole('button', { name: 'Passer cette étape' }))
    expect(draftStore.getSnapshot().guestIds).toEqual([])
    expect(screen.getByTestId('lieu').textContent).toBe('/composer/recap')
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
