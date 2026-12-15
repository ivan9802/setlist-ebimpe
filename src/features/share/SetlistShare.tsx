// Partage d'une set-list par son auteur : barre de partage, et carte et story rendues hors écran à
// leur taille réelle, sources des images PNG. Utilisé par la confirmation (/merci/:code) et par la
// page publique quand le fan l'ouvre depuis l'appareil qui l'a déposée (/t/:code).
import { useEffect, useRef } from 'react'
import { ShareBar } from '../../components/share/ShareBar.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { t } from '../../lib/messages.fr.ts'
import { CardPreview } from './CardPreview.tsx'
import { shortLink } from './links.ts'
import { CastingStoryCard, ShareCard, StoryCard, type CardTrack } from './ShareCard.tsx'
import { useShare } from './useShare.ts'

/**
 * L'image est préparée juste après le premier affichage de la page, pour ne pas le ralentir.
 * Court : la confirmation montre l'aperçu du PNG en tête (DEF-32).
 */
export const PREPARE_DELAY_MS = 300

export type ShareableSetlist = {
  nickname: string
  tracks: CardTrack[]
  guests: string[]
  /** Titre du défi auquel la set-list répond, porté par la carte et la story (ADR-010). */
  challengeTitle?: string | null | undefined
}

export function SetlistShare({
  code,
  setlist,
  className,
  preview = false,
}: {
  code: string
  setlist: ShareableSetlist
  className?: string
  /** Aperçu du PNG au-dessus des boutons (confirmation, DEF-32). */
  preview?: boolean
}) {
  const toast = useToast()
  const cardRef = useRef<HTMLDivElement>(null)
  const storyRef = useRef<HTMLDivElement>(null)
  const castingRef = useRef<HTMLDivElement>(null)
  const hasCasting = setlist.guests.length > 0
  const share = useShare({
    code,
    nickname: setlist.nickname,
    cardRef,
    storyRef,
    castingRef,
    notify: toast.show,
    trackCount: setlist.tracks.length,
  })
  const { prepare } = share

  useEffect(() => {
    const timer = setTimeout(prepare, PREPARE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [prepare])

  const card = {
    nickname: setlist.nickname,
    tracks: setlist.tracks,
    guests: setlist.guests,
    link: shortLink(code),
    challengeTitle: setlist.challengeTitle ?? null,
  }

  return (
    <>
      {preview && (
        <CardPreview
          image={share.image}
          status={share.imageStatus}
          alt={t.share.previewAlt(setlist.nickname, setlist.tracks.length, setlist.guests.length)}
        />
      )}
      <ShareBar
        className={className}
        whatsappHref={share.whatsappHref}
        onWhatsApp={share.onWhatsApp}
        onShareImage={share.canShareImage ? () => void share.share() : undefined}
        shareImageBusy={share.imageStatus === 'idle' || share.imageStatus === 'rendering'}
        onShare={share.canNativeShare ? () => void share.share() : undefined}
        onImage={() => void share.download('card')}
        imageBusy={share.downloading === 'card'}
        onStory={() => void share.download('story')}
        storyBusy={share.downloading === 'story'}
        onLink={() => void share.copyLink()}
        onCastingStory={hasCasting ? () => void share.download('casting') : undefined}
        castingStoryBusy={share.downloading === 'casting'}
      />

      {/* Carte (1 080 × 1 350) et story (1 080 × 1 920) réelles, hors écran. */}
      <div aria-hidden="true" inert className="pointer-events-none fixed top-0 -left-[20000px]">
        <ShareCard ref={cardRef} {...card} />
        <StoryCard ref={storyRef} {...card} />
        {hasCasting && <CastingStoryCard ref={castingRef} {...card} />}
      </div>
    </>
  )
}
