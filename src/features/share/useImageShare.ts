// Moteur commun du partage d'une image (UC-07) : rendu PNG préparé à l'avance, partage natif dans
// le geste de l'utilisateur (exigence de Safari), téléchargement en secours, lien copié. Chaque
// appui est compté par canal, sans attendre (RG-PAR-03). Utilisé par les set-lists (useShare) et
// par les cartes de vote (ADR-015).
import { useCallback, useRef, useState, type RefObject } from 'react'
import { reportError } from '../../lib/observability.ts'
import { t } from '../../lib/messages.fr.ts'
import { copyText, countShare } from './links.ts'
import { CARD_WIDTH } from './ShareCard.tsx'

export type ImageStatus = 'idle' | 'rendering' | 'ready' | 'error'

export type ImageShareOptions<F extends string> = {
  /** Format envoyé par « Partager l'image » ; seul son rendu pilote `imageStatus`. */
  primary: F
  /** Objet stable (useMemo ou constante) : il change les fonctions renvoyées. */
  refs: Partial<Record<F, RefObject<HTMLElement | null>>>
  heights: Record<F, number>
  fileNames: Record<F, string>
  url: string
  title: string
  /** Texte du partage natif, lien compris. */
  text: string
  notify: (message: string) => void
}

/** Déclenche le téléchargement d'un fichier, sans quitter la page. */
export function saveBlob(blob: Blob, name: string): void {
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

export function useImageShare<F extends string>({
  primary,
  refs,
  heights,
  fileNames,
  url,
  title,
  text,
  notify,
}: ImageShareOptions<F>) {
  const [imageStatus, setImageStatus] = useState<ImageStatus>('idle')
  /** L'image principale une fois rendue : l'aperçu montre le PNG partagé, pas une copie. */
  const [image, setImage] = useState<Blob | null>(null)
  /** Format que le fan attend (il a appuyé dessus) ; la préparation discrète ne compte pas. */
  const [downloading, setDownloading] = useState<F | null>(null)
  const blobs = useRef(new Map<F, Blob>())
  const pending = useRef(new Map<F, Promise<Blob>>())
  /** Incrémenté par reset() : un rendu lancé avant ne met plus rien en cache en se terminant. */
  const generation = useRef(0)

  const render = useCallback(
    (format: F): Promise<Blob> => {
      const done = blobs.current.get(format)
      if (done) return Promise.resolve(done)
      const inFlight = pending.current.get(format)
      if (inFlight) return inFlight
      const node = refs[format]?.current
      if (!node) return Promise.reject(new Error(`${format}_absent`))
      if (format === primary) setImageStatus('rendering')
      const started = generation.current
      const job = import('./renderPng.ts')
        .then(({ renderPng }) => renderPng(node, CARD_WIDTH, heights[format]))
        .then(
          (result) => {
            if (started !== generation.current) return result
            blobs.current.set(format, result)
            if (format === primary) {
              setImage(result)
              setImageStatus('ready')
            }
            return result
          },
          (error: unknown) => {
            if (started !== generation.current) throw error
            pending.current.delete(format)
            if (format === primary) setImageStatus('error')
            reportError(error instanceof Error ? error : new Error(`${format}_render`))
            throw error
          },
        )
      pending.current.set(format, job)
      return job
    },
    [primary, refs, heights],
  )

  /** Préparation silencieuse de l'image principale. */
  const prepare = useCallback(() => {
    render(primary).catch(() => {})
  }, [render, primary])

  /** Une image déjà rendue ne vaut plus (contenu changé, par exemple un nouveau vote). */
  const reset = useCallback(() => {
    generation.current += 1
    blobs.current.clear()
    pending.current.clear()
    setImage(null)
    setImageStatus('idle')
  }, [])

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const canShareImage = canNativeShare && canShareImages()

  const onWhatsApp = useCallback(() => countShare('whatsapp'), [])

  const share = useCallback(async () => {
    countShare('native')
    const card = blobs.current.get(primary)
    const file = card ? new File([card], fileNames[primary], { type: 'image/png' }) : null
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
  }, [primary, fileNames, title, text, url, notify])

  const download = useCallback(
    async (format: F) => {
      countShare('download')
      setDownloading(format)
      try {
        saveBlob(await render(format), fileNames[format])
      } catch {
        notify(t.share.imageFailed)
      } finally {
        setDownloading(null)
      }
    },
    [render, fileNames, notify],
  )

  const copyLink = useCallback(async () => {
    countShare('copy')
    notify((await copyText(url)) ? t.share.linkCopied : t.share.copyFailed)
  }, [url, notify])

  return {
    url,
    canNativeShare,
    canShareImage,
    imageStatus,
    image,
    downloading,
    prepare,
    reset,
    onWhatsApp,
    share,
    download,
    copyLink,
  }
}
