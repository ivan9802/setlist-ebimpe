// Cartes d'un vote (ADR-015, ADR-020) : deux modèles génériques, personnelle (mes choix, 6 au plus)
// ou collective (résultats, 6 premiers), pour un duel, une chanson d'entrée ou une question. Trois
// formats : carte 1 080 × 1 350, story 1 080 × 1 920 et carré 1 080 × 1 080 (DEF-20). Rendues hors
// écran à leur taille réelle puis exportées en PNG (renderPng). 100 % typographiques : guests en
// monogrammes (UC-14). La carte personnelle peut porter un pseudo saisi par le fan, affiché
// seulement (ADR-020, DEF-27) ; la carte collective n'en porte jamais et n'existe qu'au-dessus du seuil.
import { Fragment, useRef, type Ref } from 'react'
import type { VoteChallengeKind } from '../../../shared/api-types.ts'
import { guestMonogram } from '../../components/guests/GuestCard.tsx'
import { GuestPortrait } from '../../components/guests/GuestPortrait.tsx'
import { Tape } from '../../components/ui/Tape.tsx'
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  fitFontSize,
  STORY_HEIGHT,
  STORY_OFFSET,
} from '../share/ShareCard.tsx'
import { useFitDown } from '../share/useFitDown.ts'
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

/** Une option du défi telle que la carte la présente. */
export type VoteCardOption = {
  label: string
  /** Réponse tirée des guests : portrait ou monogramme. */
  guest?: boolean | undefined
  /** Portrait validé pour les images partagées (DEF-34) ; absent : monogramme. */
  image?: string | null | undefined
}

type PersonalProps = {
  /** Dans l'ordre du fan. */
  choices: readonly string[]
  /** Toutes les options du défi, dans l'ordre de l'admin ; absentes : mes choix seuls. */
  options?: readonly VoteCardOption[] | undefined
  /** Période du défi, rappelée sous son type. */
  period?: { startsAt: string; endsAt: string } | null | undefined
  /** Pseudo saisi après le vote, déjà validé ; absent ou vide : carte sans pseudo (DEF-27). */
  nickname?: string | null | undefined
}

export type VoteCardProps = Common &
  (
    | ({ variant: 'personal' } & PersonalProps)
    | { variant: 'results'; results: VoteResultLine[]; participations: number; computedAt: string }
  )

export { fitFontSize }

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
        {props.variant === 'personal' ? (
          <Personal {...props} />
        ) : (
          <>
            <Header {...props} />
            <Results {...props} />
          </>
        )}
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
/** Jusqu'à 6 options, toutes sont présentées, mon choix mis en évidence ; au-delà, mes choix seuls. */
export const OPTIONS_SHOWN = 6
/** Bas du contenu : au-dessus de l'appel à voter et du pied de carte. */
const BODY_LIMIT = CARD_HEIGHT - 290

/**
 * Carte personnelle (mission cartes, DEF-33, DEF-34) : compréhensible sans le message qui
 * l'accompagne. Campagne, type et période du défi, titre, question complète, options proposées
 * (portraits validés ou monogrammes), choix de l'Ultra signalé « Mon choix », pseudo s'il en a
 * saisi un. Rien n'est coupé : le texte se resserre (useFitDown) tant que le contenu déborde.
 */
function Personal(props: Common & PersonalProps) {
  const { kind, title, question, choices, period } = props
  const options = props.options ?? []
  const nickname = props.nickname || null
  const chosen = new Set(choices)
  const duel = kind === 'guest_duel' && options.length === 2
  const listAll = !duel && options.length >= 2 && options.length <= OPTIONS_SHOWN
  const bodyRef = useRef<HTMLDivElement>(null)
  const step = useFitDown(
    bodyRef,
    BODY_LIMIT,
    10,
    `${choices.join('|')}#${nickname ?? ''}#${options.map((o) => o.label).join('|')}#${question ?? ''}`,
  )
  // La liste se resserre la première ; le titre et la question gardent un corps lisible.
  const k = Math.max(0.5, 1 - 0.07 * step)
  const kh = Math.max(0.75, 1 - 0.03 * step)
  return (
    <div
      ref={bodyRef}
      data-part="body"
      className="absolute top-[72px] left-[72px] flex flex-col"
      style={{ width: INNER }}
    >
      <p className="text-[28px] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
        {t.card.eyebrow}
      </p>
      <p className="mt-[18px] text-[26px] leading-none font-semibold tracking-[0.06em] uppercase">
        {t.vote.kind[kind]}
        {period && ` · ${c.period(formatDate(period.startsAt), formatDate(period.endsAt))}`}
      </p>
      <p
        data-part="title"
        className="mt-[16px] font-display leading-[0.95] font-black uppercase [overflow-wrap:anywhere]"
        style={{ fontSize: Math.round(fitFontSize(title, 84, INNER * 2, 0.5) * kh) }}
      >
        {title}
      </p>
      {question && (
        <p
          data-part="question"
          className="mt-[14px] leading-[1.2] text-paper/85 [overflow-wrap:anywhere]"
          style={{ fontSize: Math.max(24, Math.round(30 * kh)) }}
        >
          « {question} »
        </p>
      )}
      {duel ? (
        <Duel options={options} chosen={chosen} k={k} />
      ) : listAll ? (
        <OptionList options={options} chosen={chosen} k={k} />
      ) : (
        <ChoiceList choices={choices} total={options.length} nickname={nickname} k={k} />
      )}
      {(duel || listAll) && (
        <div data-part="choice" className="mt-[28px]">
          <p className="text-[24px] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
            {nickname
              ? choices.length > 1
                ? c.choicesOf
                : c.choiceOf
              : choices.length > 1
                ? c.myChoices
                : c.myChoice}
          </p>
          {nickname && (
            <p
              data-part="nickname"
              className="mt-[8px] font-display leading-[0.95] font-black whitespace-nowrap text-signal uppercase"
              style={{ fontSize: Math.round(fitFontSize(nickname, 56, INNER) * k) }}
            >
              {nickname}
            </p>
          )}
          <p
            className="mt-[10px] font-display leading-[0.95] font-black uppercase [overflow-wrap:anywhere]"
            style={{ fontSize: Math.round(fitFontSize(choices.join(' · '), 72, INNER) * k) }}
          >
            {choices.join(' · ')}
          </p>
        </div>
      )}
    </div>
  )
}

/** Badge « Mon choix » sur l'option retenue : on ne le confond pas avec un résultat collectif. */
function ChoiceBadge({ className }: { className?: string }) {
  return (
    <span
      data-part="badge"
      className={cx(
        'rounded-control bg-signal px-[14px] py-[6px] text-[22px] leading-none font-semibold tracking-[0.08em] text-night uppercase',
        className,
      )}
    >
      {c.myChoice}
    </span>
  )
}

/** Duel : les deux guests face à face, à égalité, « VS » entre eux ; mon choix encadré. */
function Duel({
  options,
  chosen,
  k,
}: {
  options: readonly VoteCardOption[]
  chosen: Set<string>
  k: number
}) {
  const portrait = Math.round(300 * k)
  return (
    <div data-part="duel" className="mt-[40px] flex items-center justify-between">
      {options.map((option, i) => {
        const mine = chosen.has(option.label)
        return (
          <Fragment key={option.label}>
            {i === 1 && (
              <span
                className="font-display leading-none font-black text-signal"
                style={{ fontSize: Math.round(88 * k) }}
              >
                {c.vs}
              </span>
            )}
            <div
              data-mine={mine || undefined}
              className={cx(
                'relative flex w-[380px] flex-col items-center rounded-paper border-[6px] px-[16px] pt-[28px] pb-[20px]',
                mine ? 'border-signal bg-signal/10' : 'border-paper/25',
              )}
            >
              {mine && <ChoiceBadge className="absolute -top-[20px]" />}
              <GuestPortrait
                src={option.image}
                name={option.label}
                className=""
                monogramClassName="grid place-items-center rounded-paper bg-stage font-display leading-none font-black text-tape"
                style={{ width: portrait, height: portrait, fontSize: Math.round(150 * k) }}
              />
              <p
                className="mt-[16px] text-center font-display leading-[0.95] font-black uppercase [overflow-wrap:anywhere]"
                style={{ fontSize: Math.round(fitFontSize(option.label, 52, 340) * k) }}
              >
                {option.label}
              </p>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}

/** Jusqu'à 6 options : toutes, dans l'ordre de l'admin ; les miennes sur fond clair, badge à droite. */
function OptionList({
  options,
  chosen,
  k,
}: {
  options: readonly VoteCardOption[]
  chosen: Set<string>
  k: number
}) {
  const thumb = Math.round(72 * k)
  return (
    <ul data-part="options" className="mt-[32px] flex flex-col" style={{ gap: Math.round(12 * k) }}>
      {options.map((option) => {
        const mine = chosen.has(option.label)
        return (
          <li
            key={option.label}
            data-mine={mine || undefined}
            className={cx(
              'flex items-center gap-[20px] rounded-paper px-[20px]',
              mine ? 'bg-paper text-ink' : 'border-2 border-paper/25 text-paper/85',
            )}
            style={{ paddingBlock: Math.round(12 * k) }}
          >
            {option.guest && (
              <GuestPortrait
                src={option.image}
                name={option.label}
                className=""
                monogramClassName="grid shrink-0 place-items-center rounded-paper bg-stage font-display leading-none font-black text-tape"
                style={{ width: thumb, height: thumb, fontSize: Math.round(32 * k) }}
              />
            )}
            <span
              className="min-w-0 flex-1 font-display leading-[1] font-black uppercase [overflow-wrap:anywhere]"
              style={{ fontSize: Math.round(fitFontSize(option.label, 44, 560) * k) }}
            >
              {option.label}
            </span>
            {mine && <ChoiceBadge className="shrink-0" />}
          </li>
        )
      })}
    </ul>
  )
}

/** Plus de 6 options : mes choix seuls, tous, dans mon ordre, rappel du nombre de propositions. */
function ChoiceList({
  choices,
  total,
  nickname,
  k,
}: {
  choices: readonly string[]
  total: number
  nickname: string | null
  k: number
}) {
  return (
    <div
      data-part="paper"
      className="paper relative mt-[48px] ml-[14px] w-[896px] rotate-[1deg] px-[56px] pt-[44px] pb-[44px] text-ink"
    >
      <Tape
        variant={0}
        className="absolute -top-[22px] left-[52px] h-[54px] w-[154px] rotate-[5deg]"
      />
      <PaperLabel label={choices.length > 1 ? c.myChoices : c.myChoice} nickname={nickname} />
      {total > 0 && (
        <p className="mt-[10px] text-[24px] leading-none font-semibold text-ink/70">
          {c.among(total)}
        </p>
      )}
      <ol className="mt-[20px] flex flex-col" style={{ gap: Math.round(12 * k) }}>
        {choices.map((label, i) => (
          <li key={label} className="flex items-baseline gap-[20px]">
            <span className="w-[44px] shrink-0 font-display text-[40px] leading-none font-black text-signal-ink">
              {i + 1}
            </span>
            <span
              className="min-w-0 font-display leading-[1.05] font-black uppercase [overflow-wrap:anywhere]"
              style={{ fontSize: Math.round(fitFontSize(label, 60, 720) * k) }}
            >
              {label}
            </span>
          </li>
        ))}
      </ol>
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
      {props.variant === 'personal' && (
        <p
          data-part="cta"
          className="absolute left-[72px] font-display text-[56px] leading-none font-black text-signal uppercase"
          style={{ top: CARD_HEIGHT - 262 }}
        >
          {props.kind === 'guest_duel' || props.guests ? c.ctaWho : c.ctaWhat}
        </p>
      )}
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
