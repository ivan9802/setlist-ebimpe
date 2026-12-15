// Portrait d'un guest avec son repli (DEF-30, DEF-34) : l'image si elle existe et se charge, sinon
// le monogramme. Partagé par la page de vote et les cartes PNG des défis.
import { useState, type CSSProperties } from 'react'
import { cx } from '../../lib/cx.ts'
import { guestMonogram } from './GuestCard.tsx'

/** Portrait d'un guest ; monogramme si l'image manque ou ne se charge pas. Décoratif : le nom suit. */
export function GuestPortrait({
  src,
  name,
  className,
  monogramClassName,
  style,
}: {
  src: string | null | undefined
  name: string
  className: string
  monogramClassName: string
  /** Tailles calculées (cartes PNG), appliquées au portrait comme au monogramme. */
  style?: CSSProperties | undefined
}) {
  const [failed, setFailed] = useState(false)
  if (!src || failed)
    return (
      <span aria-hidden="true" className={monogramClassName} style={style}>
        {guestMonogram(name)}
      </span>
    )
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cx('shrink-0 rounded-paper object-cover', className)}
      style={style}
    />
  )
}
