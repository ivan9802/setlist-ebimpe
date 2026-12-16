// Carte de partage 1 080 × 1 350 (maquette 09, RG-PAR-01, RG-PAR-04, RG-JUR-01) : nom de la
// campagne, pseudo, titres numérotés, guests dans un bloc à part, lien court, mention
// d'indépendance. 100 % typographique : aucun visuel non autorisé.
// Elle est rendue hors écran à sa taille réelle, en pixels CSS, puis exportée en PNG
// (renderPng) : les tailles sont donc en px, indépendantes du réglage de police du téléphone.
// Jusqu'à 10 titres sur 1 colonne, au-delà sur 2 colonnes (décision des maquettes, n° 3).
// DEF-33 : tous les titres choisis y figurent, featuring compris, sans « … » ni « + N autres ».
// Les rangées se resserrent selon le nombre de titres (20, 30, 40), un titre long passe sur deux
// lignes, et si la feuille déborde encore sur le pied de carte, le texte descend d'un cran
// (useFitDown) jusqu'à ce que tout tienne.
import { useRef, type Ref } from 'react'
import { MAX_GUESTS } from '../../../shared/constants.ts'
import { cx } from '../../lib/cx.ts'
import { cardHalo, pad2, PaperSheet } from './CardPaper.tsx'
import { useFitDown } from './useFitDown.ts'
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
/**
 * DEF-33 : au-delà de 30 titres (plafond de DEF-29), la carte ne tient plus lisiblement en 1 350 px
 * de haut : elle passe au format vertical 1 080 × 1 920, et la story reprend la même image.
 */
export const TALL_FROM = 31
export const cardHeightFor = (tracks: number) => (tracks >= TALL_FROM ? STORY_HEIGHT : CARD_HEIGHT)
/** Au-delà, la feuille passe sur 2 colonnes. */
export const ONE_COLUMN_MAX = 10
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

const pad = pad2
const halo = cardHalo

/** Jusqu'à 10 titres : maquette 09. De 11 à 20 : maquette 18 (2 colonnes, sans halo). */
const hasHalo = (tracks: CardTrack[]) => tracks.length <= ONE_COLUMN_MAX

/** Tailles de départ selon le nombre de titres ; chaque cran de useFitDown les réduit. */
function trackSizes(count: number, manyGuests: boolean, step: number) {
  const [font, row] =
    count <= ONE_COLUMN_MAX
      ? [28, 48]
      : count <= 20
        ? [25, manyGuests ? 56 : 64]
        : count < TALL_FROM
          ? // De 21 à 30 titres : départ large, useFitDown resserre selon la longueur des titres.
            [27, 50]
          : // Carte haute (1 920 px) : la place permet un corps plus grand.
            [28, 54]
  const trackFont = Math.max(TRACK_MIN_PX, font - step)
  return {
    trackFont,
    row: Math.max(Math.ceil(trackFont * 1.25), row - 3 * step),
    guestFont: Math.max(GUEST_MIN_PX, (manyGuests ? 32 : 46) - 2 * step),
  }
}
/** Plus petit corps des titres : lisible une fois la carte affichée en plein écran sur un téléphone. */
const TRACK_MIN_PX = 16
const GUEST_MIN_PX = 24
const FIT_STEPS = 12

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
  const manyGuests = guests.length > ROOMY_GUESTS
  const titleLine = `${t.card.title} ${nickname}`
  const paperRef = useRef<HTMLDivElement>(null)
  const height = cardHeightFor(tracks.length)
  // Le pied de carte (lien) commence 198 px (2 colonnes) ou 136 px (1 colonne) avant le bas.
  const linkTop = height - (twoColumns ? 198 : 136)
  const limit = linkTop - 24
  const fitKey = `${tracks.map((track) => track.title).join('|')}#${guests.join('|')}#${challengeTitle ?? ''}`
  const step = useFitDown(paperRef, limit, FIT_STEPS, fitKey)
  const { trackFont, row, guestFont } = trackSizes(tracks.length, manyGuests, step)
  return (
    <div
      ref={ref}
      className={cx('relative overflow-hidden font-sans text-paper', !bare && 'bg-night')}
      style={{
        width: CARD_WIDTH,
        height,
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
        <p
          className="absolute top-[76px] left-[72px] leading-none font-semibold whitespace-nowrap uppercase"
          style={{ fontSize: fitFontSize(t.card.challenge(challengeTitle), 30, 936, 0.62) }}
        >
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

      <PaperSheet
        ref={paperRef}
        className={cx(
          'absolute',
          twoColumns
            ? 'top-[255px] left-[66px] w-[936px] rotate-[0.5deg] px-[46px] pt-[30px] pb-[34px]'
            : 'top-[404px] left-[86px] w-[896px] rotate-[1deg] px-[46px] pt-[44px] pb-[46px]',
        )}
      >
        <p
          data-part="counts"
          className="mb-[10px] text-right text-[18px] leading-none font-semibold tracking-[0.08em] text-signal-ink uppercase"
        >
          {t.card.counts(tracks.length, guests.length)}
        </p>
        {/* Deux colonnes indépendantes, équilibrées en hauteur : un titre sur trois lignes ne
            creuse pas de trou dans l'autre colonne. Lecture de haut en bas, colonne par colonne. */}
        <ol className={twoColumns ? 'columns-2 gap-x-0' : 'flex flex-col'}>
          {tracks.map((track, i) => (
            <li
              key={`${i}-${track.title}`}
              className={cx(
                'grid items-baseline',
                twoColumns
                  ? 'break-inside-avoid grid-cols-[64px_1fr] pr-[24px]'
                  : 'grid-cols-[56px_1fr]',
              )}
              style={{ minHeight: row }}
            >
              <span
                className={cx(
                  'font-display leading-none font-black text-signal-ink',
                  twoColumns ? 'text-[36px]' : 'text-[38px]',
                )}
                style={
                  step > 0 ? { fontSize: Math.max(24, (twoColumns ? 36 : 38) - step) } : undefined
                }
              >
                {pad(i + 1)}
              </span>
              {/* Titre en capitales et « feat. » en bas de casse (maquettes 09 et 18) ; un titre long
                  passe à la ligne au lieu d'être coupé (DEF-33). */}
              <span
                className="leading-[1.05] font-semibold [overflow-wrap:anywhere]"
                style={{ fontSize: trackFont }}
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
            {/* Tous les guests, sur autant de lignes qu'il faut (DEF-33). */}
            <p
              className="mt-[16px] font-display leading-[1.05] font-black uppercase [overflow-wrap:anywhere]"
              style={{ fontSize: twoColumns || manyGuests ? guestFont : 44 - 2 * step }}
            >
              {guests.join(' · ')}
            </p>
          </div>
        )}
      </PaperSheet>

      <p
        className="absolute left-[72px] text-[28px] leading-none font-semibold"
        style={{ top: linkTop }}
      >
        {t.card.compose} {link}
      </p>
      <p
        className="absolute left-[72px] w-[936px] text-[22px] leading-[1.32] text-muted"
        style={{ top: linkTop + 48 }}
      >
        {t.independence}
      </p>
    </div>
  )
}

/** Corps qui fait tenir `text` sur une ligne de `width` px, `max` au plus (capitales ≈ charEm em). */
export function fitFontSize(
  text: string,
  max: number,
  width = CARD_WIDTH - 2 * MARGIN,
  charEm = CHAR_EM,
): number {
  const length = Math.max([...text].length, 1)
  return Math.min(max, Math.floor(width / (charEm * length)))
}

/** Story 1 080 × 1 920 : la carte telle quelle, centrée sur le même fond de scène. */
export function StoryCard({ ref, ...card }: ShareCardProps) {
  // Carte déjà au format vertical (plus de 30 titres) : la story est la même image.
  if (cardHeightFor(card.tracks.length) === STORY_HEIGHT)
    return <ShareCard {...card} {...(ref ? { ref } : {})} />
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

/** Bas de la feuille du casting : au-dessus de l'appel « Et toi… » et du pied de story. */
const CASTING_PAPER_LIMIT = STORY_HEIGHT - STORY_OFFSET - 300

/**
 * Story « Mon casting » 1 080 × 1 920 (sprint G4, refonte des cartes) : une affiche personnelle
 * dans le langage de la set-list. Pseudo en très grand, feuille crème scotchée, guests numérotés
 * dans l'ordre du fan, le premier mis en avant. Jamais de portrait : l'image circule sans contrôle
 * (UC-14). Rien n'est coupé : un nom long passe à la ligne et la liste se resserre (useFitDown).
 * Le texte utile reste à 285 px du haut et du bas, hors de l'en-tête et de la barre de réponse des
 * stories. Rappel du souhait sur l'image même (RG-GST-05).
 */
export function CastingStoryCard({
  ref,
  nickname,
  guests,
  link,
  challengeTitle = null,
}: Pick<ShareCardProps, 'ref' | 'nickname' | 'guests' | 'link' | 'challengeTitle'>) {
  const top = STORY_OFFSET
  const shown = guests.slice(0, MAX_GUESTS)
  const compact = shown.length > ROOMY_GUESTS
  const paperRef = useRef<HTMLDivElement>(null)
  const step = useFitDown(
    paperRef,
    CASTING_PAPER_LIMIT,
    FIT_STEPS,
    `${shown.join('|')}#${challengeTitle ?? ''}`,
  )
  const k = Math.max(0.55, 1 - 0.06 * step)
  const nameMax = compact ? 64 : 96
  const numberPx = Math.round((compact ? 44 : 64) * k)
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
          className="absolute left-[72px] leading-none font-semibold whitespace-nowrap uppercase"
          style={{
            top: top + 44,
            fontSize: fitFontSize(t.card.challenge(challengeTitle), 30, 936, 0.62),
          }}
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
          data-part="nickname"
          className="block pt-[14px] whitespace-nowrap"
          style={{ fontSize: nicknameFontSize(nickname) }}
        >
          {nickname}
        </span>
      </p>

      <PaperSheet
        ref={paperRef}
        className="absolute left-[78px] w-[912px] -rotate-[1deg] px-[52px] pt-[48px] pb-[40px]"
        style={{ top: top + 360 }}
      >
        <ol className="flex flex-col" style={{ gap: Math.round((compact ? 10 : 22) * k) }}>
          {shown.map((name, i) => (
            <li
              key={`${i}-${name}`}
              className="grid grid-cols-[auto_1fr] items-center"
              style={{ columnGap: Math.round((compact ? 24 : 32) * k) }}
            >
              <span
                className={cx(
                  'grid place-items-center font-display leading-none font-black',
                  // Le premier choix, sur fond rouge : la tête d'affiche du fan.
                  i === 0 ? 'bg-signal text-paper' : 'text-signal-ink',
                )}
                style={{
                  fontSize: numberPx,
                  width: Math.round(numberPx * 1.5),
                  height: Math.round(numberPx * 1.25),
                }}
              >
                {pad(i + 1)}
              </span>
              <span
                className="font-display leading-[0.95] font-black uppercase [overflow-wrap:anywhere]"
                style={{
                  fontSize: Math.round(
                    Math.max(
                      compact ? 42 : 56,
                      fitFontSize(name, i === 0 ? nameMax * 1.1 : nameMax, 640),
                    ) * k,
                  ),
                }}
              >
                {name}
              </span>
            </li>
          ))}
        </ol>
        <p
          data-part="counts"
          className="mt-[28px] border-t-2 border-ink pt-[16px] text-[24px] leading-none font-semibold tracking-[0.08em] text-signal-ink uppercase"
        >
          {t.card.castingCount(shown.length)}
        </p>
      </PaperSheet>

      <p
        data-part="cta"
        className="absolute left-[72px] w-[936px] font-display text-[56px] leading-[0.95] font-black text-signal uppercase"
        style={{ top: STORY_HEIGHT - STORY_OFFSET - 270 }}
      >
        {t.card.castingCta}
      </p>
      <p
        className="absolute left-[72px] w-[936px] text-[26px] leading-[1.25] font-semibold"
        style={{ top: STORY_HEIGHT - STORY_OFFSET - 166 }}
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
