import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

const rpc = vi.fn(() => Promise.resolve({ ok: true, value: null }))
vi.mock('../../src/lib/api.ts', () => ({
  rpc: (...args: unknown[]) => rpc(...(args as [])),
  readPublic: (...args: unknown[]) => rpc(...(args as [])),
  apiPost: (...args: unknown[]) => rpc(...(args as [])),
}))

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
    expect(container.querySelector('ol')?.className).toContain('columns-2')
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

describe('story « Mon casting » 1 080 × 1 920 (sprint G4, refonte des cartes)', () => {
  const six = ['Alpha', 'Bêta', 'Gamma', 'Delta', 'Epsilon', 'Zêta'].map((n) => `Artiste ${n}`)

  it('pseudo, feuille scotchée, guests numérotés dans l’ordre, souhait, appel, lien et mention', () => {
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
    expect(container.querySelector('[data-part="nickname"]')?.textContent).toBe('ULTRA_225')
    expect(screen.getByText('Défi : Un seul guest, lequel ?')).toBeTruthy()
    expect(container.querySelector('[data-part="paper"]')).not.toBeNull()
    const items = screen.getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([
      '01Artiste Alpha',
      '02Artiste Bêta',
      '03Artiste Gamma',
    ])
    expect(screen.getByText('Mon casting · 3 artistes')).toBeTruthy()
    expect(screen.getByText('Et toi, qui veux-tu voir sur scène ?')).toBeTruthy()
    expect(screen.getByText('Des souhaits de fans, pas une annonce de programmation.')).toBeTruthy()
    expect(screen.getByText('Compose la tienne : hute.example/t/K7QM2XH9PA')).toBeTruthy()
    expect(screen.getByText(/Initiative indépendante de fans/)).toBeTruthy()
    // Aucun portrait : rien qui ne soit pas typographique (UC-14).
    expect(container.querySelector('img')).toBeNull()
  })

  it('10 guests au plus (DEF-29), noms jamais coupés ; sans défi, pas de ligne', () => {
    const eleven = Array.from(
      { length: 11 },
      (_, i) => `Artiste au nom vraiment très long ${i + 1}`,
    )
    render(<CastingStoryCard nickname="Bintou_Yop" guests={eleven} link="x/t/K7QM2XH9PA" />)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(10)
    expect(screen.getByText('Mon casting · 10 artistes')).toBeTruthy()
    for (const li of items) expect(li.innerHTML).not.toMatch(/truncate|line-clamp|…/)
    expect(screen.queryByText(/^Défi :/)).toBeNull()
  })

  it('un seul guest : « 1 artiste », au singulier', () => {
    render(<CastingStoryCard nickname="Bintou_Yop" guests={six.slice(0, 1)} link="x/t/K" />)
    expect(screen.getByText('Mon casting · 1 artiste')).toBeTruthy()
  })
})

describe('carte : tous les titres et tous les guests (DEF-33)', () => {
  it.each([10, 20, 21, 30, 40])(
    '%i titres : chacun écrit, numéroté dans l’ordre, aucun résumé',
    (n) => {
      const ten = Array.from({ length: 10 }, (_, i) => `Guest ${i + 1}`)
      render(<ShareCard nickname="ULTRA_225" tracks={tracks(n)} guests={ten} link="x/t/K" />)
      const items = screen.getAllByRole('listitem')
      expect(items).toHaveLength(n)
      items.forEach((item, i) => {
        expect(item.textContent).toMatch(
          new RegExp(`^${String(i + 1).padStart(2, '0')}Titre ${i + 1}( ·|$)`),
        )
      })
      expect(screen.queryByText(/autres? titres?/)).toBeNull()
      expect(screen.getByText(`${n} titres · 10 guests`)).toBeTruthy()
      const casting = screen.getByText(ten.join(' · '))
      expect(casting.className).not.toMatch(/line-clamp|truncate/)
    },
  )

  it('titre et featuring longs : écrits en entier, à la ligne plutôt que coupés', () => {
    const long = {
      title: "Y'a pas drap",
      featuredArtists: 'Le Couteau, Albinny, Famous Freaky, Ozaki, Blitza',
    }
    render(
      <ShareCard nickname="ULTRA_225" tracks={[...tracks(29), long]} guests={[]} link="x/t/K" />,
    )
    const last = screen.getAllByRole('listitem').at(-1)
    expect(last?.textContent).toContain(
      "Y'a pas drap · feat. Le Couteau, Albinny, Famous Freaky, Ozaki, Blitza",
    )
    expect(last?.innerHTML).not.toMatch(/truncate|line-clamp/)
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
