// Page de vote /defis/:id/voter et résultats d'un vote /defis/:id (ADR-014 à ADR-016, DEF-9).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import {
  DUEL_TITLE,
  ENTRANCE_TITLE,
  challengesWithVotes,
  duelOptions,
  duelStatsFull,
  entranceOptions,
  entranceStatsWaiting,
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
  apiPost: (path: string, body: unknown) => post(path, body),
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
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/defis/:id" element={<ChallengeResultsPage />} />
        <Route path="/defis/:id/voter" element={<VotePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  read.mockImplementation((fn: string) =>
    fn === 'get_challenges' ? ok(challengesWithVotes()) : ok(null),
  )
  readOptions.mockImplementation((id: number) =>
    ok(id === 4 ? duelOptions() : id === 5 ? entranceOptions() : null),
  )
  post.mockImplementation((_path: string, body: { optionId: number }) =>
    ok({ optionId: body.optionId }),
  )
})

afterEach(() => {
  resetResourceCache()
  vi.clearAllMocks()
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
      expect.objectContaining({ optionId: 42, turnstileToken: 'jeton', website: '' }),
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

  it('défi inconnu ou de set-list : introuvable', async () => {
    renderAt('/defis/2/voter')
    expect(await screen.findByText("Ce vote n'existe pas ou n'est plus public.")).toBeTruthy()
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
