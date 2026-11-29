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
        'm-auto w-full max-w-[37.5rem] rounded-paper bg-stage p-8 text-paper backdrop:bg-night/75',
        'max-lg:h-dvh max-lg:max-h-none max-lg:max-w-none max-lg:rounded-none max-lg:p-6',
        'flex-col open:flex',
        className,
      )}
    >
      <h2 id={titleId} className="font-display text-[2.5rem] leading-none font-black uppercase">
        {title}
      </h2>
      {subtitle && (
        <p id={subtitleId} className="mt-3 text-[0.875rem] text-muted">
          {subtitle}
        </p>
      )}
      <div className="mt-6 flex-1">{children}</div>
      <div className="mt-8 flex flex-wrap justify-end gap-3">{footer}</div>
    </dialog>
  )
}
