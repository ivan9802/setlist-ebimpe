// Classement en barres (DA §5 « RankBar », maquettes 08 et 08b). Les 3 premiers sont mis en
// avant par la taille (et une barre rouge), les suivants en plus petit avec une barre papier.
// Les barres sont proportionnelles au premier. Le chiffre est écrit en clair : la barre n'est
// qu'une aide visuelle, ignorée par les lecteurs d'écran. Seules les barres dont la valeur change
// s'animent (transform, DA §8.1), et rien ne bouge si les animations sont réduites.
import { cx } from '../../lib/cx.ts'

export type RankItem = {
  id: string | number
  label: string
  /** Texte visible à droite, par exemple « 1 204 · 25 % ». */
  value: string
  /** Même information, phrasée pour les lecteurs d'écran. */
  valueSr: string
  /** Grandeur de la barre (sélections). */
  amount: number
}

type Props = {
  label: string
  items: RankItem[]
  className?: string
}

const TOP = 3

export function RankList({ label, items, className }: Props) {
  const max = Math.max(...items.map((item) => item.amount), 1)
  return (
    <ol aria-label={label} className={cx('flex flex-col', className)}>
      {items.map((item, i) => {
        const top = i < TOP
        return (
          <li
            key={item.id}
            className={cx(
              'grid grid-cols-[2.5rem_1fr] items-start',
              top ? 'min-h-[4.375rem]' : 'min-h-[3.25rem]',
            )}
          >
            <span
              aria-hidden="true"
              className={cx(
                'font-display leading-none font-black',
                top ? 'text-[2.125rem] text-signal' : 'pt-0.5 text-[1.375rem] text-tape',
              )}
            >
              {i + 1}
            </span>
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <span
                  className={cx(
                    'truncate uppercase',
                    top
                      ? 'font-display text-[1.375rem] leading-[1.1] font-black'
                      : 'text-[0.875rem] leading-tight font-semibold',
                  )}
                >
                  {item.label}
                </span>
                <span className="shrink-0 text-[0.75rem] text-muted">
                  <span aria-hidden="true">{item.value}</span>
                  <span className="sr-only">{item.valueSr}</span>
                </span>
              </div>
              <div
                aria-hidden="true"
                className={cx(
                  'h-1.5 overflow-hidden rounded-pill bg-concrete',
                  top ? 'mt-2.5' : 'mt-2',
                )}
              >
                <div
                  className={cx(
                    'h-full origin-left rounded-pill motion-safe:transition-transform motion-safe:duration-(--duration-ample)',
                    top ? 'bg-signal' : 'bg-paper',
                  )}
                  style={{ transform: `scaleX(${item.amount / max})` }}
                />
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
