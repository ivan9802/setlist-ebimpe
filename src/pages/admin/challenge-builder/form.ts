// Constructeur de défis (ADR-017), sans React : formulaire, étapes et vérifications de confort.
// La base reste la référence (admin_save_challenge, admin_publish_challenge) ; ces règles sont
// les mêmes (shared/challenges.ts) pour arrêter l'admin à la bonne étape avant l'envoi.
import type { AdminChallenge, ChallengeInput } from '../../../../shared/admin-contracts.ts'
import type { AnswerSource, ChallengeFocus, ChallengeKind } from '../../../../shared/api-types.ts'
import {
  challengeInputIssues,
  optionsIssue,
  selectionIssue,
  type ChallengeInputField,
  type ChallengeInputIssue,
  type OptionsIssue,
  type SelectionIssue,
} from '../../../../shared/challenges.ts'
import { fromLocalInput, toLocalInput } from '../CampaignPage.tsx'

export type BuilderStep = 'infos' | 'catalog' | 'rule' | 'preview'

export type BuilderForm = {
  title: string
  description: string
  startsAt: string
  endsAt: string
  focus: ChallengeFocus
  kind: ChallengeKind
  seriesKey: string
  source: AnswerSource
  /** Options retenues par source, dans l'ordre : changer de source ne perd rien. */
  picks: Record<AnswerSource, number[]>
  multiple: boolean
  /** Saisies brutes des bornes, vérifiées par selectionIssue. */
  min: string
  max: string
}

/** Un défi de set-list n'a que ses informations ; un vote passe par les quatre étapes. */
export const stepsOf = (kind: ChallengeKind): BuilderStep[] =>
  kind === 'setlist' ? ['infos'] : ['infos', 'catalog', 'rule', 'preview']

/** Duel ou chanson d'entrée d'avant le moteur : choix unique imposé (DEF-19). */
export const isLegacyVote = (kind: ChallengeKind) =>
  kind === 'guest_duel' || kind === 'entrance_song'

export function toBuilderForm(c: AdminChallenge | null): BuilderForm {
  const kind = c?.kind ?? 'poll'
  const source: AnswerSource = c?.answerSource ?? (kind === 'guest_duel' ? 'guests' : 'tracks')
  const options = c?.options ?? []
  const min = c?.minSelections ?? 1
  const max = c?.maxSelections ?? 1
  return {
    title: c?.title ?? '',
    description: c?.description ?? '',
    startsAt: toLocalInput(c?.startsAt ?? null),
    endsAt: toLocalInput(c?.endsAt ?? null),
    focus: c?.focus ?? 'tracks',
    kind,
    seriesKey: c?.seriesKey && c.seriesKey !== kind ? c.seriesKey : '',
    source,
    picks: {
      tracks: options.flatMap((o) => (o.trackId === null ? [] : [o.trackId])),
      guests: options.flatMap((o) => (o.guestId === null ? [] : [o.guestId])),
    },
    multiple: max > 1,
    min: String(min),
    max: String(max),
  }
}

/** Bornes envoyées : 1 et 1 pour un choix unique. */
export const boundsOf = (f: BuilderForm): { min: number; max: number } =>
  f.multiple && !isLegacyVote(f.kind)
    ? { min: Number(f.min), max: Number(f.max) }
    : { min: 1, max: 1 }

export const picksOf = (f: BuilderForm) => f.picks[f.source]

export const targetsOf = (f: BuilderForm) =>
  picksOf(f).map((id) =>
    f.source === 'guests' ? { guestId: id, trackId: null } : { guestId: null, trackId: id },
  )

/** Corps de admin_save_challenge. La configuration d'un vote n'est envoyée que pour un vote. */
export function inputOf(f: BuilderForm, id: number | null): ChallengeInput {
  const vote = f.kind !== 'setlist'
  const { min, max } = boundsOf(f)
  return {
    id,
    title: f.title,
    description: f.description,
    startsAt: fromLocalInput(f.startsAt),
    endsAt: fromLocalInput(f.endsAt),
    focus: vote ? 'tracks' : f.focus,
    kind: f.kind,
    ...(vote && f.seriesKey.trim() ? { seriesKey: f.seriesKey } : {}),
    ...(vote && !isLegacyVote(f.kind)
      ? { answerSource: f.source, minSelections: min, maxSelections: max }
      : {}),
  }
}

export type BuilderIssues = {
  infos: Partial<Record<ChallengeInputField, ChallengeInputIssue>>
  catalog: OptionsIssue | null
  rule: SelectionIssue | null
}

/**
 * Erreurs de chaque étape. Un brouillon peut garder des options incomplètes et une règle qui
 * dépasse le nombre d'options ; la publication (`publish`) exige tout, dates comprises.
 */
export function builderIssues(f: BuilderForm, { publish }: { publish: boolean }): BuilderIssues {
  const infos = challengeInputIssues(inputOf(f, null), { forPublish: publish })
  if (f.kind === 'setlist') return { infos, catalog: null, rule: null }
  const catalog = optionsIssue(f.kind, targetsOf(f), f.source)
  const { min, max } = boundsOf(f)
  return {
    infos,
    catalog: !publish && catalog === 'too_few' ? null : catalog,
    rule: selectionIssue(min, max, publish ? picksOf(f).length : null),
  }
}

/** Première étape en erreur, ou null. */
export function firstInvalidStep(issues: BuilderIssues): BuilderStep | null {
  if (Object.keys(issues.infos).length > 0) return 'infos'
  if (issues.catalog) return 'catalog'
  if (issues.rule) return 'rule'
  return null
}

/** Déplace l'élément `index` d'un cran (`-1` vers le haut, `1` vers le bas). */
export function moveItem<T>(items: readonly T[], index: number, by: -1 | 1): T[] {
  const to = index + by
  if (index < 0 || to < 0 || to >= items.length) return [...items]
  const next = [...items]
  ;[next[index], next[to]] = [next[to] as T, next[index] as T]
  return next
}
