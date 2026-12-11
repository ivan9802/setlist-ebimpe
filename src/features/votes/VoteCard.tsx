// Cartes d'un vote (ADR-015, ADR-020) : deux modèles génériques, personnelle (mes choix, 6 au plus)
// ou collective (résultats, 6 premiers), pour un duel, une chanson d'entrée ou une question. Trois
// formats : carte 1 080 × 1 350, story 1 080 × 1 920 et carré 1 080 × 1 080 (DEF-20). Rendues hors
// écran à leur taille réelle puis exportées en PNG (renderPng). 100 % typographiques : guests en
// monogrammes (UC-14). La carte personnelle peut porter un pseudo saisi par le fan, affiché
// seulement (ADR-020, DEF-27) ; la carte collective n'en porte jamais et n'existe qu'au-dessus du seuil.
import type { Ref } from 'react'
import type { VoteChallengeKind } from '../../../shared/api-types.ts'
import { guestMonogram } from '../../components/guests/GuestCard.tsx'
import { Tape } from '../../components/ui/Tape.tsx'
import { CARD_HEIGHT, CARD_WIDTH, STORY_HEIGHT, STORY_OFFSET } from '../share/ShareCard.tsx'
import { cx } from '../../lib/cx.ts'
import { formatDate, formatNumber, formatPercent, formatTime } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'

const c = t.voteCard
const MARGIN = 72
const INNER = CARD_WIDTH - 2 * MARGIN
/** Sur la carte collective, les 6 premiers ; la suite est résumée. Idem pour mes choix. */
export const RESULTS_SHOWN = 6
export const CHOICES_SHOWN = 6
/** Le carré est la carte réduite à 80 % : 1 350 × 0,8 = 1 080. */
export const SQUARE_SIZE = 1080
const SQUARE_SCALE = SQUARE_SIZE / CARD_HEIGHT
/** Haut de la feuille de papier ; plus bas quand la question est rappelée, pour que l'adhésif ne la cache pas. */
const paperTop = (p: Common) => (p.kind === 'poll' && p.question ? 430 : 400)

export type VoteCardFormat = 'card' | 'story' | 'square'

export type VoteResultLine = { optionId: number; label: string; responses: number; percent: number }

type Common = {
  ref?: Ref<HTMLDivElement>
  format: VoteCardFormat
  kind: VoteChallengeKind
  title: string
  /** La question posée (consigne du défi), rappelée sous le titre d'une question des Ultras. */
  question?: string | undefined
  /** Réponses tirées des guests : la carte dit « souhaits de fans » (RG-GST-05). */
  guests?: boolean | undefined
  /** Plusieurs réponses possibles : la somme des pourcentages dépasse 100 (DEF-18). */
  multiple?: boolean | undefined
  /** Lien court sans « https:// ». */
  link: string
}

export type VoteCardProps = Common &
  (
    | {
        variant: 'personal'
        /** Dans l'ordre du fan. */
        choices: readonly string[]
        /** Duel : l'autre guest. */
        other?: string | null
        /** Pseudo saisi après le vote, déjà validé ; absent ou vide : carte sans pseudo (DEF-27). */
        nickname?: string | null
      }
    | { variant: 'results'; results: VoteResultLine[]; participations: number; computedAt: string }
  )

/** Taille de police pour qu'un texte tienne sur une ligne de `width` px. */
export function fitFontSize(text: string, max: number, width = INNER, charEm = 0.56): number {
  const length = Math.max([...text].length, 1)
  return Math.min(max, Math.floor(width / (charEm * length)))
}

/** Plus de réponses d'abord ; à égalité, l'ordre de l'admin (la base trie par position). */
export function rankResults<T extends { responses: number }>(lines: readonly T[]): T[] {
  return lines
    .map((line, i) => ({ line, i }))
    .sort((x, y) => y.line.responses - x.line.responses || x.i - y.i)
    .map((x) => x.line)
}

const halo = (top: number) =>
  `radial-gradient(circle 760px at 960px ${330 + top}px, rgb(255 77 61 / 0.22), rgb(255 77 61 / 0.08) 55%, transparent)`

export function VoteCard(props: VoteCardProps) {
  const { ref, format } = props
  const story = format === 'story'
  const square = format === 'square'
  const top = story ? STORY_OFFSET : 0
  return (
    <div
      ref={ref}
      data-format={format}
      className="relative overflow-hidden bg-night font-sans text-paper"
      style={{
        width: CARD_WIDTH,
        height: story ? STORY_HEIGHT : square ? SQUARE_SIZE : CARD_HEIGHT,
        backgroundImage: halo(top),
      }}
    >
      <div
        className="absolute left-0"
        style={{
          top,
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          // Carré : la même mise en page, réduite et centrée.
          ...(square ? { transform: `scale(${SQUARE_SCALE})`, transformOrigin: 'top center' } : {}),
        }}
      >
        <Header {...props} />
        {props.variant === 'personal' ? <Personal {...props} /> : <Results {...props} />}
        <Footer {...props} />
      </div>
    </div>
  )
}

function Header({ kind, title, question }: Common) {
  return (
    <>
      <p className="absolute top-[72px] left-[72px] text-[28px] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
        {t.card.eyebrow}
      </p>
      <p className="absolute top-[118px] left-[72px] text-[30px] leading-none font-semibold tracking-[0.06em] uppercase">
        {t.vote.kind[kind]}
      </p>
      <p
        className="absolute top-[168px] left-[72px] line-clamp-2 font-display leading-[0.92] font-black uppercase"
        style={{ width: INNER, fontSize: fitFontSize(title, 84, INNER * 2, 0.5) }}
      >
        {title}
      </p>
      {kind === 'poll' && question && (
        <p
          className="absolute top-[340px] left-[72px] truncate text-[26px] leading-none text-paper/80"
          style={{ width: INNER }}
        >
          {question}
        </p>
      )}
    </>
  )
}

/** En-tête de la feuille : « Mon choix », ou « Les choix de » suivi du pseudo en grand. */
function PaperLabel({ label, nickname }: { label: string; nickname: string | null }) {
  const labelClass =
    'text-[24px] leading-none font-semibold tracking-[0.08em] text-signal-ink uppercase'
  if (!nickname) return <p className={labelClass}>{label}</p>
  return (
    <>
      <p className={labelClass}>{c.choicesOf}</p>
      <p
        data-part="nickname"
        className="mt-[10px] font-display leading-[0.9] font-black whitespace-nowrap uppercase"
        style={{ fontSize: fitFontSize(nickname, NICKNAME_MAX_PX, 784) }}
      >
        {nickname}
      </p>
    </>
  )
}

/** Le pseudo, au plus grand : 72 px (24 caractères : environ 58 px, sur une ligne). */
export const NICKNAME_MAX_PX = 72

function Personal(
  props: Common & {
    choices: readonly string[]
    other?: string | null | undefined
    nickname?: string | null | undefined
  },
) {
  const { kind, choices, other } = props
  const nickname = props.nickname || null
  const top = paperTop(props)
  if (choices.length > 1) return <PersonalList choices={choices} top={top} nickname={nickname} />
  const choice = choices[0] ?? ''
  const duel = kind === 'guest_duel'
  return (
    <div
      data-part="paper"
      className="paper absolute left-[86px] w-[896px] rotate-[1deg] px-[56px] pt-[52px] pb-[56px] text-ink"
      style={{ top }}
    >
      <Tape
        variant={0}
        className="absolute -top-[22px] left-[52px] h-[54px] w-[154px] rotate-[5deg]"
      />
      <PaperLabel
        label={kind === 'entrance_song' ? c.myEntrance : c.myChoice}
        nickname={nickname}
      />
      {duel && (
        <p
          aria-hidden="true"
          className="mt-[28px] font-display text-[220px] leading-[0.8] font-black text-signal-ink"
        >
          {guestMonogram(choice)}
        </p>
      )}
      <p
        className="mt-[28px] font-display leading-[0.95] font-black whitespace-nowrap uppercase"
        style={{ fontSize: fitFontSize(choice, duel ? 96 : 110, 784) }}
      >
        {choice}
      </p>
      {duel && other && (
        <p className="mt-[20px] truncate text-[30px] leading-none font-semibold uppercase">
          {c.versus(other)}
        </p>
      )}
    </div>
  )
}

/** Plusieurs choix : la liste, 6 au plus, dans l'ordre du fan. Avec un pseudo, plus serrée. */
function PersonalList({
  choices,
  top,
  nickname,
}: {
  choices: readonly string[]
  top: number
  nickname: string | null
}) {
  const shown = choices.slice(0, CHOICES_SHOWN)
  const rest = choices.length - shown.length
  return (
    <div
      data-part="paper"
      className="paper absolute left-[86px] w-[896px] rotate-[1deg] px-[56px] pt-[52px] pb-[56px] text-ink"
      style={{ top }}
    >
      <Tape
        variant={0}
        className="absolute -top-[22px] left-[52px] h-[54px] w-[154px] rotate-[5deg]"
      />
      <PaperLabel label={c.myChoices} nickname={nickname} />
      <ol
        className={cx('flex flex-col', nickname ? 'mt-[20px] gap-[10px]' : 'mt-[24px] gap-[14px]')}
      >
        {shown.map((label, i) => (
          <li key={label} className="flex items-baseline gap-[20px]">
            <span className="w-[44px] shrink-0 font-display text-[40px] leading-none font-black text-signal-ink">
              {i + 1}
            </span>
            <span
              className="min-w-0 truncate font-display leading-[1.05] font-black uppercase"
              style={{ fontSize: fitFontSize(label, 60, 720) }}
            >
              {label}
            </span>
          </li>
        ))}
      </ol>
      {rest > 0 && (
        <p className="mt-[18px] text-[28px] leading-none font-semibold">{c.others(rest)}</p>
      )}
    </div>
  )
}

function Results({
  kind,
  multiple,
  results,
  participations,
  computedAt,
}: Common & { results: VoteResultLine[]; participations: number; computedAt: string }) {
  const ranked = rankResults(results)
  const shown = kind === 'guest_duel' ? ranked.slice(0, 2) : ranked.slice(0, RESULTS_SHOWN)
  const rest = ranked.length - shown.length
  const max = Math.max(...shown.map((r) => r.percent), 1)
  return (
    <div className="absolute top-[400px] left-[72px]" style={{ width: INNER }}>
      <p className="text-[26px] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
        {c.results}
      </p>
      <ol className="mt-[28px] flex flex-col gap-[22px]">
        {shown.map((line, i) => (
          <li key={line.optionId} className="grid grid-cols-[1fr_auto] items-baseline gap-x-[24px]">
            <span className="flex min-w-0 items-baseline gap-[18px]">
              {kind === 'guest_duel' && (
                <span
                  aria-hidden="true"
                  className="font-display text-[64px] leading-none font-black text-tape"
                >
                  {guestMonogram(line.label)}
                </span>
              )}
              <span
                className={cx(
                  'truncate leading-none font-black uppercase',
                  i === 0 ? 'font-display text-[52px]' : 'font-display text-[40px]',
                )}
              >
                {line.label}
              </span>
            </span>
            <span
              className={cx(
                'font-display leading-none font-black',
                i === 0 ? 'text-[64px] text-signal' : 'text-[46px]',
              )}
            >
              {formatPercent(line.percent)}
            </span>
            <span
              aria-hidden="true"
              className={cx(
                'col-span-2 mt-[10px] block h-[12px]',
                i === 0 ? 'bg-signal' : 'bg-paper/60',
              )}
              style={{ width: `${Math.max((line.percent / max) * 100, 2)}%` }}
            />
          </li>
        ))}
      </ol>
      {rest > 0 && (
        <p className="mt-[22px] text-[28px] leading-none font-semibold">{c.others(rest)}</p>
      )}
      <p className="mt-[34px] text-[30px] leading-none font-semibold uppercase">
        {c.participations(formatNumber(participations), participations)}
      </p>
      <p className="mt-[12px] text-[24px] leading-none text-muted">
        {c.computedAt(formatDate(computedAt), formatTime(computedAt))}
        {multiple && ` · ${c.multiple}`}
      </p>
    </div>
  )
}

function Footer(props: VoteCardProps) {
  const wish = props.kind === 'guest_duel' || props.guests ? c.duelWish : c.entranceWish
  return (
    <>
      <p
        data-part="footer"
        className="absolute left-[72px] w-[936px] text-[24px] leading-tight text-paper/80"
        style={{ top: CARD_HEIGHT - 190 }}
      >
        {wish} {c.note}
      </p>
      <p
        className="absolute left-[72px] text-[30px] leading-none font-semibold"
        style={{ top: CARD_HEIGHT - 118 }}
      >
        {props.variant === 'personal' ? c.voteToo : c.seeResults}{' '}
        <span className="text-signal">{props.link}</span>
      </p>
      <p
        className="absolute left-[72px] text-[20px] leading-none text-muted"
        style={{ top: CARD_HEIGHT - 66 }}
      >
        {t.independenceShort}
      </p>
    </>
  )
}
