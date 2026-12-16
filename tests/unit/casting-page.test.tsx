// /casting : guests et pseudo sans set-list. Les guests sont comptés (DEF-36), le pseudo reste
// sur la carte, sur le téléphone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { ToastProvider } from '../../src/components/ui/Toast.tsx'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { makeCatalog } from '../fixtures/catalog.ts'

const rpc = vi.fn()
const post = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...args),
  readPublic: (fn: string, options: unknown) => rpc(fn, {}, options),
  apiPost: (...args: unknown[]) => post(...args),
}))
const renderPng = vi.fn((_node: HTMLElement, width: number, height: number) =>
  Promise.resolve(new Blob([`${width}x${height}`], { type: 'image/png' })),
)
vi.mock('../../src/features/share/renderPng.ts', () => ({
  renderPng: (node: HTMLElement, width: number, height: number) => renderPng(node, width, height),
}))
vi.mock('../../src/lib/env.ts', () => ({ env: { turnstileSiteKey: 'cle' } }))
vi.mock('../../src/features/submit/turnstile.ts', () => ({
  TURNSTILE_CASTING_ACTION: 'casting',
  loadTurnstile: () => Promise.resolve({}),
  createVerifier: () => ({ token: () => Promise.resolve('jeton'), dispose: () => {} }),
}))
const { CastingPage } = await import('../../src/pages/casting/CastingPage.tsx')

const card = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

function renderPage() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <CastingPage />
      </ToastProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  post.mockImplementation((path: string) =>
    Promise.resolve({ ok: true, value: path === '/api/casting' ? { counted: true } : null }),
  )
  rpc.mockImplementation(() => Promise.resolve({ ok: true, value: makeCatalog() }))
})

afterEach(() => {
  resetResourceCache()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  localStorage.clear()
})

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Voir mon casting' }))
const create = () => fireEvent.click(screen.getByRole('button', { name: 'Valider mon casting' }))

describe('/casting', () => {
  it('sans guest : message, pas de récapitulatif ; sans pseudo : message, aucune carte', async () => {
    renderPage()
    await screen.findByRole('list', { name: /guests/i })
    next()
    expect(screen.getByRole('alert').textContent).toBe('Choisis au moins un guest.')
    expect(screen.queryByRole('heading', { name: 'TON CASTING EST PRÊT ?' })).toBeNull()

    fireEvent.click(card('Artiste Test Alpha'))
    next()
    expect(screen.getByRole('heading', { name: 'TON CASTING EST PRÊT ?' })).toBeTruthy()
    create()
    expect(screen.getByText('Choisis un pseudo pour signer ta carte.')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'TON CASTING EST ENREGISTRÉ.' })).toBeNull()
  })

  it('pseudo au mauvais format : même règle que la set-list (RG-PSE-07)', async () => {
    renderPage()
    await screen.findByRole('list', { name: /guests/i })
    fireEvent.click(card('Artiste Test Alpha'))
    next()
    fireEvent.change(screen.getByLabelText('Ton pseudo'), { target: { value: '0707070707' } })
    create()
    expect(screen.queryByRole('heading', { name: 'TON CASTING EST ENREGISTRÉ.' })).toBeNull()
  })

  it('recherche sans accents, et un nom introuvable le dit', async () => {
    renderPage()
    await screen.findByRole('list', { name: /guests/i })
    const search = screen.getByRole('searchbox', { name: 'Chercher un artiste' })
    fireEvent.change(search, { target: { value: 'zeta' } })
    expect(
      screen.getAllByRole('button', { name: /^Artiste Test/ }).map((b) => b.textContent),
    ).toEqual([expect.stringContaining('Artiste Test Zêta')])
    fireEvent.change(search, { target: { value: 'personne' } })
    expect(screen.getByText('Aucun artiste ne correspond à « personne ».')).toBeTruthy()
  })

  it('les choix restent sur le téléphone : la page rouverte les retrouve', async () => {
    const first = renderPage()
    await screen.findByRole('list', { name: /guests/i })
    fireEvent.click(card('Artiste Test Bêta'))
    fireEvent.click(card('Artiste Test Alpha'))
    first.unmount()
    resetResourceCache()
    renderPage()
    await screen.findByRole('list', { name: /guests/i })
    next()
    const recap = screen.getByRole('list', { name: 'Mon casting, dans l’ordre' })
    expect(recap.textContent).toMatch(/01.*Artiste Test Bêta.*02.*Artiste Test Alpha/)
    // Le pseudo, lui, n'est gardé nulle part.
    expect(JSON.stringify(localStorage)).not.toContain('pseudo')
  })

  it('5 guests au plus, récapitulatif dans l’ordre, casting compté sans le pseudo, puis la story', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    URL.createObjectURL = vi.fn(() => 'blob:casting')
    URL.revokeObjectURL = vi.fn()
    renderPage()
    await screen.findByRole('list', { name: /guests/i })
    for (const name of ['Gamma', 'Alpha', 'Bêta', 'Delta', 'Epsilon'])
      fireEvent.click(card(`Artiste Test ${name}`))
    // Casting complet : la sixième carte est bloquée.
    fireEvent.click(card('Artiste Test Zêta'))
    expect(screen.getByText('Casting complet', { selector: 'p' })).toBeTruthy()
    next()
    // Récapitulatif : retirer un guest, revenir, le remettre.
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Artiste Test Delta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Modifier mes choix' }))
    fireEvent.click(card('Artiste Test Delta'))
    next()
    fireEvent.change(screen.getByLabelText('Ton pseudo'), { target: { value: '  ULTRA  225 ' } })
    create()

    expect(await screen.findByRole('heading', { name: 'TON CASTING EST ENREGISTRÉ.' })).toBeTruthy()
    expect(
      await screen.findByRole('img', {
        name: /^Aperçu de ta carte : le casting de ULTRA 225, 5 guests/,
      }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger ma story' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect((click.mock.contexts.at(-1) as HTMLAnchorElement).download).toBe('mon-casting-himra.png')
    const [story, width, height] = renderPng.mock.calls.at(-1) ?? []
    expect(`${width}x${height}`).toBe('1080x1920')
    const text = story?.textContent ?? ''
    expect(text).toContain('ULTRA 225')
    expect(text.indexOf('Artiste Test Gamma')).toBeLessThan(text.indexOf('Artiste Test Delta'))
    expect(text).toContain('Artiste Test Epsilon')
    expect(text).not.toContain('Artiste Test Zêta')
    expect(text).toContain('Des souhaits de fans')
    expect(story?.querySelector('img')).toBeNull()
    // Un seul envoi compté : les guests dans l'ordre, jamais le pseudo (DEF-36).
    const sent = post.mock.calls.filter(([path]) => path === '/api/casting')
    expect(sent).toHaveLength(1)
    expect(sent[0]?.[1]).toMatchObject({
      guestIds: [3, 1, 2, 5, 4],
      turnstileToken: 'jeton',
      website: '',
    })
    expect(
      post.mock.calls.every(([path]) => path === '/api/casting' || path === '/api/share'),
    ).toBe(true)
    expect(JSON.stringify(post.mock.calls)).not.toContain('ULTRA')
    // La set-list reste proposée, facultative.
    expect(screen.getByRole('link', { name: 'Composer ma set-list' }).getAttribute('href')).toBe(
      '/composer/morceaux',
    )

    // Modifier : retour au choix, casting gardé.
    fireEvent.click(screen.getByRole('button', { name: 'Modifier mon casting' }))
    expect(screen.getByText('Casting complet', { selector: 'p' })).toBeTruthy()
  })

  it('envoi refusé (campagne close) : message, pas de carte ; un nouvel essai réussit', async () => {
    post.mockImplementationOnce(() =>
      Promise.resolve({ ok: false, error: { code: 'closed', status: 409 } }),
    )
    renderPage()
    await screen.findByRole('list', { name: /guests/i })
    fireEvent.click(card('Artiste Test Alpha'))
    next()
    fireEvent.change(screen.getByLabelText('Ton pseudo'), { target: { value: 'ULTRA_225' } })
    create()
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'TON CASTING EST ENREGISTRÉ.' })).toBeNull()
    create()
    expect(await screen.findByRole('heading', { name: 'TON CASTING EST ENREGISTRÉ.' })).toBeTruthy()
  })

  it('panne réseau : le nouvel essai garde la même clé (compté une seule fois)', async () => {
    post.mockImplementationOnce(() =>
      Promise.resolve({ ok: false, error: { code: 'network', status: null } }),
    )
    renderPage()
    await screen.findByRole('list', { name: /guests/i })
    fireEvent.click(card('Artiste Test Alpha'))
    next()
    fireEvent.change(screen.getByLabelText('Ton pseudo'), { target: { value: 'ULTRA_225' } })
    create()
    await screen.findByRole('alert')
    create()
    await screen.findByRole('heading', { name: 'TON CASTING EST ENREGISTRÉ.' })
    const keys = post.mock.calls
      .filter(([path]) => path === '/api/casting')
      .map(([, body]) => (body as { idempotencyKey: string }).idempotencyKey)
    expect(keys).toHaveLength(2)
    expect(keys[1]).toBe(keys[0])
  })
})
