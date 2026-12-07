import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { Stats } from '../../shared/api-types.ts'
import { ToastProvider } from '../../src/components/ui/Toast.tsx'
import { readMySetlists, rememberSetlist } from '../../src/features/share/mySetlists.ts'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { catalogClosed, makeCatalog } from '../fixtures/catalog.ts'
import {
  FIXTURE_CODE,
  publicPlaylist,
  publicPlaylistWithDuo,
  statsAboveThreshold,
  statsBelowThreshold,
  statsFull,
} from '../fixtures/stats.ts'

const rpc = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...args),
  readPublic: (fn: string, options: unknown) => rpc(fn, {}, options),
  apiPost: (path: string, body: unknown) => rpc(path, body),
}))
const { PublicPlaylistPage } = await import('../../src/pages/public/PublicPlaylistPage.tsx')
const { ResultsPage } = await import('../../src/pages/results/ResultsPage.tsx')

function Location() {
  const { pathname, search } = useLocation()
  return <p data-testid="lieu">{pathname + search}</p>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="/t/:code" element={<PublicPlaylistPage />} />
          <Route path="/resultats" element={<ResultsPage />} />
        </Routes>
        <Location />
      </ToastProvider>
    </MemoryRouter>,
  )
}

type Answers = { stats?: Stats | Error; catalog?: unknown; playlist?: unknown }

function answer({
  stats = statsFull(),
  catalog = makeCatalog(),
  playlist = publicPlaylist(),
}: Answers) {
  rpc.mockImplementation((fn: string) => {
    if (fn === 'get_stats') {
      return Promise.resolve(
        stats instanceof Error
          ? { ok: false, error: { code: 'network', status: null } }
          : { ok: true, value: stats },
      )
    }
    const value = fn === 'get_catalog' ? catalog : fn === 'get_public_playlist' ? playlist : null
    return Promise.resolve({ ok: true, value })
  })
}

const shared = () =>
  rpc.mock.calls
    .filter((c) => c[0] === '/api/share')
    .map((c) => (c[1] as { channel: string }).channel)

beforeEach(() => answer({}))

afterEach(() => {
  resetResourceCache()
  rpc.mockReset()
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'share')
  localStorage.clear()
})

describe('set-list partagée /t/:code (maquette 07, UC-10)', () => {
  it('montre le pseudo, la date, les titres et les guests comme des souhaits (RG-PUB-01)', async () => {
    renderAt(`/t/${FIXTURE_CODE}`)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'La set-list de Fan_Test' }),
    ).toBeTruthy()
    expect(screen.getByText('Déposée le 10/12/2026')).toBeTruthy()
    const sheet = screen.getByRole('figure', { name: 'La set-list de Fan_Test' })
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(12)
    expect(within(sheet).getByText('Artiste Test Alpha · Artiste Test Bêta')).toBeTruthy()
    expect(
      screen.getByText('Guests souhaités par Fan_Test : des souhaits de fan, pas une annonce.'),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Composer ma set-list' }).getAttribute('href')).toBe(
      '/composer/morceaux',
    )
  })

  it('« Partager » copie le lien quand le partage natif n’existe pas', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderAt(`/t/${FIXTURE_CODE}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Partager' }))
    expect(await screen.findByText('Lien copié.')).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/t/${FIXTURE_CODE}`)
    expect(shared()).toEqual(['copy'])
  })

  it('« Partager » passe par le partage natif quand il existe', async () => {
    const share = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    renderAt(`/t/${FIXTURE_CODE}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Partager' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(shared()).toEqual(['native'])
  })

  it('ouverte par son auteur, rend l’image, la story et WhatsApp', async () => {
    rememberSetlist(FIXTURE_CODE)
    renderAt(`/t/${FIXTURE_CODE}`)
    expect(
      await screen.findByRole('heading', {
        name: "C'est ta set-list : partage-la ou télécharge son image.",
      }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: "Télécharger l'image de ma set-list" })).toBeTruthy()
    expect(screen.getByRole('button', { name: "Télécharger l'image au format story" })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Partager sur WhatsApp' })).toBeTruthy()
  })

  it('pour un visiteur, pas d’actions d’auteur', async () => {
    renderAt(`/t/${FIXTURE_CODE}`)
    await screen.findByRole('button', { name: 'Partager' })
    expect(screen.queryByRole('button', { name: "Télécharger l'image de ma set-list" })).toBeNull()
  })

  it('oublie une set-list de l’auteur devenue indisponible', async () => {
    rememberSetlist(FIXTURE_CODE)
    answer({ playlist: null })
    renderAt(`/t/${FIXTURE_CODE}`)
    await screen.findByRole('heading', { name: "Cette set-list n'est plus disponible." })
    expect(readMySetlists()).toEqual([])
  })

  it('set-list exclue ou inconnue : plus disponible (07b, RG-PUB-02)', async () => {
    answer({ playlist: null })
    renderAt(`/t/${FIXTURE_CODE}`)
    expect(
      await screen.findByRole('heading', { name: "Cette set-list n'est plus disponible." }),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Voir les résultats' }).getAttribute('href')).toBe(
      '/resultats',
    )
  })

  it('code mal formé : plus disponible, sans appel au serveur', () => {
    renderAt('/t/pas-un-code')
    expect(
      screen.getByRole('heading', { name: "Cette set-list n'est plus disponible." }),
    ).toBeTruthy()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('campagne close : « Voir les résultats » remplace « Composer »', async () => {
    answer({ catalog: catalogClosed() })
    renderAt(`/t/${FIXTURE_CODE}`)
    await screen.findByRole('heading', { level: 1, name: 'La set-list de Fan_Test' })
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Composer ma set-list' })).toBeNull(),
    )
    expect(screen.getByRole('link', { name: 'Voir les résultats' })).toBeTruthy()
  })
})

describe('résultats /resultats (maquettes 08, 08b, 11 ; UC-09)', () => {
  it('affiche les totaux, le top 10, les titres d’ouverture et le classement par projet', async () => {
    renderAt('/resultats')
    expect(screen.getByRole('heading', { level: 1, name: 'La tribune' })).toBeTruthy()
    const tracks = await screen.findByRole('list', { name: 'Titres les plus demandés' })
    expect(screen.getAllByText('4 812').length).toBeGreaterThan(0)
    expect(screen.getByText('43 190')).toBeTruthy()
    const items = within(tracks).getAllByRole('listitem')
    expect(items).toHaveLength(10)
    expect(items[0]?.textContent).toContain('Éclaté')
    expect(within(items[0] as HTMLElement).getByText('3 900 set-lists, 81 %')).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: "Titres d'ouverture · top 5 en position 1" }),
    ).toBeTruthy()
    expect(screen.getByText('Éclaté, 820 fois en ouverture')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Par projet' })).toBeTruthy()
    expect(screen.getByText('25 400 sélections')).toBeTruthy()
    // RG-RES-06 et RG-RES-07.
    expect(screen.getByText('Mis à jour à 21:42')).toBeTruthy()
    expect(
      screen.getByText(
        "Ces classements reflètent les set-lists déposées ici, pas l'avis de tous les fans.",
      ),
    ).toBeTruthy()
  })

  it('duos les plus demandés sous l’onglet Guests ; absents d’une réponse sans duos (ADR-012)', async () => {
    renderAt('/resultats?onglet=guests')
    const list = await screen.findByRole('list', { name: 'Les duos les plus demandés' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(within(list).getByText('Artiste Test Alpha sur Nuit de stade')).toBeTruthy()
    expect(within(list).getByText('demandé 640 fois')).toBeTruthy()
  })

  it('réponse d’avant le sprint G5 : pas de bloc des duos', async () => {
    answer({ stats: statsAboveThreshold() })
    renderAt('/resultats?onglet=guests')
    await screen.findByRole('list', { name: 'Guests les plus demandés' })
    expect(screen.queryByRole('heading', { name: 'Les duos les plus demandés' })).toBeNull()
  })

  it('page publique : « guest sur titre » pour un duo (ADR-012)', async () => {
    answer({ playlist: publicPlaylistWithDuo() })
    renderAt(`/t/${FIXTURE_CODE}`)
    const sheet = await screen.findByRole('figure', { name: 'La set-list de Fan_Test' })
    expect(
      within(sheet).getByText('Artiste Test Alpha sur Nuit de stade · Artiste Test Bêta'),
    ).toBeTruthy()
  })

  it('masque le classement par projet sous 50 set-lists (RG-RES-04)', async () => {
    answer({ stats: statsAboveThreshold() })
    renderAt('/resultats')
    await screen.findByRole('list', { name: 'Titres les plus demandés' })
    expect(screen.queryByRole('heading', { name: 'Par projet' })).toBeNull()
  })

  it('sous 10 set-lists, seuls les totaux et une invitation (maquette 11)', async () => {
    answer({ stats: statsBelowThreshold() })
    renderAt('/resultats')
    expect(
      await screen.findByRole('heading', { name: 'Les premiers résultats arrivent bientôt.' }),
    ).toBeTruthy()
    expect(
      screen.getByText("7 set-lists déposées. Le classement s'affiche dès la 10e."),
    ).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('les onglets suivent le modèle ARIA, au clic et au clavier, et l’adresse les retient', async () => {
    renderAt('/resultats')
    await screen.findByRole('list', { name: 'Titres les plus demandés' })
    const titres = screen.getByRole('tab', { name: 'Titres' })
    const guests = screen.getByRole('tab', { name: 'Guests' })
    expect(titres.getAttribute('aria-selected')).toBe('true')
    expect(guests.getAttribute('tabindex')).toBe('-1')
    fireEvent.click(guests)
    expect(screen.getByTestId('lieu').textContent).toBe('/resultats?onglet=guests')
    const panel = screen.getByRole('tabpanel', { name: 'Guests' })
    expect(within(panel).getByRole('list', { name: 'Guests les plus demandés' })).toBeTruthy()
    expect(within(panel).getByText(/Ce sont des souhaits de fans/)).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Guests' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Titres' }).getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Titres' }))
  })

  it('garde les derniers chiffres si l’actualisation échoue (UC-09, 2a)', async () => {
    renderAt('/resultats')
    await screen.findByText('Mis à jour à 21:42')
    answer({ stats: new Error('réseau') })
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }))
    expect(await screen.findByText('Hors connexion · mis à jour à 21:42')).toBeTruthy()
    expect(screen.getByText('Les derniers chiffres restent affichés.')).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Titres les plus demandés' })).toBeTruthy()
  })

  it('se relit toutes les 60 s tant que l’onglet est visible (UC-09, 2)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderAt('/resultats')
    await screen.findByText('Mis à jour à 21:42')
    const reads = () => rpc.mock.calls.filter((c) => c[0] === 'get_stats').length
    const before = reads()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(reads()).toBe(before + 1)
  })

  it('campagne close : la barre propose de partager les résultats', async () => {
    answer({ catalog: catalogClosed() })
    renderAt('/resultats')
    await screen.findByRole('list', { name: 'Titres les plus demandés' })
    expect(await screen.findByRole('button', { name: 'Partager' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Composer' })).toBeNull()
  })
})
