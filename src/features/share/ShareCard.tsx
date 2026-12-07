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
/** Format story (statut WhatsApp, Instagram) : 9:16, la carte centrée. */
export const STORY_HEIGHT = 1920
/**
 * Marge au-dessus et au-dessous de la carte dans la story (285 px) : c'est à peu près la place
 * que prennent l'en-tête et la barre de réponse des stories, qui ne masquent donc rien.
 */
export const STORY_OFFSET = (STORY_HEIGHT - CARD_HEIGHT) / 2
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
  /** Sans fond ni halo : le cadre de la story les porte, sans raccord visible. */
  bare?: boolean
  /** Défi auquel la set-list répond (ADR-010) : une ligne sous celle de la campagne. */
  challengeTitle?: string | null | undefined
}

const MARGIN = 72
const NICKNAME_MAX_PX = 150
const TITLE_LINE_MAX_PX = 84
/** Largeur moyenne d'une capitale de Big Shoulders Display 900, avec une marge de sécurité. */
const CHAR_EM = 0.56
/** Avec les espaces de « La set-list de », la ligne de titre est un peu plus étroite. */
const TITLE_LINE_CHAR_EM = 0.46

/** Le pseudo tient sur une ligne : de 150 px (« ULTRA_225 ») à environ 70 px (24 caractères). */
export function nicknameFontSize(nickname: string): number {
  const length = Math.max([...nickname].length, 1)
  return Math.min(NICKNAME_MAX_PX, Math.floor((CARD_WIDTH - 2 * MARGIN) / (CHAR_EM * length)))
}

/** Maquette 18 : « La set-list de {pseudo} » sur une seule ligne, 84 px au plus. */
export function titleLineFontSize(title: string): number {
  const length = Math.max([...title].length, 1)
  return Math.min(
    TITLE_LINE_MAX_PX,
    Math.floor((CARD_WIDTH - 2 * MARGIN) / (TITLE_LINE_CHAR_EM * length)),
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Halo de scène en haut à droite (maquette 09), à 22 % du rouge Signal au plus fort. */
const halo = (top: number) =>
  `radial-gradient(circle 760px at 960px ${330 + top}px, rgb(255 77 61 / 0.22), rgb(255 77 61 / 0.08) 55%, transparent)`

/** Jusqu'à 10 titres : maquette 09. De 11 à 20 : maquette 18 (2 colonnes, sans halo). */
const hasHalo = (tracks: CardTrack[]) => tracks.length <= ONE_COLUMN_MAX

export function ShareCard({
  ref,
  nickname,
  tracks,
  guests,
  link,
  bare = false,
  challengeTitle = null,
}: ShareCardProps) {
  const twoColumns = !hasHalo(tracks)
  const titleLine = `${t.card.title} ${nickname}`
  return (
    <div
      ref={ref}
      className={cx('relative overflow-hidden font-sans text-paper', !bare && 'bg-night')}
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        ...(twoColumns || bare ? {} : { backgroundImage: halo(0) }),
      }}
    >
      <p
        className={cx(
          'absolute left-[72px] text-[28px] leading-none font-semibold tracking-[0.08em] text-signal uppercase',
          challengeTitle ? 'top-[36px]' : 'top-[72px]',
        )}
      >
        {t.card.eyebrow}
      </p>
      {/* Avec un défi, la ligne de campagne remonte et le titre du défi prend sa place (maquette 23). */}
      {challengeTitle && (
        <p className="absolute top-[76px] left-[72px] w-[936px] truncate text-[30px] leading-none font-semibold uppercase">
          {t.card.challenge(challengeTitle)}
        </p>
      )}
      {twoColumns ? (
        <p
          className={cx(
            'absolute left-[72px] font-display leading-none font-black whitespace-nowrap uppercase',
            challengeTitle ? 'top-[122px]' : 'top-[112px]',
          )}
          style={{ fontSize: titleLineFontSize(titleLine) }}
        >
          {titleLine}
        </p>
      ) : (
        <p className="absolute top-[128px] left-[72px] font-display leading-[0.8] font-black uppercase">
          <span className="block text-[76px]">{t.card.title}</span>
          <span
            className="block pt-[14px] whitespace-nowrap"
            style={{ fontSize: nicknameFontSize(nickname) }}
          >
            {nickname}
          </span>
        </p>
      )}

      <div
        className={cx(
          'paper absolute',
          twoColumns
            ? 'top-[255px] left-[66px] w-[936px] rotate-[0.5deg] px-[46px] pt-[38px] pb-[40px]'
            : 'top-[404px] left-[86px] w-[896px] rotate-[1deg] px-[46px] pt-[44px] pb-[46px]',
        )}
      >
        <Tape
          variant={0}
          className="absolute -top-[22px] left-[52px] h-[54px] w-[154px] rotate-[5deg]"
        />
        <Tape
          variant={1}
          className="absolute -top-[34px] right-[110px] h-[52px] w-[152px] -rotate-3"
        />
        <ol
          className={twoColumns ? 'grid grid-flow-col grid-cols-2 grid-rows-10' : 'flex flex-col'}
        >
          {tracks.map((track, i) => (
            <li
              key={`${i}-${track.title}`}
              className={cx(
                'grid items-baseline',
                twoColumns
                  ? 'h-[64px] grid-cols-[64px_1fr] pr-[24px]'
                  : 'h-[48px] grid-cols-[56px_1fr]',
              )}
            >
              <span
                className={cx(
                  'font-display leading-none font-black text-signal-ink',
                  twoColumns ? 'text-[36px]' : 'text-[38px]',
                )}
              >
                {pad(i + 1)}
              </span>
              {/* Titre en capitales et « feat. » en bas de casse, tous deux en demi-gras (maquettes 09 et 18). */}
              <span
                className={cx(
                  'truncate leading-none font-semibold',
                  twoColumns ? 'text-[25px]' : 'text-[28px]',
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
            <p
              className={cx(
                'leading-none font-semibold tracking-[0.08em] text-signal-ink uppercase',
                twoColumns ? 'text-[18px]' : 'text-[21px]',
              )}
            >
              {t.playlist.castingLabel}
            </p>
            {/* Les 5 guests tiennent sur 2 lignes au plus (règle de la maquette 18). */}
            <p
              className={cx(
                'mt-[20px] line-clamp-2 font-display leading-[1.05] font-black uppercase',
                twoColumns ? 'text-[46px]' : 'text-[44px]',
              )}
            >
              {guests.join(' · ')}
            </p>
          </div>
        )}
      </div>

      <p
        className={cx(
          'absolute left-[72px] text-[28px] leading-none font-semibold',
          twoColumns ? 'top-[1152px]' : 'top-[1214px]',
        )}
      >
        {t.card.compose} {link}
      </p>
      <p
        className={cx(
          'absolute left-[72px] w-[936px] text-[22px] leading-[1.32] text-muted',
          twoColumns ? 'top-[1200px]' : 'top-[1262px]',
        )}
      >
        {t.independence}
      </p>
    </div>
  )
}

/** Story 1 080 × 1 920 : la carte telle quelle, centrée sur le même fond de scène. */
export function StoryCard({ ref, ...card }: ShareCardProps) {
  return (
    <div
      ref={ref}
      className="relative bg-night"
      style={{
        width: CARD_WIDTH,
        height: STORY_HEIGHT,
        paddingTop: STORY_OFFSET,
        ...(hasHalo(card.tracks) ? { backgroundImage: halo(STORY_OFFSET) } : {}),
      }}
    >
      <ShareCard {...card} bare />
    </div>
  )
}
