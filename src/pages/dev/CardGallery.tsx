// Galerie des cartes à leur taille réelle (DEF-33), servie par le build de démonstration seulement
// (`--mode mock`) : la route n'existe pas en production. Elle sert aux tests de mise en page dans
// Chromium et à produire les PNG d'exemple, avec le même rendu que le partage (renderPng).
// /__cartes liste les variantes ; /__cartes?carte=<id> en affiche une, avec son bouton PNG.
import { useRef, type ReactNode, type RefObject } from 'react'
import { useSearchParams } from 'react-router'
import {
  cardHeightFor,
  CARD_WIDTH,
  ShareCard,
  STORY_HEIGHT,
  StoryCard,
  type CardTrack,
} from '../../features/share/ShareCard.tsx'

type Variant = {
  id: string
  width: number
  height: number
  render: (ref: RefObject<HTMLDivElement | null>) => ReactNode
}

/** Titres fictifs ; un sur trois long, avec un long featuring (le plus long du catalogue : 70 signes). */
const sampleTracks = (n: number): CardTrack[] =>
  Array.from({ length: n }, (_, i) =>
    i % 3 === 2
      ? {
          title: `Titre très long numéro ${i + 1}`,
          featuredArtists: 'Artiste Un, Artiste Deux, Artiste Trois, Quatre & Cinq',
        }
      : { title: `Titre ${i + 1}`, featuredArtists: i % 3 === 1 ? 'Artiste Invité' : null },
  )
const TEN_GUESTS = [
  'Guest Alpha',
  'Guest Bêta au nom très long',
  'Gamma',
  'Delta Delta',
  'Epsilon',
  'Zêta le Grand Artiste Invité',
  'Êta',
  'Thêta Thêta',
  'Iota',
  'Kappa du Plateau',
]
const LONG_NICKNAME = 'ÉlodieLaReineDesUltras24'

const setlist = (n: number, guests: number, story = false): Variant => ({
  id: `setlist-${n}${guests ? `-g${guests}` : ''}${story ? '-story' : ''}`,
  width: CARD_WIDTH,
  height: story ? STORY_HEIGHT : cardHeightFor(n),
  render: (ref) => {
    const props = {
      ref,
      nickname: n >= 30 ? LONG_NICKNAME : 'ULTRA_225',
      tracks: sampleTracks(n),
      guests: TEN_GUESTS.slice(0, guests),
      link: 'hute.example/t/K7QM2XH9PA',
      challengeTitle: n === 21 ? 'Le défi du jour : ta set-list idéale pour la soirée' : null,
    }
    return story ? <StoryCard {...props} /> : <ShareCard {...props} />
  },
})

export const VARIANTS: Variant[] = [
  setlist(10, 2),
  setlist(20, 5),
  setlist(21, 10),
  setlist(30, 10),
  setlist(30, 10, true),
  setlist(40, 10),
]

function One({ variant }: { variant: Variant }) {
  const ref = useRef<HTMLDivElement>(null)
  const download = async () => {
    const { renderPng } = await import('../../features/share/renderPng.ts')
    if (!ref.current) return
    const blob = await renderPng(ref.current, variant.width, variant.height)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${variant.id}.png`
    a.click()
  }
  return (
    <div className="p-4">
      <button type="button" className="mb-4 underline" onClick={() => void download()}>
        PNG {variant.id}
      </button>
      <div data-card={variant.id} style={{ width: variant.width, height: variant.height }}>
        {variant.render(ref)}
      </div>
    </div>
  )
}

export function CardGallery() {
  const [params] = useSearchParams()
  const variant = VARIANTS.find((v) => v.id === params.get('carte'))
  if (variant) return <One variant={variant} />
  return (
    <ul className="p-4">
      {VARIANTS.map((v) => (
        <li key={v.id}>
          <a className="underline" href={`?carte=${v.id}`}>
            {v.id}
          </a>
        </li>
      ))}
    </ul>
  )
}
