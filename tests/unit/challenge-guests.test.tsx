// Sprint G3 : un défi sur les guests oriente le compositeur. Bouton de l'accueil, bandeau de
// l'étape Titres ; un défi sur les titres (ou une réponse sans « focus ») ne change rien.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { Challenges } from '../../shared/api-types.ts'
import {
  challengeEntryPath,
  isGuestsChallenge,
} from '../../src/features/challenges/useChallenges.ts'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { challengesActive, challengesGuestsActive } from '../fixtures/challenges-public.ts'

const read = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: () => Promise.resolve({ ok: false, error: { code: 'network', status: null } }),
  readPublic: (fn: string) => read(fn),
}))
const { ChallengeStrip } = await import('../../src/components/layout/ChallengeStrip.tsx')
const { ChallengeSection } = await import('../../src/pages/home/ChallengeSection.tsx')

function serve(challenges: Challenges) {
  read.mockImplementation(() => Promise.resolve({ ok: true, value: challenges }))
}

beforeEach(() => serve(challengesGuestsActive()))
afterEach(() => {
  resetResourceCache()
  read.mockReset()
})

describe('challengeEntryPath', () => {
  it('guests → étape Guests ; titres, absent ou inconnu → étape Titres', () => {
    expect(challengeEntryPath({ focus: 'guests' })).toBe('/composer/guests')
    expect(challengeEntryPath({ focus: 'tracks' })).toBe('/composer/morceaux')
    expect(challengeEntryPath({})).toBe('/composer/morceaux')
    expect(challengeEntryPath(null)).toBe('/composer/morceaux')
    expect(isGuestsChallenge({ focus: 'autre' as never })).toBe(false)
  })
})

describe('accueil : « RELEVER LE DÉFI »', () => {
  it('défi sur les guests : le bouton ouvre l’étape Guests', async () => {
    render(
      <MemoryRouter>
        <ChallengeSection closed={false} />
      </MemoryRouter>,
    )
    const cta = await screen.findByRole('link', { name: 'RELEVER LE DÉFI' })
    expect(cta.getAttribute('href')).toBe('/composer/guests')
  })

  it('défi sur les titres : le bouton ouvre l’étape Titres, comme avant', async () => {
    serve(challengesActive())
    render(
      <MemoryRouter>
        <ChallengeSection closed={false} />
      </MemoryRouter>,
    )
    const cta = await screen.findByRole('link', { name: 'RELEVER LE DÉFI' })
    expect(cta.getAttribute('href')).toBe('/composer/morceaux')
  })
})

describe('bandeau du compositeur', () => {
  const strip = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <ChallengeStrip />
      </MemoryRouter>,
    )

  it('étape Titres d’un défi sur les guests : lien vers l’étape Guests', async () => {
    strip('/composer/morceaux')
    const link = await screen.findByRole('link', { name: 'Aller aux guests' })
    expect(link.getAttribute('href')).toBe('/composer/guests')
    expect(screen.getByText(/Ce défi se joue sur tes guests/)).toBeTruthy()
  })

  it('déjà sur l’étape Guests : pas de lien vers elle-même', async () => {
    strip('/composer/guests')
    await screen.findByText('Un seul guest, lequel ?')
    expect(screen.queryByRole('link', { name: 'Aller aux guests' })).toBeNull()
  })

  it('défi sur les titres : aucun lien', async () => {
    serve(challengesActive())
    strip('/composer/morceaux')
    await screen.findByText('Cinq titres, pas un de plus')
    expect(screen.queryByRole('link', { name: 'Aller aux guests' })).toBeNull()
  })
})
