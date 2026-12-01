// Bouton du design system (DA §5) : primary (rouge, texte encre), secondary (contour papier),
// ghost (texte seul en capitales), link (texte en bas de casse). Hauteur de 52 px, cible tactile
// d'au moins 48 px.
// Désactivé : aria-disabled (le bouton reste atteignable au clavier) et raison écrite à côté.
import { useId, type ButtonHTMLAttributes, type MouseEvent, type ReactNode, type Ref } from 'react'
import { Link, type LinkProps } from 'react-router'
import { cx } from '../../lib/cx.ts'
import { t } from '../../lib/messages.fr.ts'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'link'
/**
 * `compact` : marges réduites (rangée de 3 boutons de la maquette 06, barre de la maquette 07),
 * en gardant la cible tactile de 48 px de la DA (§4, §10).
 */
export type ButtonSize = 'regular' | 'compact'

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-control ' +
  'transition-transform duration-(--duration-instant) ease-out select-none ' +
  'motion-safe:active:scale-[.98] aria-disabled:cursor-not-allowed aria-disabled:opacity-40 ' +
  // En cours d'envoi, le bouton reste lisible (maquette 05b) : il attend, il n'est pas interdit.
  'aria-busy:aria-disabled:cursor-progress aria-busy:aria-disabled:opacity-85'

// Les marges internes sont propres à chaque variante : le lien texte s'aligne sur le texte voisin.
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'label-caps bg-signal text-ink',
  secondary: 'label-caps border border-paper text-paper hover:bg-stage',
  ghost:
    'label-caps min-h-12 text-paper underline underline-offset-4 decoration-muted hover:decoration-paper',
  // Lien texte en bas de casse (« Voir les résultats » sous le bouton principal, maquette 01).
  link: 'min-h-12 text-[0.9375rem] font-semibold text-paper underline-offset-4 hover:underline',
}

/** Hauteur et marges des boutons pleins ou à contour ; le texte seul garde les siennes. */
const SIZES: Record<ButtonSize, string> = {
  regular: 'min-h-13 px-6',
  compact: 'min-h-12 px-3',
}

export function buttonClasses(
  variant: ButtonVariant = 'primary',
  fullWidth = false,
  size: ButtonSize = 'regular',
): string {
  const boxed = variant === 'primary' || variant === 'secondary'
  return cx(BASE, VARIANTS[variant], boxed && SIZES[size], fullWidth && 'w-full')
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'disabled'> & {
  /** Pour donner le focus au bouton (« Annuler » à l'ouverture d'un dialogue). */
  ref?: Ref<HTMLButtonElement>
  variant?: ButtonVariant
  fullWidth?: boolean
  /** Envoi en cours : indicateur, libellé conservé ou remplacé, double appui ignoré. */
  loading?: boolean
  loadingLabel?: string
  disabled?: boolean
  /** Raison affichée sous le bouton quand il est désactivé. */
  disabledReason?: string
  size?: ButtonSize
  children: ReactNode
}

export function Button({
  variant = 'primary',
  fullWidth = false,
  size = 'regular',
  loading = false,
  loadingLabel = t.button.sending,
  disabled = false,
  disabledReason,
  className,
  onClick,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const reasonId = useId()
  const inactive = disabled || loading
  const showReason = disabled && !loading && disabledReason

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (inactive) {
      event.preventDefault()
      return
    }
    onClick?.(event)
  }

  const button = (
    <button
      {...rest}
      type={type}
      aria-disabled={inactive || undefined}
      aria-busy={loading || undefined}
      aria-describedby={showReason ? reasonId : rest['aria-describedby']}
      onClick={handleClick}
      className={cx(buttonClasses(variant, fullWidth, size), className)}
    >
      {loading ? (
        <>
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          {loadingLabel}
        </>
      ) : (
        children
      )}
    </button>
  )

  if (!showReason) return button
  return (
    <div className={cx('flex flex-col gap-2', fullWidth && 'w-full')}>
      {button}
      <p id={reasonId} className="text-caption text-muted">
        {disabledReason}
      </p>
    </div>
  )
}

type ButtonLinkProps = LinkProps & {
  variant?: ButtonVariant
  fullWidth?: boolean
  size?: ButtonSize
}

/** Lien de navigation qui a l'apparence d'un bouton (ex. « Composer ma set-list »). */
export function ButtonLink({
  variant = 'primary',
  fullWidth = false,
  size = 'regular',
  className,
  ...rest
}: ButtonLinkProps) {
  return <Link {...rest} className={cx(buttonClasses(variant, fullWidth, size), className)} />
}
