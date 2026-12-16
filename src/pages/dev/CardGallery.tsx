// Galerie des cartes à leur taille réelle (DEF-33), servie par le build de démonstration seulement
// (`--mode mock`) : la route n'existe pas en production. Elle sert aux tests de mise en page dans
// Chromium et à produire les PNG d'exemple, avec le même rendu que le partage (renderPng).
// /__cartes liste les variantes ; /__cartes?carte=<id> en affiche une, avec son bouton PNG.
import { useRef, type ReactNode, type RefObject } from 'react'
import { useSearchParams } from 'react-router'
import {
  CARD_HEIGHT,
  cardHeightFor,
  CARD_WIDTH,
  CastingStoryCard,
  ShareCard,
  STORY_HEIGHT,
  StoryCard,
  type CardTrack,
} from '../../features/share/ShareCard.tsx'
import {
  SQUARE_SIZE,
  VoteCard,
  type VoteCardFormat,
  type VoteCardProps,
} from '../../features/votes/VoteCard.tsx'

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

const PERIOD = { startsAt: '2026-12-15T08:00:00Z', endsAt: '2026-12-17T22:00:00Z' }
const VOTE_LINK = 'hute.example/defis/4/voter'
const voteSize = (format: VoteCardFormat) =>
  format === 'story' ? STORY_HEIGHT : format === 'square' ? SQUARE_SIZE : CARD_HEIGHT

const vote = (
  id: string,
  format: VoteCardFormat,
  props: Omit<Extract<VoteCardProps, { variant: 'personal' }>, 'format' | 'link' | 'variant'>,
): Variant => ({
  id: `${id}${format === 'card' ? '' : `-${format}`}`,
  width: CARD_WIDTH,
  height: voteSize(format),
  render: (ref) => (
    <VoteCard ref={ref} format={format} variant="personal" link={VOTE_LINK} {...props} />
  ),
})

/** Portraits du dépôt, chacun avec le nom de son artiste. */
const DUEL = [
  { label: 'Albinny', guest: true, image: '/images/guests/albinny.webp' },
  { label: 'Philipayne', guest: true, image: '/images/guests/philipayne.webp' },
]
const duel = {
  kind: 'guest_duel' as const,
  title: 'Duel de guests : Albinny ou Philipayne ?',
  question: 'Quel artiste préfères-tu voir aux côtés de HIMRA ?',
  guests: true,
  period: PERIOD,
}
const entranceOptions = [
  'Ça mousse',
  'Tchoukou Tchoukou Drill',
  'GANJAMAN',
  "Y'a pas drap",
  'Banger (UzyJack beat EDM Remix)',
  'Legend',
].map((label) => ({ label }))
const manyGuests = Array.from({ length: 20 }, (_, i) => ({
  label: `Guest proposé numéro ${i + 1}`,
  guest: true,
}))

/** Le plus long nom de guest du catalogue (44 signes) figure dans le casting de 10. */
const CASTING_TEN = ['M24', "Kwaku DMC, Reggie, O'Kenneth & Beeztrap KOTM", ...TEN_GUESTS.slice(2)]
const casting = (n: number, nickname: string): Variant => ({
  id: `casting-${n}`,
  width: CARD_WIDTH,
  height: STORY_HEIGHT,
  render: (ref) => (
    <CastingStoryCard
      ref={ref}
      nickname={nickname}
      guests={CASTING_TEN.slice(0, n)}
      link="hute.example/casting"
    />
  ),
})

const results = (
  id: string,
  format: VoteCardFormat,
  props: Omit<
    Extract<VoteCardProps, { variant: 'results' }>,
    'format' | 'link' | 'variant' | 'computedAt'
  >,
): Variant => ({
  id: `${id}${format === 'card' ? '' : `-${format}`}`,
  width: CARD_WIDTH,
  height: voteSize(format),
  render: (ref) => (
    <VoteCard
      ref={ref}
      format={format}
      variant="results"
      link={VOTE_LINK}
      computedAt="2026-12-17T21:30:00Z"
      {...props}
    />
  ),
})

export const VARIANTS: Variant[] = [
  casting(3, 'ZAZA'),
  casting(5, 'ULTRA_225'),
  casting(10, LONG_NICKNAME),
  setlist(10, 2),
  setlist(20, 5),
  setlist(21, 10),
  setlist(30, 10),
  setlist(30, 10, true),
  setlist(40, 10),
  vote('vote-duel', 'card', {
    ...duel,
    options: DUEL,
    choices: ['Philipayne'],
    nickname: 'ULTRA_225',
  }),
  vote('vote-duel', 'story', {
    ...duel,
    options: DUEL,
    choices: ['Philipayne'],
    nickname: 'ULTRA_225',
  }),
  vote('vote-duel', 'square', {
    ...duel,
    options: DUEL,
    choices: ['Philipayne'],
    nickname: 'ULTRA_225',
  }),
  vote('vote-duel-sans-portrait', 'card', {
    ...duel,
    options: DUEL.map(({ label }) => ({ label, guest: true })),
    choices: ['Albinny'],
  }),
  results('resultats-duel', 'card', {
    ...duel,
    results: [
      { optionId: 1, label: 'Albinny', responses: 525, percent: 42 },
      { optionId: 2, label: 'Philipayne', responses: 725, percent: 58 },
    ],
    participations: 1250,
  }),
  results('resultats-question', 'story', {
    kind: 'poll',
    title: 'La grande question des Ultras pour la soirée du 26 décembre au stade',
    question:
      'Quels guests veux-tu voir monter sur scène avec HIMRA ? Plusieurs réponses possibles.',
    guests: true,
    multiple: true,
    results: [
      "Kwaku DMC, Reggie, O'Kenneth & Beeztrap KOTM",
      'Albinny',
      'Philipayne',
      'Enfant Noir',
      'Ismaël Isaac',
      'Guest sans portrait',
      'Septième guest',
      'Huitième guest',
    ].map((label, i) => ({ optionId: i + 1, label, responses: 80 - i * 9, percent: 64 - i * 7.5 })),
    participations: 125,
  }),
  vote('vote-entree', 'card', {
    kind: 'entrance_song',
    title: "La chanson d'entrée de HIMRA",
    question: 'Sur quel titre HIMRA doit-il entrer dans le stade ?',
    period: PERIOD,
    options: entranceOptions,
    choices: ['Tchoukou Tchoukou Drill'],
  }),
  vote('vote-question-guests', 'card', {
    kind: 'poll',
    title: 'Ton trio de guests',
    question: 'Choisis jusqu’à trois guests pour le final, dans l’ordre de ton envie.',
    guests: true,
    multiple: true,
    period: PERIOD,
    options: [
      ...DUEL,
      ...['Enfant Noir', 'Ismaël Isaac', 'Guest sans portrait'].map((label) => ({
        label,
        guest: true,
      })),
    ],
    choices: ['Ismaël Isaac', 'Albinny', 'Guest sans portrait'],
    nickname: 'ÉlodieLaReineDesUltras24',
  }),
  vote('vote-question-longue', 'card', {
    kind: 'poll',
    title: 'La grande question des Ultras pour la soirée du 26 décembre au stade',
    question:
      'Parmi les vingt guests proposés par la communauté, lesquels veux-tu absolument voir monter sur scène pendant le concert ? Choisis-en autant que tu veux, dans ton ordre.',
    guests: true,
    multiple: true,
    period: PERIOD,
    options: manyGuests,
    choices: manyGuests.slice(0, 10).map((o) => o.label),
    nickname: 'ÉlodieLaReineDesUltras24',
  }),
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
