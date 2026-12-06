// Actions de partage (UC-07, DA §5 « ShareBar ») : WhatsApp, partage natif, image, story, lien.
// L'image est préparée en arrière-plan (`prepare`) : au moment d'appuyer sur « Partager », le
// fichier est prêt et le partage natif reste dans le geste de l'utilisateur, ce qu'exige Safari.
// Chaque appui est compté par canal, sans attendre (RG-PAR-03). Le lien reste toujours
// disponible : c'est le repli des navigateurs intégrés (DA §9, RT-4).
import { useCallback, useRef, useState, type RefObject } from 'react'
import { reportError } from '../../lib/observability.ts'
import { t } from '../../lib/messages.fr.ts'
import { copyText, countShare, publicUrl, whatsappHref } from './links.ts'
import { CARD_HEIGHT, CARD_WIDTH, STORY_HEIGHT } from './ShareCard.tsx'

export type ImageStatus = 'idle' | 'rendering' | 'ready' | 'error'

/**
 * Carte (1 080 × 1 350, publication), story (1 080 × 1 920, statut WhatsApp, Instagram) ou story
 * « Mon casting » (sprint G4, même format, guests seuls).
 */
export type ImageFormat = 'card' | 'story' | 'casting'

const HEIGHTS: Record<ImageFormat, number> = {
  card: CARD_HEIGHT,
  story: STORY_HEIGHT,
  casting: STORY_HEIGHT,
}

type Options = {
  code: string
  nickname: string
  cardRef: RefObject<HTMLElement | null>
  storyRef?: RefObject<HTMLElement | null>
  castingRef?: RefObject<HTMLElement | null>
  /** Message court pour le fan (lien copié, échec), affiché par la page. */
  notify: (message: string) => void
}

/** Déclenche le téléchargement d'un fichier, sans quitter la page. */
function saveBlob(blob: Blob, name: string): void {
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(href), 10_000)
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

/** Le navigateur sait-il partager un fichier image (Android, iPhone) ? Sinon, lien seul. */
export function canShareImages(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false
  try {
    return navigator.canShare({ files: [new File([], 'carte.png', { type: 'image/png' })] })
  } catch {
    return false
  }
}

const fileName = (code: string, format: ImageFormat) =>
  format === 'story'
    ? t.share.storyFileName(code)
    : format === 'casting'
      ? t.share.castingFileName(code)
      : t.share.fileName(code)

export function useShare({ code, nickname, cardRef, storyRef, castingRef, notify }: Options) {
  const url = publicUrl(code)
  const [imageStatus, setImageStatus] = useState<ImageStatus>('idle')
  /** Format que le fan attend (il a appuyé dessus) ; la préparation discrète ne compte pas. */
  const [downloading, setDownloading] = useState<ImageFormat | null>(null)
  const blobs = useRef(new Map<ImageFormat, Blob>())
  const pending = useRef(new Map<ImageFormat, Promise<Blob>>())

  const render = useCallback(
    (format: ImageFormat): Promise<Blob> => {
      const done = blobs.current.get(format)
      if (done) return Promise.resolve(done)
      const inFlight = pending.current.get(format)
      if (inFlight) return inFlight
      const node = { card: cardRef, story: storyRef, casting: castingRef }[format]?.current
      if (!node) return Promise.reject(new Error(`${format}_absent`))
      // Seule la carte pilote l'état affiché : c'est elle que « Partager l'image » envoie.
      if (format === 'card') setImageStatus('rendering')
      const job = import('./renderPng.ts')
        .then(({ renderPng }) => renderPng(node, CARD_WIDTH, HEIGHTS[format]))
        .then(
          (result) => {
            blobs.current.set(format, result)
            if (format === 'card') setImageStatus('ready')
            return result
          },
          (error: unknown) => {
            pending.current.delete(format)
            if (format === 'card') setImageStatus('error')
            reportError(error instanceof Error ? error : new Error(`${format}_render`))
            throw error
          },
        )
      pending.current.set(format, job)
      return job
    },
    [cardRef, storyRef, castingRef],
  )

  /** Préparation silencieuse de la carte, après l'animation d'arrivée. */
  const prepare = useCallback(() => {
    render('card').catch(() => {})
  }, [render])

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const canShareImage = canNativeShare && canShareImages()

  const onWhatsApp = useCallback(() => countShare('whatsapp'), [])

  const share = useCallback(async () => {
    countShare('native')
    const title = t.share.title(nickname)
    const text = t.share.text(url)
    const card = blobs.current.get('card')
    const file = card ? new File([card], t.share.fileName(code), { type: 'image/png' }) : null
    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text })
      } else {
        await navigator.share({ title, text, url })
      }
    } catch (error) {
      // Le fan a fermé la feuille de partage : rien à dire.
      if (!isAbort(error)) notify(t.share.copyFailed)
    }
  }, [code, nickname, url, notify])

  const download = useCallback(
    async (format: ImageFormat = 'card') => {
      countShare('download')
      setDownloading(format)
      try {
        saveBlob(await render(format), fileName(code, format))
      } catch {
        notify(t.share.imageFailed)
      } finally {
        setDownloading(null)
      }
    },
    [code, render, notify],
  )

  const copyLink = useCallback(async () => {
    countShare('copy')
    notify((await copyText(url)) ? t.share.linkCopied : t.share.copyFailed)
  }, [url, notify])

  return {
    url,
    whatsappHref: whatsappHref(url),
    canNativeShare,
    canShareImage,
    imageStatus,
    downloading,
    prepare,
    onWhatsApp,
    share,
    download,
    copyLink,
  }
}
