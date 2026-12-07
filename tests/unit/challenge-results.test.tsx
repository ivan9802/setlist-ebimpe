// Résultats par défi, /defis/:id, et liste des défis, /defis (contrats-defis.md §3.3, DEF-3).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { catalogClosed, makeCatalog } from '../fixtures/catalog.ts'
import {
  ACTIVE_CHALLENGE_TITLE,
  challengesActive,
  challengesNone,
  challengeStatsFull,
  challengeStatsWaiting,
} from '../fixtures/challenges-public.ts'

const read = vi.fn()
const readStats = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: () => Promise.resolve({ ok: false, error: { code: 'network', status: null } }),
  readPublic: (fn: string) => read(fn),
  readChallengeStats: (id: number) => readStats(id),
}))
const { ChallengeResultsPage, ChallengesIndexPage, challengeIdOf } =
  await import('../../src/pages/challenges/ChallengeResultsPage.tsx')

const ok = (value: unknown) => Promise.resolve({ ok: true, value })

function serve({ catalog = makeCatalog(), challenges = challengesActive() } = {}) {
  read.mockImplementation((fn: string) =>
    fn === 'get_catalog' ? ok(catalog) : fn === 'get_challenges' ? ok(challenges) : ok(null),
  )
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/defis" element={<ChallengesIndexPage />} />
        <Route path="/defis/:id" element={<ChallengeResultsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => serve())

afterEach(() => {
  resetResourceCache()
  read.mockReset()
  readStats.mockReset()
})

describe('/defis/:id', () => {
  it('chiffres, top 5 et suite du classement, dans l’ordre de la base', async () => {
    readStats.mockReturnValue(ok(challengeStatsFull()))
    renderAt('/defis/2')
    expect(
      await screen.findByRole('heading', { level: 1, name: ACTIVE_CHALLENGE_TITLE }),
    ).toBeTruthy()
    const top = await screen.findByRole('list', { name: 'Top 5 du défi' })
    expect(within(top).getAllByRole('listitem')).toHaveLength(5)
    expect(within(top).getAllByRole('listitem')[0]?.textContent).toContain('Gaffer au sol')
    const rest = screen.getByRole('list', { name: 'Classement du défi, places 6 à 20' })
    expect(rest.getAttribute('start')).toBe('6')
    expect(
      within(rest)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['6Dernier rappel40', '7Lumière froide30'])
    expect(screen.getByText(/^Mis à jour à /)).toBeTruthy()
    expect(readStats).toHaveBeenCalledWith(2)
  })

  it('défi en cours, campagne ouverte : « RELEVER LE DÉFI »', async () => {
    readStats.mockReturnValue(ok(challengeStatsFull()))
    renderAt('/defis/2')
    expect(await screen.findByRole('link', { name: 'RELEVER LE DÉFI' })).toBeTruthy()
  })

  it('campagne close : pas de bouton de participation', async () => {
    serve({ catalog: catalogClosed() })
    readStats.mockReturnValue(ok(challengeStatsFull()))
    renderAt('/defis/2')
    await screen.findByRole('list', { name: 'Top 5 du défi' })
    expect(screen.queryByRole('link', { name: 'RELEVER LE DÉFI' })).toBeNull()
  })

  it('sous 10 set-lists : totaux seuls, sans classement (DEF-3)', async () => {
    readStats.mockReturnValue(ok(challengeStatsWaiting()))
    renderAt('/defis/2')
    expect(
      await screen.findByText(
        "4 set-lists déposées pour ce défi. Le classement s'affiche dès la 10e.",
      ),
    ).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Top 5 du défi' })).toBeNull()
  })

  it('défi inconnu, brouillon ou annulé (null) : message, lien vers les défis', async () => {
    readStats.mockReturnValue(ok(null))
    renderAt('/defis/77')
    expect(await screen.findByText("Ce défi n'existe pas ou n'est plus public.")).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Tous les défis' }).getAttribute('href')).toBe('/defis')
  })

  it('identifiant mal formé : aucun appel', () => {
    renderAt('/defis/abc')
    expect(screen.getByText("Ce défi n'existe pas ou n'est plus public.")).toBeTruthy()
    expect(readStats).not.toHaveBeenCalled()
  })

  it('lit un identifiant de 1 à 32 767', () => {
    expect(challengeIdOf('12')).toBe(12)
    expect(challengeIdOf('32767')).toBe(32767)
    expect(challengeIdOf('32768')).toBeNull()
    expect(challengeIdOf('0')).toBeNull()
    expect(challengeIdOf('012')).toBeNull()
    expect(challengeIdOf(undefined)).toBeNull()
  })
})

describe('/defis', () => {
  it('défi en cours, prochain et terminés ; seuls les défis ouverts ou finis mènent aux résultats', async () => {
    renderAt('/defis')
    const current = await screen.findByRole('link', {
      name: `Résultats du défi ${ACTIVE_CHALLENGE_TITLE}`,
    })
    expect(current.getAttribute('href')).toBe('/defis/2')
    expect(
      screen.getByRole('link', { name: 'Résultats du défi Le titre qui ouvre le concert' }),
    ).toBeTruthy()
    expect(screen.getByText('Le titre qui ferme le concert')).toBeTruthy()
    expect(
      screen.queryByRole('link', { name: 'Résultats du défi Le titre qui ferme le concert' }),
    ).toBeNull()
  })

  it('aucun défi publié', async () => {
    serve({ challenges: challengesNone() })
    renderAt('/defis')
    expect(await screen.findByText('Aucun défi publié pour le moment.')).toBeTruthy()
  })
})
