// Partage d'un vote (ADR-015) : barre de partage habituelle (WhatsApp, image native sur mobile,
// carte, story, lien) et les deux images réelles hors écran. Personnelle après un vote ;
// collective sur les résultats, au-dessus du seuil seulement (la page ne la monte pas avant).
import { useEffect, useMemo, useRef } from 'react'
import type { VoteChallengeKind } from '../../../shared/api-types.ts'
import { ShareBar } from '../../components/share/ShareBar.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { t } from '../../lib/messages.fr.ts'
import { CARD_HEIGHT, STORY_HEIGHT } from '../share/ShareCard.tsx'
import { useImageShare } from '../share/useImageShare.ts'
import { VoteCard, type VoteCardFormat, type VoteResultLine } from './VoteCard.tsx'

const c = t.voteCard
const HEIGHTS = { card: CARD_HEIGHT, story: STORY_HEIGHT } as const
/** Après l'arrivée de la confirmation, comme pour une set-list. */
const PREPARE_DELAY_MS = 1200

export type VoteShareProps = {
  challengeId: number
  kind: VoteChallengeKind
  title: string
  className?: string
} & (
  | { variant: 'personal'; choice: string; other?: string | null }
  | { variant: 'results'; results: VoteResultLine[]; participations: number; computedAt: string }
)

export function VoteShare(props: VoteShareProps) {
  const { challengeId, kind, title, variant, className } = props
  const toast = useToast()
  const cardRef = useRef<HTMLDivElement>(null)
  const storyRef = useRef<HTMLDivElement>(null)
  const personal = variant === 'personal'
  const path = personal ? `/defis/${challengeId}/voter` : `/defis/${challengeId}`
  const url = `${window.location.origin}${path}`
  const fileNames = useMemo(
    () =>
      personal
        ? { card: c.fileName(challengeId), story: c.storyFileName(challengeId) }
        : { card: c.resultsFileName(challengeId), story: c.resultsStoryFileName(challengeId) },
    [personal, challengeId],
  )
  const text = personal ? c.shareText(props.choice, title, url) : c.resultsText(title, url)
  const refs = useMemo(() => ({ card: cardRef, story: storyRef }), [])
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
    ? props.choice
    : `${props.participations}:${props.results.map((r) => r.responses).join(',')}`
  useEffect(() => {
    reset()
    const timer = setTimeout(prepare, PREPARE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [prepare, reset, signature])

  const card = personal
    ? ({ variant: 'personal', choice: props.choice, other: props.other ?? null } as const)
    : ({
        variant: 'results',
        results: props.results,
        participations: props.participations,
        computedAt: props.computedAt,
      } as const)
  const common = { kind, title, link: `${window.location.host}${path}` }

  return (
    <>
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
        onLink={() => void share.copyLink()}
        labels={{
          image: c.image,
          story: c.story,
          imageLabel: personal ? c.imageLabel : c.resultsImageLabel,
          storyLabel: personal ? c.storyLabel : c.resultsStoryLabel,
          linkLabel: c.linkLabel,
        }}
      />
      {/* Carte (1 080 × 1 350) et story (1 080 × 1 920) réelles, hors écran. */}
      <div aria-hidden="true" inert className="pointer-events-none fixed top-0 -left-[20000px]">
        <VoteCard ref={cardRef} format="card" {...common} {...card} />
        <VoteCard ref={storyRef} format="story" {...common} {...card} />
      </div>
    </>
  )
}
