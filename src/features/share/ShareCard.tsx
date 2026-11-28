// Carte de partage 1 080 × 1 350 (maquette 09, RG-PAR-01, RG-PAR-04, RG-JUR-01) : nom de la
// campagne, pseudo, titres numérotés, guests dans un bloc à part, lien court, mention
// d'indépendance. 100 % typographique : aucun visuel non autorisé.
// Elle est rendue hors écran à sa taille réelle, en pixels CSS, puis exportée en PNG
// (renderPng) : les tailles sont donc en px, indépendantes du réglage de police du téléphone.
// Jusqu'à 10 titres sur 1 colonne, au-delà sur 2 colonnes (décision des maquettes, n° 3).
import type { Ref } from 'react'
import { Tape } from '../../components/ui/Tape.tsx'
import { cx } from '../../lib/cx.ts'
import { t } from '../../lib/messages.fr.ts'

export const CARD_WIDTH = 1080
export const CARD_HEIGHT = 1350
/** Au-delà, la feuille passe sur 2 colonnes. */
export const ONE_COLUMN_MAX = 10

export type CardTrack = { title: string; featuredArtists: string | null }

export type ShareCardProps = {
  ref?: Ref<HTMLDivElement>
  nickname: string
  tracks: CardTrack[]
  guests: string[]
  /** Lien court sans « https:// », par exemple « hute.example/t/K7QM2XH9PA ». */
  link: string
}

const MARGIN = 72
const NICKNAME_MAX_PX = 150
/** Largeur moyenne d'une capitale de Big Shoulders Display 900, avec une marge de sécurité. */
const CHAR_EM = 0.56

/** Le pseudo tient sur une ligne : de 150 px (« ULTRA_225 ») à environ 70 px (24 caractères). */
export function nicknameFontSize(nickname: string): number {
  const length = Math.max([...nickname].length, 1)
  return Math.min(NICKNAME_MAX_PX, Math.floor((CARD_WIDTH - 2 * MARGIN) / (CHAR_EM * length)))
}

const pad = (n: number) => String(n).padStart(2, '0')

export function ShareCard({ ref, nickname, tracks, guests, link }: ShareCardProps) {
  const twoColumns = tracks.length > ONE_COLUMN_MAX
  return (
    <div
      ref={ref}
      className="relative overflow-hidden bg-night font-sans text-paper"
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        // Halo de scène en haut à droite (maquette 09), à 22 % du rouge Signal au plus fort.
        backgroundImage:
          'radial-gradient(circle 760px at 960px 330px, rgb(255 77 61 / 0.22), rgb(255 77 61 / 0.08) 55%, transparent)',
      }}
    >
      <p className="absolute top-[72px] left-[72px] text-[28px] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
        {t.card.eyebrow}
      </p>
      <p className="absolute top-[128px] left-[72px] font-display leading-[0.8] font-black uppercase">
        <span className="block text-[76px]">{t.card.title}</span>
        <span
          className="block pt-[14px] whitespace-nowrap"
          style={{ fontSize: nicknameFontSize(nickname) }}
        >
          {nickname}
        </span>
      </p>

      <div className="paper absolute top-[404px] left-[86px] w-[896px] rotate-[1deg] px-[46px] pt-[44px] pb-[46px]">
        <Tape
          variant={0}
          className="absolute -top-[22px] left-[52px] h-[54px] w-[154px] rotate-[5deg]"
        />
        <Tape
          variant={1}
          className="absolute -top-[34px] right-[110px] h-[52px] w-[152px] -rotate-3"
        />
        <ol
          className={cx(
            twoColumns
              ? 'grid grid-flow-col grid-cols-2 grid-rows-10 gap-x-[36px]'
              : 'flex flex-col',
          )}
        >
          {tracks.map((track, i) => (
            <li
              key={`${i}-${track.title}`}
              className={cx(
                'grid items-baseline',
                twoColumns ? 'h-[44px] grid-cols-[48px_1fr]' : 'h-[48px] grid-cols-[56px_1fr]',
              )}
            >
              <span
                className={cx(
                  'font-display leading-none font-black text-signal-ink',
                  twoColumns ? 'text-[32px]' : 'text-[38px]',
                )}
              >
                {pad(i + 1)}
              </span>
              {/* Titre en capitales et « feat. » en bas de casse, tous deux en demi-gras (maquette 09). */}
              <span
                className={cx(
                  'truncate leading-none font-semibold',
                  twoColumns ? 'text-[24px]' : 'text-[28px]',
                )}
              >
                <span className="uppercase">{track.title}</span>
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
          <div className="mt-[12px] border-t border-ink/40 pt-[14px]">
            <p className="text-[21px] leading-none font-semibold tracking-[0.08em] text-signal-ink uppercase">
              {t.playlist.castingLabel}
            </p>
            <p className="mt-[20px] font-display text-[44px] leading-[1.05] font-black uppercase">
              {guests.join(' · ')}
            </p>
          </div>
        )}
      </div>

      <p className="absolute top-[1214px] left-[72px] text-[28px] leading-none font-semibold">
        {t.card.compose} {link}
      </p>
      <p className="absolute top-[1262px] left-[72px] w-[936px] text-[22px] leading-[1.32] text-muted">
        {t.independence}
      </p>
    </div>
  )
}
