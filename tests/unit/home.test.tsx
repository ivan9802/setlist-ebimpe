import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { Catalog, Stats } from '../../shared/api-types.ts'
import { rememberSetlist } from '../../src/features/share/mySetlists.ts'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { catalogClosed, catalogWithoutGuests, makeCatalog } from '../fixtures/catalog.ts'
import {
  challengesActive,
  challengesCompleted,
  challengesNone,
  challengesUpcoming,
} from '../fixtures/challenges-public.ts'
import { FIXTURE_CODE, statsBelowThreshold, statsFull } from '../fixtures/stats.ts'

const rpc = vi.fn()
const readChallenges = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...args),
  readPublic: (fn: string, options: unknown) =>
    fn === 'get_challenges' ? readChallenges() : rpc(fn, {}, options),
}))
const { HomePage } = await import('../../src/pages/home/HomePage.tsx')

type Answers = { catalog?: Catalog | null; stats?: Stats | null }

function serve({ catalog = makeCatalog(), stats = statsFull() }: Answers = {}) {
  rpc.mockImplementation((fn: string) => {
    const value = fn === 'get_catalog' ? catalog : fn === 'get_stats' ? stats : null
    return Promise.resolve(
      value === null
        ? { ok: false, error: { code: 'network', status: null } }
        : { ok: true, value },
    )
  })
}

function renderHome() {
  return render(
    <MemoryRouter>
      <HomePage />
      <footer>pied</footer>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  readChallenges.mockResolvedValue({ ok: true, value: challengesNone() })
})

afterEach(() => {
  resetResourceCache()
  rpc.mockReset()
  readChallenges.mockReset()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('accueil, campagne ouverte (maquette 01)', () => {
  beforeEach(() => serve())

  it('montre le slogan, le compteur réel et le bouton principal (CA-01)', async () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('EBIMPÉ VA TREMBLER.')
    expect(screen.getByText("CE SOIR-LÀ, C'EST AUSSI TON SHOW.")).toBeTruthy()
    // Deux participations indépendantes, côte à côte en tête de page.
    const paths = await screen.findByRole('navigation', { name: 'Deux façons de participer' })
    const [setlist, guests] = within(paths).getAllByRole('link')
    expect(setlist?.textContent).toMatch(/^Ta set-listJe compose ma set-listJusqu'à 20 titres/)
    expect(setlist?.getAttribute('href')).toBe('/composer/morceaux')
    expect(guests?.textContent).toMatch(/Je choisis mes guestsQui veux-tu voir monter sur scène/)
    expect(guests?.getAttribute('href')).toBe('/casting')
    expect(
      await screen.findByText('4 812 set-lists déposées par les ULTRA', {
        normalizer: (s) => s.replace(/\s/g, ' '),
      }),
    ).toBeTruthy()
    expect(screen.getByText("26.12 · Stade d'Ebimpé")).toBeTruthy()
  })

  it('n’affiche jamais de faux chiffre avant la réponse du serveur', () => {
    rpc.mockImplementation(() => new Promise(() => {}))
    renderHome()
    expect(screen.getAllByText('…').length).toBeGreaterThan(0)
  })

  it('tire la feuille d’exemple du catalogue réel, étiquetée « Exemple »', async () => {
    renderHome()
    const sheet = (await screen.findByText('EXEMPLE')).closest('figure')
    if (!sheet) throw new Error('feuille absente')
    const rows = within(sheet).getAllByRole('listitem')
    expect(rows).toHaveLength(6)
    expect(rows[0]?.textContent).toContain('Éclaté')
    expect(within(sheet).getByText('Artiste Test Alpha · Artiste Test Bêta')).toBeTruthy()
  })

  it('affiche la tribune : top 3 des titres avec leur part, top 3 des guests', async () => {
    renderHome()
    const tribune = (await screen.findByRole('heading', { name: 'CE QUE LES ULTRA RÉCLAMENT' }))
      .parentElement
    if (!tribune) throw new Error('tribune absente')
    const lists = within(tribune).getAllByRole('list')
    expect(within(lists[0] as HTMLElement).getAllByRole('listitem')).toHaveLength(3)
    expect(within(tribune).getByText(/3\s900 set-lists · 81\s%/)).toBeTruthy()
    expect(within(lists[1] as HTMLElement).getAllByRole('listitem')).toHaveLength(3)
  })

  it('présente les guests comme des souhaits, avec la liste complète en texte', async () => {
    renderHome()
    expect(await screen.findByText(/^Guests proposés : Artiste Test Alpha, /)).toBeTruthy()
    expect(screen.getByText('Des souhaits de fans, pas une annonce de programmation.')).toBeTruthy()
    // Les guests sans set-list, mis en avant : bouton principal de la section et seconde porte du
    // haut de page, en plus du lien vers le compositeur.
    expect(screen.getByRole('link', { name: 'Choisir mes guests' }).getAttribute('href')).toBe(
      '/casting',
    )
    expect(screen.getByRole('link', { name: 'Je choisis mes guests' }).getAttribute('href')).toBe(
      '/casting',
    )
    expect(
      screen
        .getByRole('link', { name: 'Ou les ajouter à une set-list complète' })
        .getAttribute('href'),
    ).toBe('/composer/guests')
    expect(screen.getByText(/^Pas besoin de composer une set-list/)).toBeTruthy()
  })
})

describe('accueil, cas particuliers', () => {
  it('sous 10 participations, la tribune attend sans classement (RG-RES-04)', async () => {
    serve({ stats: statsBelowThreshold() })
    renderHome()
    expect(
      await screen.findByText('Les premières set-lists arrivent. Sois dans les premiers.'),
    ).toBeTruthy()
    expect(screen.queryByText(/set-lists · /)).toBeNull()
  })

  it('campagne close : les résultats passent devant (maquette 01c, RG-CAM-02)', async () => {
    serve({ catalog: catalogClosed() })
    renderHome()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'LES SET-LISTS SONT CLOSES.' }),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Voir les résultats' }).getAttribute('href')).toBe(
      '/resultats',
    )
    expect(screen.queryByRole('link', { name: 'Composer ma set-list' })).toBeNull()
    expect(screen.queryByText('EXEMPLE')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Choisir mes guests' })).toBeNull()
  })

  it('sans guest actif, la séquence du casting disparaît', async () => {
    serve({ catalog: catalogWithoutGuests() })
    renderHome()
    await screen.findByText('EXEMPLE')
    expect(screen.queryByRole('heading', { name: 'TON CASTING RÊVÉ' })).toBeNull()
  })

  it('si les résultats ne chargent pas, le compteur reste « … » et la tribune se tait', async () => {
    serve({ stats: null })
    renderHome()
    await screen.findByText('EXEMPLE')
    expect(screen.getAllByText('…').length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: 'CE QUE LES ULTRA RÉCLAMENT' })).toBeNull()
  })
})

describe('barre d’action collante (maquette 01b)', () => {
  it('apparaît quand l’ouverture sort de l’écran, disparaît sur le pied de page', async () => {
    serve()
    let notify: (entries: Partial<IntersectionObserverEntry>[]) => void = () => {}
    const observed: Element[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (e: Partial<IntersectionObserverEntry>[]) => void) {
          notify = cb
        }
        observe(el: Element) {
          observed.push(el)
        }
        disconnect() {}
      },
    )
    renderHome()
    const bar = screen.getByRole('link', { name: 'Composer' }).closest('[data-visible]')
    expect(bar?.getAttribute('data-visible')).toBe('false')
    expect(bar?.hasAttribute('inert')).toBe(true)

    // D'autres sections observent aussi l'écran (le stade) : on retrouve l'ouverture et le pied.
    const opening = observed.find((el) => el.getAttribute('aria-labelledby') === 'titre-campagne')
    const footer = observed.find((el) => el.tagName === 'FOOTER')
    act(() => notify([{ target: opening as Element, isIntersecting: false }]))
    expect(bar?.getAttribute('data-visible')).toBe('true')
    expect(bar?.hasAttribute('inert')).toBe(false)

    act(() => notify([{ target: footer as Element, isIntersecting: true }]))
    await waitFor(() => expect(bar?.getAttribute('data-visible')).toBe('false'))
  })
})

describe('accueil, set-list déjà déposée depuis cet appareil', () => {
  it('propose de la revoir et de la partager, même campagne close', async () => {
    rememberSetlist(FIXTURE_CODE)
    serve({ catalog: catalogClosed() })
    renderHome()
    const link = await screen.findByRole('link', { name: 'Revoir et partager' })
    expect(link.getAttribute('href')).toBe(`/merci/${FIXTURE_CODE}`)
    expect(screen.getByRole('heading', { name: /^Déposée le / })).toBeTruthy()
  })

  it('reste discret pour qui n’a rien déposé', async () => {
    serve()
    renderHome()
    await screen.findByText('EXEMPLE')
    expect(screen.queryByRole('link', { name: 'Revoir et partager' })).toBeNull()
  })
})

describe('DÉFI DU JOUR (ADR-010, maquette 19)', () => {
  const block = () => screen.findByRole('region', { name: 'Cinq titres, pas un de plus' })

  it('aucun défi publié : pas de bloc', async () => {
    serve()
    renderHome()
    await screen.findByText('4 812 set-lists déposées par les ULTRA', {
      normalizer: (s) => s.replace(/\s/g, ' '),
    })
    expect(screen.queryByText('Défi du jour')).toBeNull()
  })

  it('défi en cours : titre, consigne, période, compteur et « RELEVER LE DÉFI »', async () => {
    serve()
    readChallenges.mockResolvedValue({ ok: true, value: challengesActive() })
    renderHome()
    const section = await block()
    expect(within(section).getByText('En cours')).toBeTruthy()
    expect(within(section).getByText('Ta set-list idéale en cinq titres seulement.')).toBeTruthy()
    expect(within(section).getByText(/^Jusqu'au \d{2}\/\d{2}\/\d{4} à/)).toBeTruthy()
    expect(within(section).getByText('137 set-lists déposées pour ce défi')).toBeTruthy()
    expect(
      within(section).getByRole('link', { name: 'RELEVER LE DÉFI' }).getAttribute('href'),
    ).toBe('/composer/morceaux')
  })

  it('défi à venir : date d’ouverture, pas de bouton', async () => {
    serve()
    readChallenges.mockResolvedValue({ ok: true, value: challengesUpcoming() })
    renderHome()
    const section = await screen.findByRole('region', { name: 'Le titre qui ferme le concert' })
    expect(within(section).getByText('À venir')).toBeTruthy()
    expect(within(section).getByText(/^Ouvre le /)).toBeTruthy()
    expect(within(section).queryByRole('link', { name: 'RELEVER LE DÉFI' })).toBeNull()
  })

  it('défi terminé : lien vers les résultats', async () => {
    serve()
    readChallenges.mockResolvedValue({ ok: true, value: challengesCompleted() })
    renderHome()
    const section = await screen.findByRole('region', { name: 'Le titre qui ouvre le concert' })
    expect(within(section).getByText('Terminé')).toBeTruthy()
    expect(within(section).getByRole('link', { name: 'Voir les résultats' })).toBeTruthy()
  })

  it('défi sans aucune set-list : pas de compteur « 0 set-list »', async () => {
    serve()
    const completed = challengesCompleted()
    readChallenges.mockResolvedValue({
      ok: true,
      value: { ...completed, history: completed.history.map((c) => ({ ...c, participations: 0 })) },
    })
    renderHome()
    const section = await screen.findByRole('region', { name: 'Le titre qui ouvre le concert' })
    expect(within(section).getByRole('link', { name: 'Voir les résultats' })).toBeTruthy()
    expect(within(section).queryByText(/set-lists? pour ce défi/)).toBeNull()
    expect(within(section).queryByText(/déposées? pour ce défi/)).toBeNull()
  })

  it('campagne close : le défi reste lisible, sans bouton de participation', async () => {
    serve({ catalog: catalogClosed() })
    readChallenges.mockResolvedValue({ ok: true, value: challengesActive() })
    renderHome()
    const section = await block()
    await waitFor(() =>
      expect(within(section).queryByRole('link', { name: 'RELEVER LE DÉFI' })).toBeNull(),
    )
  })
})
