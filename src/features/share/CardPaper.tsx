// Pièces communes des cartes PNG (set-list, casting, défis) : le halo de scène et la feuille de
// papier scotchée de la maquette 09. Une seule définition, pour que les trois familles de cartes se
// reconnaissent au premier coup d'œil sur WhatsApp ou Instagram.
import type { CSSProperties, ReactNode, Ref } from 'react'
import { Tape } from '../../components/ui/Tape.tsx'
import { cx } from '../../lib/cx.ts'

/** Halo de scène en haut à droite (maquette 09), à 22 % du rouge Signal au plus fort. */
export const cardHalo = (top: number) =>
  `radial-gradient(circle 760px at 960px ${330 + top}px, rgb(255 77 61 / 0.22), rgb(255 77 61 / 0.08) 55%, transparent)`

/** Numéro sur deux chiffres : 01, 02… */
export const pad2 = (n: number) => String(n).padStart(2, '0')

/**
 * Feuille crème légèrement inclinée, deux bandes de gaffer en haut ; positionnée par l'appelant. Le grain (`card-paper`) reste
 * à peine visible : il évoque le papier sans gêner la lecture une fois l'image compressée.
 */
export function PaperSheet({
  ref,
  className,
  style,
  children,
}: {
  ref?: Ref<HTMLDivElement> | undefined
  className: string
  style?: CSSProperties | undefined
  children: ReactNode
}) {
  return (
    <div ref={ref} data-part="paper" className={cx('paper card-paper', className)} style={style}>
      <Tape
        variant={0}
        className="absolute -top-[22px] left-[52px] h-[54px] w-[154px] rotate-[5deg]"
      />
      <Tape
        variant={1}
        className="absolute -top-[34px] right-[110px] h-[52px] w-[152px] -rotate-3"
      />
      {children}
    </div>
  )
}
