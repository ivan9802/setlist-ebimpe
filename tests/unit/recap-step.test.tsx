import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import type { SubmitRequest } from '../../shared/api-types.ts'
import { ToastProvider } from '../../src/components/ui/Toast.tsx'
import { draftStore } from '../../src/features/draft/store.ts'
import { readMySetlists } from '../../src/features/share/mySetlists.ts'
import { resetResourceCache } from '../../src/lib/useResource.ts'
import { catalogClosed, makeCatalog } from '../fixtures/catalog.ts'
import { challengesActive, challengesNone } from '../fixtures/challenges-public.ts'
import { FIXTURE_CODE } from '../fixtures/stats.ts'
import { FAKE_TURNSTILE_TOKEN } from '../fixtures/turnstile.ts'

const rpc = vi.fn()
const apiPost = vi.fn()
const token = vi.fn()
const readChallenges = vi.fn()
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...args),
  apiPost: (...args: unknown[]) => apiPost(...args),
  readPublic: (fn: string, options: unknown) =>
    fn === 'get_challenges' ? readChallenges() : rpc(fn, {}, options),
}))
vi.mock('../../src/lib/env.ts', () => ({
  env: { supabaseUrl: '', supabasePublishableKey: '', turnstileSiteKey: 'cle-de-test' },
}))
vi.mock('../../src/features/submit/turnstile.ts', () => ({
  loadTurnstile: () => Promise.resolve({}),
  createVerifier: () => ({ token: () => token(), dispose: () => {} }),
}))
const { RecapStep } = await import('../../src/pages/compose/RecapStep.tsx')

function Location() {
  const { pathname, state } = useLocation()
  return (
    <p data-testid="lieu" data-state={JSON.stringify(state)}>
      {pathname}
    </p>
  )
}

function renderStep() {
  return render(
    <MemoryRouter initialEntries={['/composer/recap']}>
      <ToastProvider>
        <Routes>
          <Route path="/composer/recap" element={<RecapStep />} />
          <Route path="/merci/:code" element={<h1>Merci</h1>} />
          <Route path="/composer/morceaux" element={<h1>Morceaux</h1>} />
        </Routes>
        <Location />
      </ToastProvider>
    </MemoryRouter>,
  )
}

const nickname = () => screen.getByLabelText('Ton pseudo') as HTMLInputElement
/** Le bouton de dépôt ; pendant l'envoi, son libellé devient « Envoi… ». */
const deposit = () =>
  nickname().form?.querySelector<HTMLButtonElement>('button[type="submit"]') as HTMLButtonElement
const sentBodies = () => apiPost.mock.calls.map((call) => call[1] as SubmitRequest)

async function ready() {
  await screen.findByRole('figure', { name: 'Ta set-list' })
}

beforeEach(() => {
  window.localStorage.clear()
  draftStore.reset()
  for (const id of [3, 1, 2]) draftStore.addTrack(id, 20)
  draftStore.toggleGuest(2, 5)
  draftStore.setNickname('  ULTRA_225 ')
  rpc.mockResolvedValue({ ok: true, value: makeCatalog() })
  apiPost.mockResolvedValue({ ok: true, value: { code: FIXTURE_CODE } })
  token.mockResolvedValue(FAKE_TURNSTILE_TOKEN)
  readChallenges.mockResolvedValue({ ok: true, value: challengesNone() })
})

afterEach(() => {
  resetResourceCache()
  rpc.mockReset()
  apiPost.mockReset()
  token.mockReset()
  readChallenges.mockReset()
})

describe('récapitulatif (maquette 05)', () => {
  it('montre la feuille dans l’ordre, le casting, les liens Modifier et le consentement', async () => {
    renderStep()
    expect(screen.getByRole('heading', { level: 1, name: 'Signe ta set-list' })).toBeTruthy()
    await ready()
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items.map((x) => x?.split('·')[0]?.trim())).toEqual([
      '01Gaffer au sol',
      '02Éclaté',
      '03Nuit de stade',
    ])
    expect(screen.getByText('Artiste Test Bêta')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Modifier les titres' }).getAttribute('href')).toBe(
      '/composer/morceaux',
    )
    expect(screen.getByRole('link', { name: 'Modifier les guests' }).getAttribute('href')).toBe(
      '/composer/guests',
    )
    expect(
      screen.getByRole('link', { name: 'conditions de participation' }).getAttribute('href'),
    ).toBe('/conditions')
    expect(
      screen.getByRole('link', { name: 'notice de confidentialité' }).getAttribute('href'),
    ).toBe('/confidentialite')
    expect(nickname().getAttribute('maxlength')).toBe('24')
    expect(nickname().getAttribute('autocomplete')).toBe('nickname')
  })

  it('ne juge le pseudo qu’en quittant le champ, puis à chaque frappe (architecture §4.7)', async () => {
    renderStep()
    await ready()
    fireEvent.change(nickname(), { target: { value: '0707 07 07 07' } })
    expect(nickname().getAttribute('aria-invalid')).toBeNull()
    fireEvent.blur(nickname())
    expect(nickname().getAttribute('aria-invalid')).toBe('true')
    expect(
      screen.getByText('Ne mets pas de numéro de téléphone dans ton pseudo : il sera public.'),
    ).toBeTruthy()
    fireEvent.change(nickname(), { target: { value: 'Bintou_Yop' } })
    expect(nickname().getAttribute('aria-invalid')).toBeNull()
  })

  it('refuse d’envoyer un pseudo vide et renvoie le focus au champ', async () => {
    draftStore.setNickname('')
    renderStep()
    await ready()
    fireEvent.click(deposit())
    expect(screen.getByText('Choisis un pseudo pour signer ta set-list.')).toBeTruthy()
    expect(document.activeElement).toBe(nickname())
    expect(apiPost).not.toHaveBeenCalled()
  })
})

describe('dépôt (UC-06, architecture §8.1)', () => {
  it('envoie la set-list, efface le brouillon et ouvre la confirmation', async () => {
    renderStep()
    await ready()
    const key = draftStore.getSnapshot().idempotencyKey
    fireEvent.click(deposit())
    await waitFor(() =>
      expect(screen.getByTestId('lieu').textContent).toBe(`/merci/${FIXTURE_CODE}`),
    )
    // Retrouvable depuis l'accueil (code seulement).
    expect(readMySetlists()[0]?.code).toBe(FIXTURE_CODE)
    expect(apiPost).toHaveBeenCalledTimes(1)
    expect(apiPost.mock.calls[0]?.[0]).toBe('/api/submit')
    expect(sentBodies()[0]).toMatchObject({
      nickname: 'ULTRA_225',
      trackIds: [3, 1, 2],
      guestIds: [2],
      noticeVersion: '1.0',
      idempotencyKey: key,
      turnstileToken: FAKE_TURNSTILE_TOKEN,
      website: '',
    })
    // RG-BRO-02 : brouillon vidé, nouvelle clé.
    expect(draftStore.getSnapshot().trackIds).toEqual([])
    expect(draftStore.getSnapshot().idempotencyKey).not.toBe(key)
    expect(JSON.parse(screen.getByTestId('lieu').dataset.state ?? 'null')).toEqual({
      submitted: { nickname: 'ULTRA_225', trackIds: [3, 1, 2], guestIds: [2] },
    })
  })

  it('duo rêvé : titre choisi pour un guest, sur la feuille, dans l’envoi et l’état (ADR-012)', async () => {
    renderStep()
    await ready()
    const select = screen.getByLabelText('Artiste Test Bêta sur…') as HTMLSelectElement
    // Les titres proposés sont ceux de la set-list, dans son ordre, après « Pas de titre précis ».
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'Pas de titre précis',
      'Gaffer au sol',
      'Éclaté',
      'Nuit de stade',
    ])
    fireEvent.change(select, { target: { value: '2' } })
    expect(screen.getByText('Artiste Test Bêta sur Nuit de stade')).toBeTruthy()
    fireEvent.click(deposit())
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1))
    expect(sentBodies()[0]?.duos).toEqual([{ guestId: 2, trackId: 2 }])
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId('lieu').dataset.state ?? 'null')).toEqual({
        submitted: {
          nickname: 'ULTRA_225',
          trackIds: [3, 1, 2],
          guestIds: [2],
          duos: [{ guestId: 2, trackId: 2 }],
        },
      }),
    )
  })

  it('sans guest, pas de choix de duo ; sans choix, la requête n’a pas de duos', async () => {
    draftStore.clearGuests()
    renderStep()
    await ready()
    expect(screen.queryByText('Tes duos rêvés')).toBeNull()
    fireEvent.click(deposit())
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1))
    expect('duos' in (sentBodies()[0] ?? {})).toBe(false)
  })

  it('ignore le double appui pendant l’envoi (6f)', async () => {
    let answer: (value: unknown) => void = () => {}
    apiPost.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    renderStep()
    await ready()
    fireEvent.click(deposit())
    await waitFor(() => expect(deposit().getAttribute('aria-busy')).toBe('true'))
    expect(deposit().textContent).toContain('Envoi…')
    fireEvent.click(deposit())
    fireEvent.submit(nickname().form as HTMLFormElement)
    await act(async () => answer({ ok: true, value: { code: FIXTURE_CODE } }))
    expect(apiPost).toHaveBeenCalledTimes(1)
  })

  it('pseudo refusé par le serveur : erreur sous le champ, focus, choix gardés (6a)', async () => {
    apiPost.mockResolvedValue({ ok: false, error: { code: 'nickname_blocked', status: 400 } })
    renderStep()
    await ready()
    fireEvent.click(deposit())
    expect(
      await screen.findByText("Ce pseudo n'est pas accepté. Choisis-en un autre."),
    ).toBeTruthy()
    expect(document.activeElement).toBe(nickname())
    expect(draftStore.getSnapshot().trackIds).toEqual([3, 1, 2])
    // L'erreur disparaît dès que le pseudo change.
    fireEvent.change(nickname(), { target: { value: 'ULTRA_226' } })
    expect(screen.queryByText("Ce pseudo n'est pas accepté. Choisis-en un autre.")).toBeNull()
  })

  it('réseau coupé : bannière, puis « Réessayer » renvoie la même clé (6e, RG-VAL-03)', async () => {
    apiPost.mockResolvedValueOnce({ ok: false, error: { code: 'network', status: null } })
    renderStep()
    await ready()
    fireEvent.click(deposit())
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain("Ta set-list n'est pas partie. Elle est gardée ici.")
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() =>
      expect(screen.getByTestId('lieu').textContent).toBe(`/merci/${FIXTURE_CODE}`),
    )
    const [first, second] = sentBodies()
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey)
  })

  it('élément devenu inactif : on le retire d’un appui et on renvoie, avec une nouvelle clé (6b)', async () => {
    apiPost.mockResolvedValueOnce({
      ok: false,
      error: { code: 'inactive_items', status: 409, items: { trackIds: [2] } },
    })
    renderStep()
    await ready()
    fireEvent.click(deposit())
    expect(
      await screen.findByText(
        "Nuit de stade n'est plus disponible. Retire-le puis valide à nouveau.",
      ),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer et réessayer' }))
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(2))
    const [first, second] = sentBodies()
    expect(second?.trackIds).toEqual([3, 1])
    expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey)
  })

  it('vérification anti-robot impossible : bannière, et rien n’est posté (6d)', async () => {
    token.mockRejectedValue(new Error('turnstile_error'))
    renderStep()
    await ready()
    fireEvent.click(deposit())
    expect(
      await screen.findByText("On n'a pas pu vérifier ta participation. Réessaie dans un instant."),
    ).toBeTruthy()
    expect(apiPost).not.toHaveBeenCalled()
  })

  it('campagne close : lien vers les résultats, dépôt impossible (6c, CA-11)', async () => {
    rpc.mockResolvedValue({ ok: true, value: catalogClosed() })
    renderStep()
    await ready()
    expect(screen.getByText('Les set-lists sont closes. Découvre les résultats.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Voir les résultats' }).getAttribute('href')).toBe(
      '/resultats',
    )
    expect(deposit().getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(deposit())
    expect(apiPost).not.toHaveBeenCalled()
  })

  it('set-list vide : on renvoie vers les titres, le dépôt est impossible (CA-04)', async () => {
    draftStore.reset()
    renderStep()
    expect(
      await screen.findByText(
        'Ta set-list est vide. Ajoute au moins un titre avant de la déposer.',
      ),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Choisir mes titres' }).getAttribute('href')).toBe(
      '/composer/morceaux',
    )
    expect(deposit().getAttribute('aria-disabled')).toBe('true')
  })
})

describe('défi du jour (ADR-011)', () => {
  it('sans défi en cours : pas de rappel, la set-list part sans défi', async () => {
    renderStep()
    await ready()
    expect(screen.queryByText('Ta set-list répond au défi :')).toBeNull()
    fireEvent.click(deposit())
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1))
    expect(sentBodies()[0]?.challengeId).toBeNull()
  })

  it('défi en cours : rappel affiché, la set-list part avec son identifiant', async () => {
    readChallenges.mockResolvedValue({ ok: true, value: challengesActive() })
    renderStep()
    await ready()
    expect(await screen.findByText('Cinq titres, pas un de plus')).toBeTruthy()
    fireEvent.click(deposit())
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1))
    expect(sentBodies()[0]?.challengeId).toBe(2)
    await waitFor(() =>
      expect(screen.getByTestId('lieu').textContent).toBe(`/merci/${FIXTURE_CODE}`),
    )
    const state = JSON.parse(screen.getByTestId('lieu').dataset.state ?? '{}') as {
      submitted: { challengeTitle?: string }
    }
    expect(state.submitted.challengeTitle).toBe('Cinq titres, pas un de plus')
  })

  it('défi clôturé entre-temps : bannière, puis renvoi sans ce défi, même clé', async () => {
    readChallenges.mockResolvedValue({ ok: true, value: challengesActive() })
    apiPost.mockResolvedValueOnce({ ok: false, error: { code: 'challenge_closed', status: 409 } })
    renderStep()
    await ready()
    await screen.findByText('Cinq titres, pas un de plus')
    // La base dit le défi clos ; la relecture n'en montre plus aucun.
    readChallenges.mockResolvedValue({ ok: true, value: challengesNone() })
    fireEvent.click(deposit())
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Ce défi est terminé. Ta set-list est gardée')
    await waitFor(() => expect(readChallenges).toHaveBeenCalledTimes(2))
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer sans défi' }))
    await waitFor(() =>
      expect(screen.getByTestId('lieu').textContent).toBe(`/merci/${FIXTURE_CODE}`),
    )
    const [first, second] = sentBodies()
    expect(first?.challengeId).toBe(2)
    expect(second?.challengeId).toBeNull()
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey)
  })
})
