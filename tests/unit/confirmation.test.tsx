import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router'
import { ToastProvider } from '../../src/components/ui/Toast.tsx'
import { draftStore } from '../../src/features/draft/store.ts'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { makeCatalog } from '../fixtures/catalog.ts'
import { FIXTURE_CODE, publicPlaylist } from '../fixtures/stats.ts'

const rpc = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...args),
  readPublic: (fn: string, options: unknown) => rpc(fn, {}, options),
  apiPost: (path: string, body: unknown) => rpc(path, body),
}))
const renderPng = vi.fn(() => Promise.resolve(new Blob(['png'], { type: 'image/png' })))
vi.mock('../../src/features/share/renderPng.ts', () => ({ renderPng: () => renderPng() }))
const { ConfirmationPage } = await import('../../src/pages/confirmation/ConfirmationPage.tsx')

function Location() {
  return <p data-testid="lieu">{useLocation().pathname}</p>
}

function renderAt(entry: InitialEntry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ToastProvider>
        <Routes>
          <Route path="/merci/:code" element={<ConfirmationPage />} />
          <Route path="/composer/morceaux" element={<h1>Morceaux</h1>} />
        </Routes>
        <Location />
      </ToastProvider>
    </MemoryRouter>,
  )
}

const fromSubmission = {
  pathname: `/merci/${FIXTURE_CODE}`,
  state: {
    submitted: { nickname: 'ULTRA_225', trackIds: [2, 1, 3, 4, 5, 6, 7], guestIds: [1, 2] },
  },
}

const sharedCalls = () =>
  rpc.mock.calls
    .filter((c) => c[0] === '/api/share')
    .map((c) => (c[1] as { channel: string }).channel)

beforeEach(() => {
  rpc.mockImplementation((fn: string) =>
    Promise.resolve({
      ok: true,
      value:
        fn === 'get_catalog'
          ? makeCatalog()
          : fn === 'get_public_playlist'
            ? publicPlaylist()
            : null,
    }),
  )
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(() => Promise.resolve()) },
    configurable: true,
  })
})

afterEach(() => {
  resetResourceCache()
  rpc.mockReset()
  renderPng.mockClear()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'share')
  Reflect.deleteProperty(navigator, 'canShare')
})

describe('confirmation après un dépôt (maquette 06)', () => {
  it('affiche la feuille déposée, le code et les actions de partage', async () => {
    renderAt(fromSubmission)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ta set-list est sur scène.' }),
    ).toBeTruthy()
    expect(screen.getByText('La set-list de ULTRA_225')).toBeTruthy()
    // La carte hors écran répète les titres ; on vérifie la feuille visible.
    expect(within(screen.getByRole('figure')).getByText('Nuit de stade')).toBeTruthy()
    expect(screen.getByRole('button', { name: '+ 2 autres titres' })).toBeTruthy()
    expect(screen.getByText(FIXTURE_CODE, { selector: 'p' })).toBeTruthy()
    const whatsapp = screen.getByRole('link', { name: 'Partager sur WhatsApp' })
    expect(whatsapp.getAttribute('href')).toContain(encodeURIComponent(`/t/${FIXTURE_CODE}`))
    expect(whatsapp.getAttribute('target')).toBe('_blank')
    // Sans partage natif dans le navigateur, le bouton n'est pas proposé ; le lien reste.
    expect(screen.queryByRole('button', { name: 'Partager' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Copier le lien de ma set-list' })).toBeTruthy()
    // La set-list ne vient pas du réseau : elle est déjà en main.
    expect(rpc.mock.calls.some((c) => c[0] === 'get_public_playlist')).toBe(false)
  })

  it('compte chaque partage par canal et copie le lien (UC-07, RG-PAR-03)', async () => {
    renderAt(fromSubmission)
    await screen.findByText('La set-list de ULTRA_225')
    fireEvent.click(screen.getByRole('link', { name: 'Partager sur WhatsApp' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copier le lien de ma set-list' }))
    expect(await screen.findByText('Lien copié.')).toBeTruthy()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/t/${FIXTURE_CODE}`,
    )
    expect(sharedCalls()).toEqual(['whatsapp', 'copy'])
  })

  it('télécharge l’image de la carte', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    URL.createObjectURL = vi.fn(() => 'blob:carte')
    URL.revokeObjectURL = vi.fn()
    renderAt(fromSubmission)
    await screen.findByText('La set-list de ULTRA_225')
    fireEvent.click(screen.getByRole('button', { name: "Télécharger l'image de ma set-list" }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    const link = click.mock.contexts[0] as HTMLAnchorElement
    expect(link.download).toBe(`ma-set-list-${FIXTURE_CODE}.png`)
    expect(renderPng).toHaveBeenCalledTimes(1)
    expect(sharedCalls()).toEqual(['download'])
  })

  it('partage l’image avec le partage natif quand le navigateur le permet', async () => {
    const share = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderAt(fromSubmission)
    await screen.findByText('La set-list de ULTRA_225')
    // L'image est préparée en arrière-plan, après l'animation d'arrivée.
    await vi.advanceTimersByTimeAsync(1300)
    vi.useRealTimers()
    await waitFor(() => expect(renderPng).toHaveBeenCalledTimes(1))
    // Téléphone qui sait partager une image : « Partager l'image » remplace « Partager ».
    expect(screen.queryByRole('button', { name: 'Partager' })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: "Partager l'image" }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    const data = (share.mock.calls[0] as unknown as [ShareData])[0]
    expect(data.files?.[0]?.name).toBe(`ma-set-list-${FIXTURE_CODE}.png`)
    expect(data.text).toContain(`/t/${FIXTURE_CODE}`)
    expect(sharedCalls()).toEqual(['native'])
  })

  it('propose « Partager » (lien) quand le navigateur ne sait pas partager un fichier', async () => {
    const share = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    renderAt(fromSubmission)
    await screen.findByText('La set-list de ULTRA_225')
    expect(screen.queryByRole('button', { name: "Partager l'image" })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Partager' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect((share.mock.calls[0] as unknown as [ShareData])[0].url).toContain(`/t/${FIXTURE_CODE}`)
  })

  it('télécharge l’image au format story (9:16)', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    URL.createObjectURL = vi.fn(() => 'blob:story')
    URL.revokeObjectURL = vi.fn()
    renderAt(fromSubmission)
    await screen.findByText('La set-list de ULTRA_225')
    fireEvent.click(screen.getByRole('button', { name: "Télécharger l'image au format story" }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(
      `ma-set-list-${FIXTURE_CODE}-story.png`,
    )
    expect(sharedCalls()).toEqual(['download'])
  })

  it('story « Mon casting » : proposée avec des guests, téléchargée sous son nom (sprint G4)', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    URL.createObjectURL = vi.fn(() => 'blob:casting')
    URL.revokeObjectURL = vi.fn()
    renderAt(fromSubmission)
    await screen.findByText('La set-list de ULTRA_225')
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger la story de mon casting' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(
      `mon-casting-${FIXTURE_CODE}-story.png`,
    )
    expect(sharedCalls()).toEqual(['download'])
  })

  it('sans guest, pas de story « Mon casting »', async () => {
    renderAt({
      ...fromSubmission,
      state: {
        ...fromSubmission.state,
        submitted: { ...fromSubmission.state.submitted, guestIds: [] },
      },
    })
    await screen.findByText('La set-list de ULTRA_225')
    expect(screen.queryByRole('button', { name: 'Télécharger la story de mon casting' })).toBeNull()
  })

  it('duo rêvé : la feuille écrit « guest sur titre » juste après le dépôt (ADR-012)', async () => {
    renderAt({
      ...fromSubmission,
      state: {
        submitted: { ...fromSubmission.state.submitted, duos: [{ guestId: 2, trackId: 2 }] },
      },
    })
    await screen.findByText('La set-list de ULTRA_225')
    expect(
      screen.getAllByText('Artiste Test Alpha · Artiste Test Bêta sur Nuit de stade').length,
    ).toBeGreaterThan(0)
  })

  it('« Recommencer une set-list » ouvre un brouillon vide avec une nouvelle clé', async () => {
    draftStore.addTrack(1, 20)
    const key = draftStore.getSnapshot().idempotencyKey
    renderAt(fromSubmission)
    await screen.findByText('La set-list de ULTRA_225')
    fireEvent.click(screen.getByRole('button', { name: 'Recommencer une set-list' }))
    expect(screen.getByTestId('lieu').textContent).toBe('/composer/morceaux')
    expect(draftStore.getSnapshot().trackIds).toEqual([])
    expect(draftStore.getSnapshot().idempotencyKey).not.toBe(key)
  })
})

describe('confirmation ouverte par l’adresse seule (DA §7.5)', () => {
  it('charge la set-list par son code', async () => {
    renderAt(`/merci/${FIXTURE_CODE}`)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(
      within(await screen.findByRole('figure')).getByText('La set-list de Fan_Test'),
    ).toBeTruthy()
    expect(rpc).toHaveBeenCalledWith(
      'get_public_playlist',
      { p_code: FIXTURE_CODE },
      expect.anything(),
    )
  })

  it('dit qu’une set-list inconnue ou exclue n’est plus disponible (RG-PUB-02)', async () => {
    rpc.mockResolvedValue({ ok: true, value: null })
    renderAt(`/merci/${FIXTURE_CODE}`)
    expect(
      await screen.findByRole('heading', { name: "Cette set-list n'est plus disponible." }),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Composer ma set-list' }).getAttribute('href')).toBe(
      '/composer/morceaux',
    )
  })

  it('refuse un code mal formé sans rien demander au serveur', () => {
    renderAt('/merci/pas-un-code')
    expect(
      screen.getByRole('heading', { name: "Cette set-list n'est plus disponible." }),
    ).toBeTruthy()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('propose de réessayer si la lecture échoue', async () => {
    rpc.mockResolvedValueOnce({ ok: false, error: { code: 'network', status: null } })
    renderAt(`/merci/${FIXTURE_CODE}`)
    expect(await screen.findByText('Impossible de charger ta set-list.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(
      within(await screen.findByRole('figure')).getByText('La set-list de Fan_Test'),
    ).toBeTruthy()
  })
})
