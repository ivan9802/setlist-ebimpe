import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { makeCatalog } from '../fixtures/catalog.ts'

const rpc = vi.fn(() => Promise.resolve({ ok: true, value: makeCatalog() }))
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...(args as [])),
  readPublic: (...args: unknown[]) => rpc(...(args as [])),
}))
const { LegalPage } = await import('../../src/pages/legal/LegalPage.tsx')
const { NotFoundPage } = await import('../../src/pages/NotFoundPage.tsx')
const { OfflineBanner } = await import('../../src/components/layout/OfflineBanner.tsx')

afterEach(() => {
  resetResourceCache()
  rpc.mockClear()
})

const renderPage = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('pages légales (maquettes 14, 15 et 16, CA-NF-11)', () => {
  it('mentions légales : éditeur, publication, hébergeurs, marques, contact', () => {
    renderPage(<LegalPage page="notice" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Mentions légales' })).toBeTruthy()
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titles).toEqual([
      'Éditeur',
      'Directeur de la publication',
      'Hébergement',
      'Marques et contenus',
      'Contact',
    ])
    // Ce que seul le porteur peut fournir reste visible, en ambre, jusqu'à ce qu'il soit rempli.
    const todo = screen.getByText('[À fournir : nom et prénom.]')
    expect(todo.className).toContain('text-warning')
  })

  it('confidentialité : seul le pseudo, pas de cookie de suivi, retrait sous 7 jours (RG-JUR)', () => {
    renderPage(<LegalPage page="privacy" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Confidentialité' })).toBeTruthy()
    expect(screen.getByText(/Pas d'e-mail, pas de téléphone, pas de localisation/)).toBeTruthy()
    expect(screen.getByText(/Aucun cookie publicitaire ni de suivi/)).toBeTruthy()
    expect(screen.getByText(/supprimées 12 mois après le concert/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'mentions légales' }).getAttribute('href')).toBe(
      '/mentions-legales',
    )
  })

  it('conditions : initiative de fans, pseudo public, classements, retrait', async () => {
    renderPage(<LegalPage page="terms" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Conditions' })).toBeTruthy()
    expect(screen.getByText(/pas des invités annoncés/)).toBeTruthy()
    // La version affichée est celle de la campagne (RG-JUR-02).
    expect(await screen.findByText(/Version 1\.0 · mise à jour le/)).toBeTruthy()
  })
})

describe('404 (maquette 12)', () => {
  it('ramène vers l’accueil ou les résultats', () => {
    renderPage(<NotFoundPage />)
    expect(
      screen.getByRole('heading', { level: 1, name: "Cette page n'est pas sur la set-list." }),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: "Retour à l'accueil" }).getAttribute('href')).toBe('/')
    expect(screen.getByRole('link', { name: 'Voir les résultats' }).getAttribute('href')).toBe(
      '/resultats',
    )
  })
})

describe('bandeau hors connexion (maquette 11)', () => {
  it('apparaît quand le réseau tombe et disparaît quand il revient', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    render(<OfflineBanner />)
    const status = screen.getByRole('status')
    expect(status.textContent).toBe('')
    online.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(within(status).getByText('Hors connexion. Ta set-list reste gardée ici.')).toBeTruthy()
    online.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(status.textContent).toBe('')
    online.mockRestore()
  })
})
