import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

const rpc = vi.fn(() => Promise.resolve({ ok: true, value: null }))
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...(args as [])),
  readPublic: (...args: unknown[]) => rpc(...(args as [])),
  apiPost: (...args: unknown[]) => rpc(...(args as [])),
}))

const { guestLabels } = await import('../../src/components/playlist/SetlistSheet.tsx')
const { CastingStoryCard, ShareCard, nicknameFontSize } =
  await import('../../src/features/share/ShareCard.tsx')
const { copyText, countShare, publicUrl, shortLink, whatsappHref } =
  await import('../../src/features/share/links.ts')
const { readSubmitted } = await import('../../src/pages/confirmation/state.ts')

const tracks = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    title: `Titre ${i + 1}`,
    featuredArtists: i === 1 ? 'Artiste Test Alpha' : null,
  }))

afterEach(() => {
  rpc.mockClear()
  vi.restoreAllMocks()
})

describe('carte 1 080 × 1 350 (maquette 09, RG-PAR-01)', () => {
  it('porte la campagne, le pseudo, les titres numérotés, le casting, le lien et la mention', () => {
    render(
      <ShareCard
        nickname="ULTRA_225"
        tracks={tracks(7)}
        guests={['Artiste Test Alpha', 'Artiste Test Bêta']}
        link="hute.example/t/K7QM2XH9PA"
      />,
    )
    expect(screen.getByText("HIMRA ULTRA · 26.12 · Stade d'Ebimpé")).toBeTruthy()
    expect(screen.getByText('ULTRA_225')).toBeTruthy()
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(7)
    expect(items[0]?.textContent).toBe('01Titre 1')
    expect(items[1]?.textContent).toBe('02Titre 2 · feat. Artiste Test Alpha')
    expect(screen.getByText('Mon casting')).toBeTruthy()
    expect(screen.getByText('Artiste Test Alpha · Artiste Test Bêta')).toBeTruthy()
    expect(screen.getByText('Compose la tienne : hute.example/t/K7QM2XH9PA')).toBeTruthy()
    expect(screen.getByText(/Initiative indépendante de fans/)).toBeTruthy()
  })

  it('passe sur 2 colonnes au-delà de 10 titres, et omet le casting s’il est vide', () => {
    const { container } = render(
      <ShareCard nickname="Bintou_Yop" tracks={tracks(11)} guests={[]} link="x/t/K7QM2XH9PA" />,
    )
    expect(container.querySelector('ol')?.className).toContain('grid-cols-2')
    expect(screen.queryByText('Mon casting')).toBeNull()
  })

  it('porte le titre du défi, sur 1 et sur 2 colonnes (contrats-defis.md §3.4)', () => {
    const { unmount } = render(
      <ShareCard
        nickname="ULTRA_225"
        tracks={tracks(5)}
        guests={[]}
        link="x/t/K7QM2XH9PA"
        challengeTitle="Cinq titres, pas un de plus"
      />,
    )
    expect(screen.getByText('Défi : Cinq titres, pas un de plus')).toBeTruthy()
    unmount()
    render(
      <ShareCard
        nickname="ULTRA_225"
        tracks={tracks(15)}
        guests={[]}
        link="x/t/K7QM2XH9PA"
        challengeTitle="Le titre qui ferme le concert"
      />,
    )
    expect(screen.getByText('Défi : Le titre qui ferme le concert')).toBeTruthy()
  })

  it('sans défi : aucune ligne de défi', () => {
    render(<ShareCard nickname="ULTRA_225" tracks={tracks(3)} guests={[]} link="x/t/K7QM2XH9PA" />)
    expect(screen.queryByText(/^Défi :/)).toBeNull()
  })

  it('ajuste la taille du pseudo pour qu’il tienne sur une ligne', () => {
    expect(nicknameFontSize('ULTRA_225')).toBe(150)
    expect(nicknameFontSize('Mohamed_Abdoul_Karim_225')).toBeLessThanOrEqual(70)
    expect(nicknameFontSize('Mohamed_Abdoul_Karim_225') * 0.56 * 24).toBeLessThanOrEqual(936)
  })
})

describe('story « Mon casting » 1 080 × 1 920 (sprint G4)', () => {
  const six = ['Alpha', 'Bêta', 'Gamma', 'Delta', 'Epsilon', 'Zêta'].map((n) => `Artiste ${n}`)

  it('pseudo, guests en monogrammes, rappel du souhait, lien et mention', () => {
    const { container } = render(
      <CastingStoryCard
        nickname="ULTRA_225"
        guests={six.slice(0, 3)}
        link="hute.example/t/K7QM2XH9PA"
        challengeTitle="Un seul guest, lequel ?"
      />,
    )
    const root = container.firstElementChild as HTMLElement
    expect(root.style.width).toBe('1080px')
    expect(root.style.height).toBe('1920px')
    expect(screen.getByText('Le casting de')).toBeTruthy()
    expect(screen.getByText('ULTRA_225')).toBeTruthy()
    expect(screen.getByText('Défi : Un seul guest, lequel ?')).toBeTruthy()
    const items = screen.getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([
      'ARArtiste Alpha',
      'ARArtiste Bêta',
      'ARArtiste Gamma',
    ])
    expect(screen.getByText('Des souhaits de fans, pas une annonce de programmation.')).toBeTruthy()
    expect(screen.getByText('Compose la tienne : hute.example/t/K7QM2XH9PA')).toBeTruthy()
    expect(screen.getByText(/Initiative indépendante de fans/)).toBeTruthy()
    // Aucun visuel : rien qui ne soit pas typographique (UC-14).
    expect(container.querySelector('img')).toBeNull()
  })

  it('duo rêvé : le titre sous le nom du guest, rien pour un guest sans duo (ADR-012)', () => {
    render(
      <CastingStoryCard
        nickname="ULTRA_225"
        guests={six.slice(0, 2)}
        duos={['Tribune nord', null]}
        link="x/t/K7QM2XH9PA"
      />,
    )
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'ARArtiste Alphasur Tribune nord',
      'ARArtiste Bêta',
    ])
  })

  it('carte : avec un duo, un guest par ligne et son titre (ADR-012)', () => {
    render(
      <ShareCard
        nickname="ULTRA_225"
        tracks={tracks(3)}
        guests={['Artiste Test Alpha', 'Artiste Test Bêta']}
        duos={[null, 'Titre 2']}
        link="x/t/K7QM2XH9PA"
      />,
    )
    const casting = screen.getAllByRole('list')[1] as HTMLElement
    expect(
      within(casting)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Artiste Test Alpha', 'Artiste Test Bêta sur Titre 2'])
  })

  it('libellés de la carte et de la feuille : « nom sur titre » (ADR-012)', () => {
    expect(guestLabels(['Alpha', 'Bêta'], [null, 'Éclaté'])).toEqual(['Alpha', 'Bêta sur Éclaté'])
    expect(guestLabels(['Alpha'], undefined)).toEqual(['Alpha'])
  })

  it('5 guests au plus ; sans défi, pas de ligne de défi', () => {
    render(<CastingStoryCard nickname="Bintou_Yop" guests={six} link="x/t/K7QM2XH9PA" />)
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(screen.queryByText(/^Défi :/)).toBeNull()
  })
})

describe('liens et comptage du partage (RG-PAR-02, RG-PAR-03)', () => {
  it('construit l’adresse publique, le lien court et le texte WhatsApp', () => {
    expect(publicUrl('K7QM2XH9PA', 'https://hute.example')).toBe(
      'https://hute.example/t/K7QM2XH9PA',
    )
    expect(shortLink('K7QM2XH9PA', 'hute.example')).toBe('hute.example/t/K7QM2XH9PA')
    const href = whatsappHref('https://hute.example/t/K7QM2XH9PA')
    expect(href.startsWith('https://wa.me/?text=')).toBe(true)
    const text = decodeURIComponent(href.slice('https://wa.me/?text='.length))
    expect(text).toContain('https://hute.example/t/K7QM2XH9PA')
    expect(text).toContain('Compose la tienne')
  })

  it('compte un appui par canal, sans attendre', () => {
    countShare('whatsapp')
    expect(rpc).toHaveBeenCalledWith('/api/share', { channel: 'whatsapp' })
  })

  it('copie avec le presse-papiers, ou avec le repli des anciens navigateurs', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    expect(await copyText('lien')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('lien')

    writeText.mockRejectedValueOnce(new Error('refusé'))
    const exec = vi.fn(() => true)
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true })
    expect(await copyText('lien')).toBe(true)
    expect(exec).toHaveBeenCalledWith('copy')
  })
})

describe('état transmis à la confirmation', () => {
  it('ne retient qu’un état complet et cohérent', () => {
    const ok = { submitted: { nickname: 'ULTRA_225', trackIds: [3, 1], guestIds: [] } }
    expect(readSubmitted(ok)).toEqual(ok.submitted)
    expect(readSubmitted(null)).toBeNull()
    expect(readSubmitted({ submitted: { nickname: '', trackIds: [1], guestIds: [] } })).toBeNull()
    expect(readSubmitted({ submitted: { nickname: 'a', trackIds: [], guestIds: [] } })).toBeNull()
    expect(
      readSubmitted({ submitted: { nickname: 'a', trackIds: ['1'], guestIds: [] } }),
    ).toBeNull()
  })

  it('garde le titre du défi s’il est présent et non vide (ADR-011)', () => {
    const base = { nickname: 'ULTRA_225', trackIds: [3], guestIds: [] }
    expect(readSubmitted({ submitted: { ...base, challengeTitle: 'Défi X' } })).toEqual({
      ...base,
      challengeTitle: 'Défi X',
    })
    expect(readSubmitted({ submitted: { ...base, challengeTitle: '' } })).toEqual(base)
    expect(readSubmitted({ submitted: { ...base, challengeTitle: 42 } })).toEqual(base)
  })
})

describe('feuille en aperçu (maquette 06)', () => {
  it('montre 5 titres puis « + n autres titres », qui déplie toute la set-list', async () => {
    const { SetlistSheet } = await import('../../src/components/playlist/SetlistSheet.tsx')
    const { fireEvent } = await import('@testing-library/react')
    render(<SetlistSheet compact heading="La set-list de X" tracks={tracks(7)} previewCount={5} />)
    const list = screen.getByRole('list')
    expect(within(list).getAllByRole('listitem')).toHaveLength(5)
    const more = screen.getByRole('button', { name: '+ 2 autres titres' })
    expect(more.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(more)
    expect(within(list).getAllByRole('listitem')).toHaveLength(7)
    expect(screen.getByRole('button', { name: 'Réduire' }).getAttribute('aria-expanded')).toBe(
      'true',
    )
  })
})
