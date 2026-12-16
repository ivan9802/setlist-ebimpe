// Dialogue modal (maquettes A5b et A7) : <dialog> natif, le reste de la page devient inerte, Échap
// ferme. Le focus initial va sur l'élément désigné (« Annuler » pour une action destructrice) et
// revient ensuite sur l'élément qui a ouvert le dialogue. Plein écran sous 1 024 px.
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { cx } from '../../lib/cx.ts'

type Props = {
  open: boolean
  onClose: () => void
  title: string
  /** Ligne sous le titre (code, pseudo et date de la set-list visée). */
  subtitle?: string | undefined
  children: ReactNode
  /** Boutons, alignés à droite. */
  footer: ReactNode
  /** Élément qui reçoit le focus à l'ouverture. */
  initialFocus?: RefObject<HTMLElement | null>
  /** Panneau collé à droite, sur toute la hauteur (maquette A3) ; sinon dialogue centré. */
  side?: boolean
  /** Bouton de fermeture « × » en haut à droite. */
  closeLabel?: string
  /** Dialogue centré plus large (720 px, maquette A3b). */
  wide?: boolean
  /** Sous 1 024 px, panneau en bas d'écran à la hauteur de son contenu (fiche courte). */
  sheet?: boolean
  className?: string
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  initialFocus,
  side = false,
  closeLabel,
  wide = false,
  sheet = false,
  className,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<Element | null>(null)
  const titleId = useId()
  const subtitleId = useId()

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) {
      opener.current = document.activeElement
      el.showModal()
      initialFocus?.current?.focus()
    }
    if (!open && el.open) el.close()
  }, [open, initialFocus])

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    const onCloseEvent = () => {
      onClose()
      if (opener.current instanceof HTMLElement) opener.current.focus()
    }
    el.addEventListener('close', onCloseEvent)
    return () => el.removeEventListener('close', onCloseEvent)
  }, [onClose])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      className={cx(
        side
          ? 'my-0 mr-0 ml-auto h-dvh max-h-none w-full max-w-[27.5rem] overflow-y-auto bg-stage p-7 text-paper backdrop:bg-night/75'
          : cx(
              'm-auto w-full rounded-paper bg-stage p-8 text-paper backdrop:bg-night/75',
              wide ? 'max-w-[45rem]' : 'max-w-[37.5rem]',
            ),
        sheet
          ? 'max-lg:mt-auto max-lg:mb-0 max-lg:max-h-[85dvh] max-lg:max-w-none max-lg:rounded-t-[12px] max-lg:rounded-b-none max-lg:p-6 max-lg:pb-[max(1.5rem,env(safe-area-inset-bottom))]'
          : 'max-lg:h-dvh max-lg:max-h-none max-lg:max-w-none max-lg:rounded-none max-lg:p-6',
        'flex-col open:flex',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <h2
          id={titleId}
          className={cx(
            'font-display leading-none font-black uppercase',
            side ? 'text-[2rem]' : 'text-[2.5rem]',
          )}
        >
          {title}
        </h2>
        {closeLabel && (
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center text-[1.5rem] leading-none"
          >
            <span aria-hidden="true">×</span>
            <span className="sr-only">{closeLabel}</span>
          </button>
        )}
      </div>
      {subtitle && (
        <p id={subtitleId} className="mt-3 text-[0.875rem] text-muted">
          {subtitle}
        </p>
      )}
      <div className="mt-6 flex-1">{children}</div>
      <div
        className={cx(
          'flex flex-wrap gap-3',
          sheet ? 'mt-6' : 'mt-8',
          side ? 'justify-start' : 'justify-end',
        )}
      >
        {footer}
      </div>
    </dialog>
  )
}
