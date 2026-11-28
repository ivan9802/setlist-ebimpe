// Actions de partage (UC-07, DA §5 « ShareBar ») : WhatsApp, partage natif, image, lien.
// L'image est préparée en arrière-plan (`prepare`) : au moment d'appuyer sur « Partager », le
// fichier est prêt et le partage natif reste dans le geste de l'utilisateur, ce qu'exige Safari.
// Chaque appui est compté par canal, sans attendre (RG-PAR-03). Le lien reste toujours
// disponible : c'est le repli des navigateurs intégrés (DA §9, RT-4).
import { useCallback, useRef, useState, type RefObject } from 'react'
import { reportError } from '../../lib/observability.ts'
import { t } from '../../lib/messages.fr.ts'
import { copyText, countShare, publicUrl, whatsappHref } from './links.ts'
import { CARD_HEIGHT, CARD_WIDTH } from './ShareCard.tsx'

export type ImageStatus = 'idle' | 'rendering' | 'ready' | 'error'

type Options = {
  code: string
  nickname: string
  cardRef: RefObject<HTMLElement | null>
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

export function useShare({ code, nickname, cardRef, notify }: Options) {
  const url = publicUrl(code)
  const [imageStatus, setImageStatus] = useState<ImageStatus>('idle')
  /** Le fan attend l'image (il a appuyé sur « Image ») ; la préparation discrète ne compte pas. */
  const [downloading, setDownloading] = useState(false)
  const blob = useRef<Blob | null>(null)
  const pending = useRef<Promise<Blob> | null>(null)

  const render = useCallback((): Promise<Blob> => {
    if (blob.current) return Promise.resolve(blob.current)
    if (pending.current) return pending.current
    const node = cardRef.current
    if (!node) return Promise.reject(new Error('card_absent'))
    setImageStatus('rendering')
    pending.current = import('./renderPng.ts')
      .then(({ renderPng }) => renderPng(node, CARD_WIDTH, CARD_HEIGHT))
      .then(
        (result) => {
          blob.current = result
          setImageStatus('ready')
          return result
        },
        (error: unknown) => {
          pending.current = null
          setImageStatus('error')
          reportError(error instanceof Error ? error : new Error('card_render'))
          throw error
        },
      )
    return pending.current
  }, [cardRef])

  /** Préparation silencieuse de l'image, après l'animation d'arrivée. */
  const prepare = useCallback(() => {
    render().catch(() => {})
  }, [render])

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const onWhatsApp = useCallback(() => countShare('whatsapp'), [])

  const share = useCallback(async () => {
    countShare('native')
    const title = t.share.title(nickname)
    const text = t.share.text(url)
    const file = blob.current
      ? new File([blob.current], t.share.fileName(code), { type: 'image/png' })
      : null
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

  const download = useCallback(async () => {
    countShare('download')
    setDownloading(true)
    try {
      saveBlob(await render(), t.share.fileName(code))
    } catch {
      notify(t.share.imageFailed)
    } finally {
      setDownloading(false)
    }
  }, [code, render, notify])

  const copyLink = useCallback(async () => {
    countShare('copy')
    notify((await copyText(url)) ? t.share.linkCopied : t.share.copyFailed)
  }, [url, notify])

  return {
    url,
    whatsappHref: whatsappHref(url),
    canNativeShare,
    imageStatus,
    downloading,
    prepare,
    onWhatsApp,
    share,
    download,
    copyLink,
  }
}
