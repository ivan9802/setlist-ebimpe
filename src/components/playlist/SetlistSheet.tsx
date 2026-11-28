// La feuille de papier, variante figée (DA §5 « SetlistSheet », maquette 01 séquence 2) :
// numéros au marqueur, titres en capitales, « feat. » en bas de casse, bloc « Mon casting »,
// bandes de gaffer. Servira aussi au récapitulatif, à la confirmation et à la page publique.
import { cx } from '../../lib/cx.ts'
import { t } from '../../lib/messages.fr.ts'
import { Tape } from '../ui/Tape.tsx'

export type SheetTrack = { title: string; featuredArtists?: string | null }

type Props = {
  /** En-tête de la feuille : « EXEMPLE » ou le pseudo. Absent au récapitulatif (maquette 05). */
  heading?: string
  /** Nom accessible de la feuille quand elle n'a pas d'en-tête visible. */
  label?: string
  /** Récapitulatif : interligne de 23 px et numéros plus petits (maquette 05). */
  compact?: boolean
  tracks: SheetTrack[]
  guests?: string[]
  className?: string
  /** Classe d'animation des bandes de gaffer (entrée au défilement sur l'accueil). */
  tapeClassName?: string
}

const pad = (n: number) => String(n).padStart(2, '0')

export function SetlistSheet({
  heading,
  label,
  compact = false,
  tracks,
  guests = [],
  className,
  tapeClassName,
}: Props) {
  return (
    <figure
      aria-label={heading ? undefined : label}
      className={cx('paper relative', compact ? 'px-4 pt-5 pb-5' : 'px-5 pt-7 pb-5', className)}
    >
      {compact ? (
        <>
          <Tape
            variant={0}
            className={cx('absolute -top-4 left-4 h-7 w-16 rotate-[5deg]', tapeClassName)}
          />
          <Tape
            variant={1}
            className={cx('absolute -top-4 right-8 h-6 w-16 -rotate-6', tapeClassName)}
          />
        </>
      ) : (
        <>
          <Tape variant={0} className={cx('absolute -top-2 left-3 -rotate-3', tapeClassName)} />
          <Tape variant={1} className={cx('absolute -top-3 right-1 rotate-2', tapeClassName)} />
        </>
      )}
      {heading && (
        <figcaption className="mb-3 font-display text-[1.375rem] leading-none font-black uppercase">
          {heading}
        </figcaption>
      )}
      <ol className={cx('flex flex-col', compact ? 'gap-0' : 'gap-2')}>
        {tracks.map((track, i) => (
          <li
            key={`${i}-${track.title}`}
            className={cx(
              'grid items-baseline',
              compact ? 'min-h-[1.4375rem] grid-cols-[1.75rem_1fr]' : 'grid-cols-[2rem_1fr]',
            )}
          >
            <span
              aria-hidden="true"
              className={cx(
                'inline-block -rotate-2 font-display leading-none font-black text-signal-ink',
                compact ? 'text-[1.0625rem]' : 'text-[1.375rem]',
              )}
            >
              {pad(i + 1)}
            </span>
            <span className={cx('leading-tight', compact ? 'text-[0.875rem]' : 'text-[0.9375rem]')}>
              <span className="font-semibold uppercase">{track.title}</span>
              {track.featuredArtists && (
                <span>
                  {' · '}
                  {t.playlist.feat(track.featuredArtists)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {guests.length > 0 && (
        <div className={cx('border-t border-ink/30', compact ? 'mt-2 pt-2.5' : 'mt-4 pt-2')}>
          <p className="text-[0.6875rem] font-semibold tracking-[0.08em] text-signal-ink uppercase">
            {t.playlist.castingLabel}
          </p>
          <p
            className={cx(
              'font-display leading-none font-black uppercase',
              compact ? 'mt-2 text-[1rem]' : 'mt-1 text-[1.25rem]',
            )}
          >
            {guests.join(' · ')}
          </p>
        </div>
      )}
    </figure>
  )
}
