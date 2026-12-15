// Carte de partage 1 080 × 1 350 (maquette 09, RG-PAR-01, RG-PAR-04, RG-JUR-01) : nom de la
// campagne, pseudo, titres numérotés, guests dans un bloc à part, lien court, mention
// d'indépendance. 100 % typographique : aucun visuel non autorisé.
// Elle est rendue hors écran à sa taille réelle, en pixels CSS, puis exportée en PNG
// (renderPng) : les tailles sont donc en px, indépendantes du réglage de police du téléphone.
// Jusqu'à 10 titres sur 1 colonne, au-delà sur 2 colonnes (décision des maquettes, n° 3).
// DEF-29 : au-delà de 20 titres, les 20 premiers puis « + N autres titres » ; au-delà de 5 guests,
// les noms sur 3 lignes plus petites, et les rangées de titres se resserrent pour faire la place.
import type { Ref } from 'react'
import { guestMonogram } from '../../components/guests/GuestCard.tsx'
import { Tape } from '../../components/ui/Tape.tsx'
import { MAX_GUESTS } from '../../../shared/constants.ts'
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
/** Titres écrits sur la carte : 2 colonnes de 10. */
export const CARD_TRACKS_MAX = 20
/** Jusqu'à 5 guests, leurs noms tiennent sur 2 lignes en grand (maquette 18). */
const ROOMY_GUESTS = 5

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
  const shown = tracks.slice(0, CARD_TRACKS_MAX)
  const hidden = tracks.length - shown.length
  const manyGuests = guests.length > ROOMY_GUESTS
  const compact = twoColumns && (hidden > 0 || manyGuests)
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
          {shown.map((track, i) => (
            <li
              key={`${i}-${track.title}`}
              className={cx(
                'grid items-baseline',
                twoColumns
                  ? cx('grid-cols-[64px_1fr] pr-[24px]', compact ? 'h-[56px]' : 'h-[64px]')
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
        {hidden > 0 && (
          <p className="mt-[10px] text-[26px] leading-none font-semibold text-signal-ink">
            {t.confirmation.moreTracks(hidden)}
          </p>
        )}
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
            {/* 5 guests tiennent sur 2 lignes (maquette 18) ; 10 sur 3 lignes plus petites (DEF-29). */}
            <p
              className={cx(
                'mt-[20px] font-display leading-[1.05] font-black uppercase',
                manyGuests
                  ? 'line-clamp-3 text-[32px]'
                  : cx('line-clamp-2', twoColumns ? 'text-[46px]' : 'text-[44px]'),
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

/** Jusqu'à 5 guests, une rangée de 160 px ; jusqu'à 10 (MAX_GUESTS), une rangée de 80 px. */
const CASTING_ROW = 160
const CASTING_ROW_COMPACT = 80

/**
 * Story « Mon casting » 1 080 × 1 920 (sprint G4) : le casting seul, pour un statut WhatsApp.
 * Monogrammes typographiques, jamais de portrait : l'image circule sans contrôle, et seuls des
 * visuels autorisés peuvent sortir (UC-14). Le texte utile reste entre 285 px du haut et du bas,
 * hors de l'en-tête et de la barre de réponse des stories. Rappel du souhait sur l'image même
 * (RG-GST-05).
 */
export function CastingStoryCard({
  ref,
  nickname,
  guests,
  link,
  challengeTitle = null,
}: Pick<ShareCardProps, 'ref' | 'nickname' | 'guests' | 'link' | 'challengeTitle'>) {
  const top = STORY_OFFSET
  const compact = guests.length > ROOMY_GUESTS
  return (
    <div
      ref={ref}
      className="relative overflow-hidden bg-night font-sans text-paper"
      style={{ width: CARD_WIDTH, height: STORY_HEIGHT, backgroundImage: halo(STORY_OFFSET) }}
    >
      <p
        className="absolute left-[72px] text-[28px] leading-none font-semibold tracking-[0.08em] text-signal uppercase"
        style={{ top }}
      >
        {t.card.eyebrow}
      </p>
      {challengeTitle && (
        <p
          className="absolute left-[72px] w-[936px] truncate text-[30px] leading-none font-semibold uppercase"
          style={{ top: top + 44 }}
        >
          {t.card.challenge(challengeTitle)}
        </p>
      )}
      <p
        className="absolute left-[72px] font-display leading-[0.8] font-black uppercase"
        style={{ top: top + 104 }}
      >
        <span className="block text-[76px]">{t.card.castingTitle}</span>
        <span
          className="block pt-[14px] whitespace-nowrap"
          style={{ fontSize: nicknameFontSize(nickname) }}
        >
          {nickname}
        </span>
      </p>

      <ol className="absolute left-[72px] w-[936px]" style={{ top: top + 340 }}>
        {guests.slice(0, MAX_GUESTS).map((name, i) => (
          <li
            key={`${i}-${name}`}
            className={cx(
              'grid items-center',
              compact ? 'grid-cols-[64px_1fr] gap-[28px]' : 'grid-cols-[136px_1fr] gap-[36px]',
            )}
            style={{ height: compact ? CASTING_ROW_COMPACT : CASTING_ROW }}
          >
            <span
              className={cx(
                'grid place-items-center rounded-[10px] font-display leading-none font-black',
                compact ? 'size-[64px] text-[36px]' : 'size-[136px] text-[76px]',
                i === 0 ? 'bg-signal text-night' : 'bg-stage text-paper',
              )}
            >
              {guestMonogram(name)}
            </span>
            <span
              className={cx(
                'truncate font-display leading-none font-black uppercase',
                compact ? 'text-[44px]' : 'text-[64px]',
              )}
            >
              {name}
            </span>
          </li>
        ))}
      </ol>

      <p
        className="absolute left-[72px] w-[936px] text-[30px] leading-[1.25] font-semibold"
        style={{ top: STORY_HEIGHT - STORY_OFFSET - 190 }}
      >
        {t.card.castingWish}
      </p>
      <p
        className="absolute left-[72px] text-[28px] leading-none font-semibold"
        style={{ top: STORY_HEIGHT - STORY_OFFSET - 110 }}
      >
        {t.card.compose} {link}
      </p>
      <p
        className="absolute left-[72px] w-[936px] text-[22px] leading-[1.32] text-muted"
        style={{ top: STORY_HEIGHT - STORY_OFFSET - 64 }}
      >
        {t.independence}
      </p>
    </div>
  )
}
