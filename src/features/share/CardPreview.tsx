// Aperçu d'une carte (DEF-27, DEF-32) : le PNG réellement partagé ou téléchargé, réduit à la
// largeur de l'écran. Squelette tant qu'il se prépare, message si le rendu échoue.
import { useEffect, useState } from 'react'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { t } from '../../lib/messages.fr.ts'
import type { ImageStatus } from './useImageShare.ts'

export function CardPreview({
  image,
  status,
  alt,
  story = false,
}: {
  image: Blob | null
  status: ImageStatus
  alt: string
  /** Story 1 080 × 1 920 (carte casting) plutôt que la carte portrait 1 080 × 1 350. */
  story?: boolean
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

  const frame = story
    ? 'mx-auto mt-4 block aspect-[1080/1920] w-full max-w-[16rem]'
    : 'mx-auto mt-4 block aspect-[1080/1350] w-full max-w-[20rem]'
  if (src) {
    return <img src={src} alt={alt} className={`${frame} rounded-paper shadow-lg`} />
  }
  if (status === 'error') {
    return <p className="mt-4 text-[0.875rem] font-semibold text-warning">{t.share.previewError}</p>
  }
  return (
    <div role="status" className={frame}>
      <span className="sr-only">{t.share.previewPending}</span>
      <Skeleton className="size-full" />
    </div>
  )
}
