// Cartes d'un vote (ADR-015, ADR-020), refondues dans le langage de la set-list : deux modèles
// bien distincts. Personnelle : en-tête sur le fond de scène, puis la feuille crème scotchée qui
// porte le choix de l'Ultra, numéroté dans son ordre. Collective : un tableau d'affichage sans
// feuille, total des participations, classement et barres sur 100 %, au-dessus du seuil seulement.
// Trois formats : carte 1 080 × 1 350, story 1 080 × 1 920 et carré 1 080 × 1 080 (DEF-20), rendus
// hors écran à leur taille réelle puis exportés en PNG (renderPng). Guests : portrait validé pour
// les images partagées (DEF-34), monogramme sinon. Le pseudo est affiché, jamais envoyé (ADR-020).
import { Fragment, useRef, type Ref } from 'react'
import type { VoteChallengeKind } from '../../../shared/api-types.ts'
import { GuestPortrait } from '../../components/guests/GuestPortrait.tsx'
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  fitFontSize,
  STORY_HEIGHT,
  STORY_OFFSET,
} from '../share/ShareCard.tsx'
import { cardHalo, pad2, PaperSheet } from '../share/CardPaper.tsx'
import { useFitDown } from '../share/useFitDown.ts'
import { cx } from '../../lib/cx.ts'
import { formatDate, formatNumber, formatPercent, formatTime } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'

const c = t.voteCard
const MARGIN = 72
const INNER = CARD_WIDTH - 2 * MARGIN
/** Sur la carte collective, les 6 premières réponses ; la suite est résumée. */
export const RESULTS_SHOWN = 6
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

const halo = cardHalo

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
        {props.variant === 'personal' ? <Personal {...props} /> : <Results {...props} />}
        <Footer {...props} />
      </div>
    </div>
  )
}

/**
 * En-tête commun aux deux modèles : campagne, type et période du défi, titre, question complète.
 * `k` resserre le titre et la question quand le contenu déborde, sans descendre sous 75 %.
 */
function CardHead({
  kind,
  title,
  question,
  period,
  k,
  kicker,
}: Pick<Common, 'kind' | 'title' | 'question'> & {
  period?: PersonalProps['period']
  k: number
  /** Grande ligne rouge au-dessus du titre (carte collective : « Les résultats des Ultras »). */
  kicker?: string | undefined
}) {
  return (
    <>
      <p className="text-[28px] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
        {t.card.eyebrow}
      </p>
      <p className="mt-[18px] text-[26px] leading-none font-semibold tracking-[0.06em] text-paper/85 uppercase">
        {t.vote.kind[kind]}
        {period && ` · ${c.period(formatDate(period.startsAt), formatDate(period.endsAt))}`}
      </p>
      {kicker && (
        <p
          data-part="kicker"
          className="mt-[22px] font-display leading-[0.9] font-black text-signal uppercase"
          style={{ fontSize: Math.round(64 * k) }}
        >
          {kicker}
        </p>
      )}
      <p
        data-part="title"
        className={cx(
          'font-display leading-[0.95] font-black uppercase [overflow-wrap:anywhere]',
          kicker ? 'mt-[10px]' : 'mt-[16px]',
        )}
        style={{ fontSize: Math.round(fitFontSize(title, kicker ? 64 : 84, INNER * 2, 0.5) * k) }}
      >
        {title}
      </p>
      {question && (
        <p
          data-part="question"
          className="mt-[16px] border-l-[6px] border-signal pl-[20px] leading-[1.2] font-semibold text-paper/90 [overflow-wrap:anywhere]"
          style={{ fontSize: Math.max(24, Math.round(30 * k)) }}
        >
          {question}
        </p>
      )}
    </>
  )
}

/** Le pseudo, au plus grand : 72 px (24 caractères : environ 58 px, sur une ligne). */
export const NICKNAME_MAX_PX = 72
/** Jusqu'à 6 options, les autres propositions sont rappelées en toutes lettres sous mes choix. */
export const OPTIONS_SHOWN = 6
/** Bas du contenu : au-dessus de l'appel à voter et du pied de carte. */
const BODY_LIMIT = CARD_HEIGHT - 290
/** Carte collective : au-dessus du rappel du souhait et du lien. */
const RESULTS_LIMIT = CARD_HEIGHT - 214

/**
 * Carte personnelle (refonte des cartes, DEF-33, DEF-34) : une affiche dans le langage de la
 * set-list. En-tête sur le fond de scène, puis la feuille crème scotchée qui porte le choix de
 * l'Ultra : « Le choix de » et son pseudo (ADR-020 : affiché, jamais envoyé), ses réponses
 * numérotées dans son ordre, les autres propositions rappelées. Duel : les deux guests face à face
 * sur la feuille, portrait validé ou monogramme, mon choix encadré. Rien n'est coupé : le texte se
 * resserre (useFitDown) tant que le contenu déborde.
 */
function Personal(props: Common & PersonalProps) {
  const { kind, title, question, choices, period } = props
  const options = props.options ?? []
  const nickname = props.nickname || null
  const chosen = new Set(choices)
  const duel = kind === 'guest_duel' && options.length === 2
  const others = options.filter((o) => !chosen.has(o.label))
  const images = new Map(options.map((o) => [o.label, o.image]))
  const bodyRef = useRef<HTMLDivElement>(null)
  const step = useFitDown(
    bodyRef,
    BODY_LIMIT,
    10,
    `${choices.join('|')}#${nickname ?? ''}#${options.map((o) => o.label).join('|')}#${question ?? ''}`,
  )
  // La feuille se resserre la première ; l'en-tête garde un corps lisible.
  const k = Math.max(0.5, 1 - 0.07 * step)
  const kh = Math.max(0.75, 1 - 0.03 * step)
  const label = choices.length > 1 ? c.myChoices : c.myChoice
  return (
    <div
      ref={bodyRef}
      data-part="body"
      className="absolute top-[72px] left-[72px] flex flex-col"
      style={{ width: INNER }}
    >
      <CardHead kind={kind} title={title} question={question} period={period} k={kh} />
      <PaperSheet className="relative mt-[56px] ml-[8px] w-[920px] rotate-[1deg] px-[48px] pt-[40px] pb-[36px] text-ink">
        <p className="text-[24px] leading-none font-semibold tracking-[0.08em] text-signal-ink uppercase">
          {nickname ? c.choiceOf : label}
        </p>
        {nickname && (
          <p
            data-part="nickname"
            className="mt-[8px] font-display leading-[0.9] font-black whitespace-nowrap uppercase"
            style={{
              fontSize: Math.round(fitFontSize(nickname, NICKNAME_MAX_PX, 800) * Math.max(k, 0.8)),
            }}
          >
            {nickname}
          </p>
        )}
        {duel ? (
          <Duel options={options} chosen={chosen} k={k} />
        ) : (
          <ol
            data-part="choices"
            className="mt-[22px] flex flex-col"
            style={{ gap: Math.round(14 * k) }}
          >
            {choices.map((choice, i) => {
              const image = images.get(choice)
              return (
                <li key={choice} className="flex items-center gap-[20px]">
                  <span
                    className="w-[84px] shrink-0 font-display leading-none font-black text-signal-ink"
                    style={{ fontSize: Math.round(52 * k) }}
                  >
                    {pad2(i + 1)}
                  </span>
                  {image && (
                    <GuestPortrait
                      src={image}
                      name={choice}
                      className=""
                      monogramClassName="hidden"
                      style={{ width: Math.round(76 * k), height: Math.round(76 * k) }}
                    />
                  )}
                  <span
                    className="min-w-0 font-display leading-[1] font-black uppercase [overflow-wrap:anywhere]"
                    style={{
                      fontSize: Math.round(Math.max(40, fitFontSize(choice, 72, 640)) * k),
                    }}
                  >
                    {choice}
                  </span>
                </li>
              )
            })}
          </ol>
        )}
        {!duel && options.length > choices.length && (
          <p
            data-part="others"
            className="mt-[22px] border-t-2 border-ink/80 pt-[14px] leading-[1.25] text-ink/70 [overflow-wrap:anywhere]"
            style={{ fontSize: Math.max(22, Math.round(26 * k)) }}
          >
            <span className="font-semibold tracking-[0.06em] text-signal-ink uppercase">
              {c.among(options.length)}
            </span>
            {options.length <= OPTIONS_SHOWN && (
              <>
                {' · '}
                {c.othersWere} {others.map((o) => o.label).join(' · ')}
              </>
            )}
          </p>
        )}
      </PaperSheet>
    </div>
  )
}

/** Badge « Mon choix » sur le guest retenu d'un duel. */
function ChoiceBadge({ className }: { className?: string }) {
  return (
    <span
      data-part="badge"
      className={cx(
        'bg-signal-ink px-[14px] py-[7px] text-[22px] leading-none font-semibold tracking-[0.08em] text-paper uppercase',
        className,
      )}
    >
      {c.myChoice}
    </span>
  )
}

/** Duel : les deux guests face à face, « VS » entre eux ; mon choix encadré de rouge, l'autre en retrait. */
function Duel({
  options,
  chosen,
  k,
}: {
  options: readonly VoteCardOption[]
  chosen: Set<string>
  k: number
}) {
  const portrait = Math.round(264 * k)
  return (
    <div data-part="duel" className="mt-[34px] flex items-center justify-between">
      {options.map((option, i) => {
        const mine = chosen.has(option.label)
        return (
          <Fragment key={option.label}>
            {i === 1 && (
              <span
                className="font-display leading-none font-black text-signal-ink"
                style={{ fontSize: Math.round(80 * k) }}
              >
                {c.vs}
              </span>
            )}
            <div
              data-mine={mine || undefined}
              className={cx(
                'relative flex w-[330px] flex-col items-center border-[6px] px-[14px] pt-[26px] pb-[18px]',
                mine ? 'border-signal-ink bg-signal/10' : 'border-ink/15 opacity-75',
              )}
            >
              {mine && <ChoiceBadge className="absolute -top-[20px]" />}
              <GuestPortrait
                src={option.image}
                name={option.label}
                className=""
                monogramClassName="grid place-items-center bg-ink font-display leading-none font-black text-paper"
                style={{ width: portrait, height: portrait, fontSize: Math.round(132 * k) }}
              />
              <p
                className="mt-[14px] text-center font-display leading-[0.95] font-black uppercase [overflow-wrap:anywhere]"
                style={{
                  fontSize: Math.round(Math.max(30, fitFontSize(option.label, 50, 290)) * k),
                }}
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

/**
 * Carte collective (refonte des cartes) : un tableau d'affichage sur le fond de scène, sans feuille,
 * pour qu'on ne la confonde pas avec un choix personnel. Total des participations en très grand,
 * réponses classées, pourcentages et barres sur 100 %. Chiffres de la base seulement, au-dessus du
 * seuil (VoteShare) ; les 6 premières réponses, la suite résumée.
 */
function Results({
  kind,
  title,
  question,
  multiple,
  results,
  participations,
  computedAt,
}: Common & { results: VoteResultLine[]; participations: number; computedAt: string }) {
  const ranked = rankResults(results)
  const shown = kind === 'guest_duel' ? ranked.slice(0, 2) : ranked.slice(0, RESULTS_SHOWN)
  const rest = ranked.length - shown.length
  const bodyRef = useRef<HTMLDivElement>(null)
  const step = useFitDown(
    bodyRef,
    RESULTS_LIMIT,
    10,
    `${shown.map((r) => `${r.label}:${r.percent}`).join('|')}#${question ?? ''}`,
  )
  const k = Math.max(0.55, 1 - 0.06 * step)
  const kh = Math.max(0.75, 1 - 0.03 * step)
  return (
    <div
      ref={bodyRef}
      data-part="body"
      className="absolute top-[72px] left-[72px] flex flex-col"
      style={{ width: INNER }}
    >
      <CardHead kind={kind} title={title} question={question} k={kh} kicker={c.resultsKicker} />
      <p
        data-part="total"
        className="mt-[34px] flex items-baseline gap-[18px] border-y-2 border-paper/25 py-[18px]"
      >
        <span
          className="font-display leading-none font-black text-paper tabular-nums"
          style={{ fontSize: Math.round(96 * k) }}
        >
          {formatNumber(participations)}
        </span>
        <span className="text-[28px] leading-[1.1] font-semibold tracking-[0.06em] text-paper/85 uppercase">
          {c.participationsLabel(participations)}
        </span>
      </p>
      <ol
        data-part="ranking"
        className="mt-[30px] flex flex-col"
        style={{ gap: Math.round(26 * k) }}
      >
        {shown.map((line, i) => (
          <li
            key={line.optionId}
            className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-[20px]"
          >
            <span
              className="font-display leading-none font-black text-signal"
              style={{ fontSize: Math.round((i === 0 ? 56 : 44) * k) }}
            >
              {pad2(i + 1)}
            </span>
            <span
              className="min-w-0 font-display leading-[1] font-black uppercase [overflow-wrap:anywhere]"
              style={{
                fontSize: Math.round(
                  Math.max(40, fitFontSize(line.label, i === 0 ? 60 : 46, 640)) * k,
                ),
              }}
            >
              {line.label}
            </span>
            <span
              className={cx(
                'font-display leading-none font-black tabular-nums',
                i === 0 && 'text-signal',
              )}
              style={{ fontSize: Math.round((i === 0 ? 64 : 48) * k) }}
            >
              {formatPercent(line.percent)}
            </span>
            {/* Barre sur 100 % : la longueur se lit sans calcul, même à plusieurs réponses. */}
            <span aria-hidden="true" className="col-span-3 mt-[12px] block h-[16px] bg-paper/12">
              <span
                className={cx('block h-full', i === 0 ? 'bg-signal' : 'bg-paper/70')}
                style={{ width: `${Math.min(100, Math.max(line.percent, 1))}%` }}
              />
            </span>
          </li>
        ))}
      </ol>
      {rest > 0 && (
        <p className="mt-[22px] text-[28px] leading-none font-semibold">{c.others(rest)}</p>
      )}
      <p className="mt-[24px] text-[24px] leading-[1.25] text-muted">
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
