// Actions de partage (UC-07, DA §5 « ShareBar ») : WhatsApp, partage natif, image, story, lien.
// L'image est préparée en arrière-plan (`prepare`) : au moment d'appuyer sur « Partager », le
// fichier est prêt et le partage natif reste dans le geste de l'utilisateur, ce qu'exige Safari.
// Chaque appui est compté par canal, sans attendre (RG-PAR-03). Le lien reste toujours
// disponible : c'est le repli des navigateurs intégrés (DA §9, RT-4).
import { useMemo, type RefObject } from 'react'
import { t } from '../../lib/messages.fr.ts'
import { publicUrl, whatsappHref } from './links.ts'
import { cardHeightFor, STORY_HEIGHT } from './ShareCard.tsx'
import { useImageShare } from './useImageShare.ts'

export { canShareImages, type ImageStatus } from './useImageShare.ts'

/**
 * Carte (1 080 × 1 350, publication), story (1 080 × 1 920, statut WhatsApp, Instagram) ou story
 * « Mon casting » (sprint G4, même format, guests seuls).
 */
export type ImageFormat = 'card' | 'story' | 'casting'

type Options = {
  code: string
  nickname: string
  cardRef: RefObject<HTMLElement | null>
  storyRef?: RefObject<HTMLElement | null>
  castingRef?: RefObject<HTMLElement | null>
  /** Message court pour le fan (lien copié, échec), affiché par la page. */
  notify: (message: string) => void
  /** Nombre de titres : au-delà de 30, la carte passe en 1 080 × 1 920 (DEF-33). */
  trackCount?: number
}

export function useShare({
  code,
  nickname,
  cardRef,
  storyRef,
  castingRef,
  notify,
  trackCount = 0,
}: Options) {
  const cardHeight = cardHeightFor(trackCount)
  const heights = useMemo<Record<ImageFormat, number>>(
    () => ({ card: cardHeight, story: STORY_HEIGHT, casting: STORY_HEIGHT }),
    [cardHeight],
  )
  const url = publicUrl(code)
  const fileNames = useMemo(
    () => ({
      card: t.share.fileName(code),
      story: t.share.storyFileName(code),
      casting: t.share.castingFileName(code),
    }),
    [code],
  )
  const refs = useMemo(
    () => ({
      card: cardRef,
      ...(storyRef ? { story: storyRef } : {}),
      ...(castingRef ? { casting: castingRef } : {}),
    }),
    [cardRef, storyRef, castingRef],
  )
  const core = useImageShare<ImageFormat>({
    primary: 'card',
    refs,
    heights,
    fileNames,
    url,
    title: t.share.title(nickname),
    text: t.share.text(url),
    notify,
  })
  return {
    ...core,
    whatsappHref: whatsappHref(url),
    download: (format: ImageFormat = 'card') => core.download(format),
  }
}
