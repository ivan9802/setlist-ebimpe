// Page de vote /defis/:id/voter et résultats d'un vote /defis/:id (ADR-014 à ADR-016, DEF-9).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { ToastProvider } from '../../src/components/ui/Toast.tsx'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import {
  DUEL_TITLE,
  ENTRANCE_TITLE,
  POLL_TITLE,
  challengesWithPoll,
  challengesWithVotes,
  duelOptions,
  duelStatsFull,
  entranceOptions,
  entranceStatsWaiting,
  pollOptions,
  pollStatsFull,
} from '../fixtures/challenges-public.ts'

const read = vi.fn()
const readStats = vi.fn()
const readOptions = vi.fn()
const post = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: () => Promise.resolve({ ok: false, error: { code: 'network', status: null } }),
  readPublic: (fn: string) => read(fn),
  readChallengeStats: (id: number) => readStats(id),
  readChallengeOptions: (id: number) => readOptions(id),
  apiPost: (path: string, body: unknown) =>
    path === '/api/share' ? Promise.resolve({ ok: true, value: null }) : post(path, body),
}))
const renderPng = vi.fn((_node: HTMLElement, width: number, height: number) =>
  Promise.resolve(new Blob([`${width}x${height}`], { type: 'image/png' })),
)
vi.mock('../../src/features/share/renderPng.ts', () => ({
  renderPng: (node: HTMLElement, width: number, height: number) => renderPng(node, width, height),
}))
vi.mock('../../src/lib/env.ts', () => ({ env: { turnstileSiteKey: 'cle' } }))
vi.mock('../../src/features/submit/turnstile.ts', () => ({
  TURNSTILE_VOTE_ACTION: 'vote',
  loadTurnstile: () => Promise.resolve({}),
  createVerifier: () => ({ token: () => Promise.resolve('jeton'), dispose: () => {} }),
}))
const { VotePage } = await import('../../src/pages/challenges/VotePage.tsx')
const { ChallengeResultsPage, optionItems } =
  await import('../../src/pages/challenges/ChallengeResultsPage.tsx')

const ok = (value: unknown) => Promise.resolve({ ok: true, value })

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/defis/:id" element={<ChallengeResultsPage />} />
          <Route path="/defis/:id/voter" element={<VotePage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}

beforeEach(() => {
  read.mockImplementation((fn: string) =>
    fn === 'get_challenges' ? ok(challengesWithVotes()) : ok(null),
  )
  readOptions.mockImplementation((id: number) =>
    ok(id === 4 ? duelOptions() : id === 5 ? entranceOptions() : null),
  )
  post.mockImplementation((_path: string, body: { optionIds: number[] }) =>
    ok({ optionIds: body.optionIds, optionId: body.optionIds[0] }),
  )
})

afterEach(() => {
  resetResourceCache()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'share')
  Reflect.deleteProperty(navigator, 'canShare')
})

describe('/defis/:id/voter', () => {
  it('duel : deux monogrammes, souhait de fan, vote puis confirmation et revote', async () => {
    renderAt('/defis/4/voter')
    expect(await screen.findByRole('heading', { level: 1, name: DUEL_TITLE })).toBeTruthy()
    expect(screen.getByText('Ce sont des souhaits de fans, pas une annonce.')).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /Artiste Test Bêta/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Valider mon vote' }))
    expect(await screen.findByRole('heading', { name: 'Vote enregistré' })).toBeTruthy()
    expect(screen.getByText('Ton choix : Artiste Test Bêta')).toBeTruthy()
    expect(post).toHaveBeenCalledWith(
      '/api/challenges/4/responses',
      expect.objectContaining({ optionIds: [42], turnstileToken: 'jeton', website: '' }),
    )
    const firstKey = post.mock.calls[0]?.[1].idempotencyKey
    fireEvent.click(screen.getByRole('button', { name: 'Voter encore' }))
    fireEvent.click(screen.getByRole('radio', { name: /Artiste Test Alpha/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Valider mon vote' }))
    await screen.findByText('Ton choix : Artiste Test Alpha')
    expect(post.mock.calls[1]?.[1].idempotencyKey).not.toBe(firstKey)
  })

  it('sans choix : message, rien n’est envoyé', async () => {
    renderAt('/defis/5/voter')
    await screen.findByRole('heading', { level: 1, name: ENTRANCE_TITLE })
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Valider mon vote' }))
    expect(screen.getByRole('alert').textContent).toContain('Choisis une option')
    expect(post).not.toHaveBeenCalled()
  })

  it('panne réseau : même clé au nouvel essai ; vote clos : message dédié', async () => {
    post
      .mockResolvedValueOnce({ ok: false, error: { code: 'network', status: null } })
      .mockResolvedValueOnce({ ok: false, error: { code: 'challenge_closed', status: 409 } })
    renderAt('/defis/5/voter')
    fireEvent.click(await screen.findByRole('radio', { name: /Éclaté/ }))
    const submit = screen.getByRole('button', { name: 'Valider mon vote' })
    fireEvent.click(submit)
    await screen.findByRole('alert')
    fireEvent.click(submit)
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('vient de se terminer'),
    )
    expect(post.mock.calls[1]?.[1].idempotencyKey).toBe(post.mock.calls[0]?.[1].idempotencyKey)
  })

  describe('question des Ultras à plusieurs choix (ADR-017, ADR-018)', () => {
    beforeEach(() => {
      read.mockImplementation((fn: string) =>
        fn === 'get_challenges' ? ok(challengesWithPoll()) : ok(null),
      )
      readOptions.mockImplementation((id: number) => ok(id === 6 ? pollOptions() : null))
    })

    it('cases à cocher, consigne, minimum exigé, choix envoyés dans l’ordre, confirmation', async () => {
      renderAt('/defis/6/voter')
      expect(await screen.findByRole('heading', { level: 1, name: POLL_TITLE })).toBeTruthy()
      expect(screen.getByText('Question des Ultras')).toBeTruthy()
      // Guests : toujours des souhaits de fans (RG-GST-05).
      expect(screen.getByText('Ce sont des souhaits de fans, pas une annonce.')).toBeTruthy()
      expect(screen.getAllByRole('checkbox')).toHaveLength(4)
      expect(screen.getByRole('group', { name: /Choisis de 2 à 3 réponses\. 0 \/ 3/ })).toBeTruthy()

      fireEvent.click(screen.getByRole('checkbox', { name: /Gamma/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Valider mon vote' }))
      expect(screen.getByRole('alert').textContent).toBe(
        'Choisis au moins 2 réponses avant de valider.',
      )
      expect(post).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('checkbox', { name: /Alpha/ }))
      fireEvent.click(screen.getByRole('checkbox', { name: /Delta/ }))
      expect((screen.getByRole('checkbox', { name: /Bêta/ }) as HTMLInputElement).disabled).toBe(
        true,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Valider mon vote' }))
      expect(
        await screen.findByText(
          'Tes choix : Artiste Test Gamma, Artiste Test Alpha, Artiste Test Delta',
        ),
      ).toBeTruthy()
      expect(post.mock.calls[0]?.[1]).toMatchObject({ optionIds: [63, 61, 64] })
      // ADR-020 : carte, story et carré pour une question aussi.
      expect(
        screen.getByRole('button', { name: 'Télécharger la carte de mon vote au format carré' }),
      ).toBeTruthy()

      // Revote : sélection vide, clé neuve.
      fireEvent.click(screen.getByRole('button', { name: 'Voter encore' }))
      expect(
        screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked),
      ).toHaveLength(0)
    })

    it('nombre de choix refusé par le serveur : message dédié', async () => {
      post.mockResolvedValueOnce({
        ok: false,
        error: { code: 'validation', status: 400, fields: { optionIds: 'count' } },
      })
      renderAt('/defis/6/voter')
      fireEvent.click(await screen.findByRole('checkbox', { name: /Alpha/ }))
      fireEvent.click(screen.getByRole('checkbox', { name: /Bêta/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Valider mon vote' }))
      await waitFor(() =>
        expect(screen.getByRole('alert').textContent).toContain(
          'Le nombre de choix ne correspond plus à la consigne',
        ),
      )
    })

    it('résultats : pourcentages des participations, note « plus de 100 % »', async () => {
      readStats.mockImplementation(() => ok(pollStatsFull()))
      renderAt('/defis/6')
      const list = await screen.findByRole('list', { name: 'Résultats du vote' })
      expect(within(list).getAllByRole('listitem')).toHaveLength(4)
      expect(list.textContent).toContain('83,3')
      expect(
        screen.getByText('Plusieurs réponses possibles : le total des pourcentages dépasse 100 %.'),
      ).toBeTruthy()
    })
  })

  it('défi inconnu ou de set-list : introuvable', async () => {
    renderAt('/defis/2/voter')
    expect(await screen.findByRole('heading', { level: 1, name: 'Vote introuvable' })).toBeTruthy()
    expect(screen.getByText("Ce vote n'existe pas ou n'est plus public.")).toBeTruthy()
    // Pas de surtitre « Défi du jour » pour un vote qui n'existe pas.
    expect(screen.queryByText('Défi du jour')).toBeNull()
  })
})

describe('/defis/:id pour un vote', () => {
  it('répartition en pourcentages et bouton VOTER', async () => {
    readStats.mockReturnValue(ok(duelStatsFull()))
    renderAt('/defis/4')
    const list = await screen.findByRole('list', { name: 'Résultats du vote' })
    expect(within(list).getAllByRole('listitem')[0]?.textContent).toContain('Artiste Test Alpha')
    expect(within(list).getAllByRole('listitem')[0]?.textContent).toMatch(/61,9\s%/)
    expect(screen.getByRole('link', { name: 'VOTER' }).getAttribute('href')).toBe('/defis/4/voter')
    expect(screen.getByText(/participations, pas des personnes/)).toBeTruthy()
  })

  it('sous 10 participations : total seul', async () => {
    readStats.mockReturnValue(ok(entranceStatsWaiting()))
    renderAt('/defis/5')
    expect(await screen.findByText(/8 participations pour l'instant/)).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Résultats du vote' })).toBeNull()
  })

  it('optionItems : options absentes = liste vide', () => {
    expect(optionItems({ ...duelStatsFull(), options: null })).toEqual([])
  })
})

describe('résultats rapides (ADR-019)', () => {
  it('un vote se relit toutes les 10 s ; un échec garde les derniers résultats', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      readStats.mockImplementation(() => ok(duelStatsFull()))
      renderAt('/defis/4')
      await screen.findByRole('list', { name: 'Résultats du vote' })
      const before = readStats.mock.calls.length
      readStats.mockImplementation(() =>
        Promise.resolve({ ok: false, error: { code: 'network', status: null } }),
      )
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
      })
      expect(readStats.mock.calls.length).toBe(before + 1)
      // Les chiffres restent, avec l'heure de leur dernier calcul.
      expect(screen.getByRole('list', { name: 'Résultats du vote' }).textContent).toContain('61,9')
      expect(await screen.findByText(/mis à jour à/i)).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('cartes d’un vote (ADR-015)', () => {
  it('après un vote : carte 1 080 × 1 350, story 1 080 × 1 920 et carré 1 080 × 1 080 téléchargés', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    URL.createObjectURL = vi.fn(() => 'blob:carte')
    URL.revokeObjectURL = vi.fn()
    renderAt('/defis/4/voter')
    fireEvent.click(await screen.findByRole('radio', { name: /Artiste Test Bêta/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Valider mon vote' }))
    await screen.findByRole('heading', { name: 'Partage ton vote' })

    fireEvent.click(screen.getByRole('button', { name: 'Télécharger la carte de mon vote' }))
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('mon-vote-defi-4.png')
    fireEvent.click(
      screen.getByRole('button', { name: 'Télécharger la carte de mon vote au format story' }),
    )
    await waitFor(() => expect(click).toHaveBeenCalledTimes(2))
    expect((click.mock.contexts[1] as HTMLAnchorElement).download).toBe('mon-vote-defi-4-story.png')
    fireEvent.click(
      screen.getByRole('button', { name: 'Télécharger la carte de mon vote au format carré' }),
    )
    await waitFor(() => expect(click).toHaveBeenCalledTimes(3))
    expect((click.mock.contexts[2] as HTMLAnchorElement).download).toBe('mon-vote-defi-4-carre.png')
    expect(renderPng.mock.calls.map(([, w, h]) => `${w}x${h}`)).toEqual([
      '1080x1350',
      '1080x1920',
      '1080x1080',
    ])
    // La carte porte le choix, l'adversaire et la mention de souhait ; aucun pseudo, aucune image.
    const card = renderPng.mock.calls[0]?.[0]
    expect(card?.textContent).toContain('Artiste Test Bêta')
    expect(card?.textContent).toContain('contre Artiste Test Alpha')
    expect(card?.textContent).toContain('des souhaits, pas une annonce')
    expect(card?.querySelector('img')).toBeNull()
  })

  it('mobile : « Partager l’image » envoie le PNG au partage natif, avec le lien du vote', async () => {
    const share = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    renderAt('/defis/5/voter')
    fireEvent.click(await screen.findByRole('radio', { name: /Éclaté/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Valider mon vote' }))
    // L'image est préparée en arrière-plan (1,2 s) : le bouton attend qu'elle soit prête.
    const button = await screen.findByRole(
      'button',
      { name: "Partager l'image" },
      { timeout: 4000 },
    )
    fireEvent.click(button)
    await waitFor(() => expect(share).toHaveBeenCalled())
    const data = (share.mock.calls[0] as unknown as [ShareData])[0]
    expect(data.files?.[0]?.name).toBe('mon-vote-defi-5.png')
    expect(data.files?.[0]?.type).toBe('image/png')
    expect(data.text).toContain('« Éclaté »')
    expect(data.text).toContain('/defis/5/voter')
  })

  it('résultats : carte collective au-dessus du seuil seulement', async () => {
    readStats.mockReturnValue(ok(entranceStatsWaiting()))
    const { unmount } = renderAt('/defis/5')
    await screen.findByText(/8 participations pour l'instant/)
    expect(screen.queryByRole('heading', { name: 'Partage les résultats' })).toBeNull()
    unmount()
    resetResourceCache()

    readStats.mockReturnValue(ok(duelStatsFull()))
    renderAt('/defis/4')
    await screen.findByRole('heading', { name: 'Partage les résultats' })
    expect(screen.getByRole('button', { name: 'Télécharger la carte des résultats' })).toBeTruthy()
  })
})
