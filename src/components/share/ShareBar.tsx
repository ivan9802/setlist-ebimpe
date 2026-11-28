// Barre de partage (DA §5 « ShareBar », maquette 06) : « Partager sur WhatsApp » en principal,
// puis Partager (seulement si le navigateur sait le faire), Image et Lien. Le lien est toujours
// là : c'est le repli des navigateurs intégrés de WhatsApp et d'Instagram (DA §9).
import { cx } from '../../lib/cx.ts'
import { t } from '../../lib/messages.fr.ts'
import { Button, buttonClasses } from '../ui/Button.tsx'

type Props = {
  whatsappHref: string
  onWhatsApp: () => void
  /** Absent si le navigateur ne propose pas le partage natif. */
  onShare?: (() => void) | undefined
  onImage: () => void
  imageBusy: boolean
  onLink: () => void
  className?: string
}

export function ShareBar({
  whatsappHref,
  onWhatsApp,
  onShare,
  onImage,
  imageBusy,
  onLink,
  className,
}: Props) {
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
      <div className={cx('grid gap-[1.125rem]', onShare ? 'grid-cols-3' : 'grid-cols-2')}>
        {onShare && (
          <Button variant="secondary" size="compact" onClick={onShare}>
            {t.share.native}
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={onImage}
          loading={imageBusy}
          loadingLabel={t.share.imageBusy}
          aria-label={t.share.imageLabel}
          size="compact"
        >
          {t.share.image}
        </Button>
        <Button variant="secondary" onClick={onLink} aria-label={t.share.linkLabel} size="compact">
          {t.share.link}
        </Button>
      </div>
    </div>
  )
}
