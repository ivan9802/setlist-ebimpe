// Barre de partage (DA §5 « ShareBar », maquette 06) : « Partager sur WhatsApp » en principal.
// Sur un téléphone qui sait partager une image (Android, iPhone), « Partager l'image » vient
// juste dessous : c'est le chemin le plus court vers un statut WhatsApp ou une story.
// Ensuite Image (publication), Story (9:16) et Lien. Le lien est toujours là : c'est le repli
// des navigateurs intégrés de WhatsApp et d'Instagram (DA §9).
import { cx } from '../../lib/cx.ts'
import { t } from '../../lib/messages.fr.ts'
import { Button, buttonClasses } from '../ui/Button.tsx'

type Props = {
  whatsappHref: string
  onWhatsApp: () => void
  /** Partage natif de l'image ; absent si le navigateur ne sait pas partager un fichier. */
  onShareImage?: (() => void) | undefined
  /** L'image n'est pas encore prête : le bouton attend plutôt que d'envoyer le lien seul. */
  shareImageBusy?: boolean
  /** Partage natif du lien seul ; proposé quand le partage d'image ne l'est pas. */
  onShare?: (() => void) | undefined
  onImage: () => void
  imageBusy: boolean
  onStory: () => void
  storyBusy: boolean
  onLink: () => void
  /** ADR-020 : carré 1 080 × 1 080, proposé pour les cartes de vote. */
  onSquare?: (() => void) | undefined
  squareBusy?: boolean
  /** Sprint G4 : story « Mon casting », seulement si la set-list a au moins un guest. */
  onCastingStory?: (() => void) | undefined
  castingStoryBusy?: boolean
  /** Libellés propres à l'objet partagé (carte de vote, ADR-015) ; sinon ceux de la set-list. */
  labels?: Partial<
    Record<
      'image' | 'imageLabel' | 'story' | 'storyLabel' | 'square' | 'squareLabel' | 'linkLabel',
      string
    >
  >
  className?: string | undefined
}

export function ShareBar({
  whatsappHref,
  onWhatsApp,
  onShareImage,
  shareImageBusy = false,
  onShare,
  onImage,
  imageBusy,
  onStory,
  storyBusy,
  onLink,
  onSquare,
  squareBusy = false,
  onCastingStory,
  castingStoryBusy = false,
  labels = {},
  className,
}: Props) {
  const linkShare = onShareImage ? undefined : onShare
  return (
    <div className={cx('flex flex-col gap-3', className)}>
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onWhatsApp}
        className={buttonClasses('primary', true)}
      >
        {t.share.whatsapp}
      </a>
      {onShareImage && (
        <Button
          variant="secondary"
          fullWidth
          onClick={onShareImage}
          loading={shareImageBusy}
          loadingLabel={t.share.shareImageBusy}
        >
          {t.share.shareImage}
        </Button>
      )}
      {/* Quatre boutons ou plus : deux par ligne, pour garder 44 px de cible à 320 px. */}
      <div
        className={cx('grid gap-[1.125rem]', linkShare || onSquare ? 'grid-cols-2' : 'grid-cols-3')}
      >
        {linkShare && (
          <Button variant="secondary" size="compact" onClick={linkShare}>
            {t.share.native}
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={onImage}
          loading={imageBusy}
          loadingLabel={t.share.imageBusy}
          aria-label={labels.imageLabel ?? t.share.imageLabel}
          size="compact"
        >
          {labels.image ?? t.share.image}
        </Button>
        <Button
          variant="secondary"
          onClick={onStory}
          loading={storyBusy}
          loadingLabel={t.share.imageBusy}
          aria-label={labels.storyLabel ?? t.share.storyLabel}
          size="compact"
        >
          {labels.story ?? t.share.story}
        </Button>
        {onSquare && (
          <Button
            variant="secondary"
            onClick={onSquare}
            loading={squareBusy}
            loadingLabel={t.share.imageBusy}
            aria-label={labels.squareLabel}
            size="compact"
          >
            {labels.square}
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={onLink}
          aria-label={labels.linkLabel ?? t.share.linkLabel}
          size="compact"
        >
          {t.share.link}
        </Button>
      </div>
      {onCastingStory && (
        <Button
          variant="secondary"
          size="compact"
          fullWidth
          onClick={onCastingStory}
          loading={castingStoryBusy}
          loadingLabel={t.share.imageBusy}
          aria-label={t.share.castingStoryLabel}
        >
          {t.share.castingStory}
        </Button>
      )}
    </div>
  )
}
