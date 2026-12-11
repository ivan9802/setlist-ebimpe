// Partage d'un vote (ADR-015, ADR-020) : barre de partage habituelle (WhatsApp, image native sur
// mobile, carte, story, carré, lien) et les trois images réelles hors écran. Personnelle après un vote ;
// collective sur les résultats, au-dessus du seuil seulement (la page ne la monte pas avant).
// La carte personnelle porte le pseudo saisi par le fan (DEF-27) et s'affiche en aperçu : le PNG
// même qui sera partagé.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { VoteChallengeKind } from '../../../shared/api-types.ts'
import { ShareBar } from '../../components/share/ShareBar.tsx'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { t } from '../../lib/messages.fr.ts'
import { CARD_HEIGHT, STORY_HEIGHT } from '../share/ShareCard.tsx'
import { useImageShare } from '../share/useImageShare.ts'
import { SQUARE_SIZE, VoteCard, type VoteCardFormat, type VoteResultLine } from './VoteCard.tsx'

const c = t.voteCard
const HEIGHTS = { card: CARD_HEIGHT, story: STORY_HEIGHT, square: SQUARE_SIZE } as const
/** Résultats : après l'arrivée de la page, comme pour une set-list. Carte personnelle : tout de
 * suite, le fan vient de la demander (« Générer ma carte »). */
const PREPARE_DELAY_MS = 1200

export type VoteShareProps = {
  challengeId: number
  kind: VoteChallengeKind
  title: string
  question?: string | undefined
  guests?: boolean | undefined
  multiple?: boolean | undefined
  className?: string
} & (
  | {
      variant: 'personal'
      choices: readonly string[]
      other?: string | null
      /** Pseudo validé, affiché sur la carte seulement ; jamais envoyé (DEF-27). */
      nickname?: string | null
    }
  | { variant: 'results'; results: VoteResultLine[]; participations: number; computedAt: string }
)

export function VoteShare(props: VoteShareProps) {
  const { challengeId, kind, title, question, guests, multiple, variant, className } = props
  const toast = useToast()
  const cardRef = useRef<HTMLDivElement>(null)
  const storyRef = useRef<HTMLDivElement>(null)
  const squareRef = useRef<HTMLDivElement>(null)
  const personal = variant === 'personal'
  const path = personal ? `/defis/${challengeId}/voter` : `/defis/${challengeId}`
  const url = `${window.location.origin}${path}`
  const fileNames = useMemo(
    () =>
      personal
        ? {
            card: c.fileName(challengeId),
            story: c.storyFileName(challengeId),
            square: c.squareFileName(challengeId),
          }
        : {
            card: c.resultsFileName(challengeId),
            story: c.resultsStoryFileName(challengeId),
            square: c.resultsSquareFileName(challengeId),
          },
    [personal, challengeId],
  )
  const text = personal ? c.shareText(props.choices, title, url) : c.resultsText(title, url)
  const refs = useMemo(() => ({ card: cardRef, story: storyRef, square: squareRef }), [])
  const share = useImageShare<VoteCardFormat>({
    primary: 'card',
    refs,
    heights: HEIGHTS,
    fileNames,
    url,
    title: c.shareTitle(title),
    text,
    notify: toast.show,
  })
  const { prepare, reset } = share
  // Nouveau contenu (autre choix, résultats relus) : l'image se refait.
  const signature = personal
    ? `${props.nickname ?? ''}\n${props.choices.join('|')}`
    : `${props.participations}:${props.results.map((r) => r.responses).join(',')}`
  useEffect(() => {
    reset()
    const timer = setTimeout(prepare, personal ? 0 : PREPARE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [prepare, reset, signature, personal])

  const card = personal
    ? ({
        variant: 'personal',
        choices: props.choices,
        other: props.other ?? null,
        nickname: props.nickname ?? null,
      } as const)
    : ({
        variant: 'results',
        results: props.results,
        participations: props.participations,
        computedAt: props.computedAt,
      } as const)
  const common = { kind, title, question, guests, multiple, link: `${window.location.host}${path}` }

  return (
    <>
      {personal && (
        <CardPreview image={share.image} status={share.imageStatus} choices={props.choices} />
      )}
      <ShareBar
        className={className}
        whatsappHref={`https://wa.me/?text=${encodeURIComponent(text)}`}
        onWhatsApp={share.onWhatsApp}
        onShareImage={share.canShareImage ? () => void share.share() : undefined}
        shareImageBusy={share.imageStatus === 'idle' || share.imageStatus === 'rendering'}
        onShare={share.canNativeShare ? () => void share.share() : undefined}
        onImage={() => void share.download('card')}
        imageBusy={share.downloading === 'card'}
        onStory={() => void share.download('story')}
        storyBusy={share.downloading === 'story'}
        onSquare={() => void share.download('square')}
        squareBusy={share.downloading === 'square'}
        onLink={() => void share.copyLink()}
        labels={{
          image: c.image,
          story: c.story,
          imageLabel: personal ? c.imageLabel : c.resultsImageLabel,
          storyLabel: personal ? c.storyLabel : c.resultsStoryLabel,
          square: c.square,
          squareLabel: personal ? c.squareLabel : c.resultsSquareLabel,
          linkLabel: c.linkLabel,
        }}
      />
      {/* Carte (1 080 × 1 350), story (1 080 × 1 920) et carré (1 080 × 1 080) réels, hors écran. */}
      <div aria-hidden="true" inert className="pointer-events-none fixed top-0 -left-[20000px]">
        <VoteCard ref={cardRef} format="card" {...common} {...card} />
        <VoteCard ref={storyRef} format="story" {...common} {...card} />
        <VoteCard ref={squareRef} format="square" {...common} {...card} />
      </div>
    </>
  )
}

/** Aperçu de la carte personnelle : le PNG rendu, réduit à la largeur de l'écran. */
function CardPreview({
  image,
  status,
  choices,
}: {
  image: Blob | null
  status: string
  choices: readonly string[]
}) {
  // Lu en data: (autorisé par la CSP) : pas d'URL blob: à révoquer, l'aperçu suit l'image en cours.
  const [preview, setPreview] = useState<{ from: Blob; url: string } | null>(null)
  useEffect(() => {
    if (!image) return
    const reader = new FileReader()
    reader.onload = () => setPreview({ from: image, url: String(reader.result) })
    reader.readAsDataURL(image)
    return () => reader.abort()
  }, [image])
  const src = image && preview?.from === image ? preview.url : null

  const frame = 'mx-auto mt-4 block aspect-[1080/1350] w-full max-w-[20rem]'
  if (src) {
    return (
      <img
        src={src}
        alt={c.previewAlt(choices)}
        data-testid="vote-card-preview"
        className={`${frame} rounded-paper shadow-lg`}
      />
    )
  }
  if (status === 'error') {
    return <p className="mt-4 text-[0.875rem] font-semibold text-warning">{c.previewError}</p>
  }
  return (
    <div role="status" className={frame}>
      <span className="sr-only">{c.previewPending}</span>
      <Skeleton className="size-full" />
    </div>
  )
}
