// Procédures admin_*_challenge du faux Supabase (tests unitaires et E2E de l'administration).
// Mêmes règles que supabase/migrations/20261206000200_challenges_admin.sql et, pour les votes
// (ADR-013 à ADR-016), 20261211000100_votes.sql et 20261212000100_votes_admin.sql, et pour le
// moteur (ADR-017 à ADR-019) 20261213000100_defis_configurables.sql, en mémoire.
// Pas un test.
import type {
  AdminChallenge,
  AdminChallengeOption,
  AdminChallengeResponse,
  AdminChallengeResults,
  AdminChallengeTimeline,
  ChallengeState,
} from '../../shared/admin-contracts.ts'
import {
  CHALLENGE_KINDS,
  type AnswerSource,
  type ChallengeFocus,
  type ChallengeKind,
} from '../../shared/api-types.ts'
import { challengeStatusAt, optionsIssue, selectionIssue } from '../../shared/challenges.ts'
import { SERIES_KEY_PATTERN } from '../../shared/constants.ts'

type Row = Record<string, unknown>
type Reply = { status: number; body: unknown }

export type FakeChallenge = {
  id: number
  title: string
  description: string
  /** Sprint G3 : sur quoi porte le défi. */
  focus: ChallengeFocus
  state: ChallengeState
  starts_at: string | null
  ends_at: string | null
  cancelled_at: string | null
  created_at: string
  kind: ChallengeKind
  series_key: string
  /** ADR-017 : null pour une set-list. */
  answer_source: AnswerSource | null
  min_selections: number | null
  max_selections: number | null
  options: AdminChallengeOption[]
  responses: AdminChallengeResponse[]
}

/** Nom d'un guest ou titre d'un morceau actif, undefined sinon. */
export type CatalogLabels = {
  guest: (id: number) => string | undefined
  track: (id: number) => string | undefined
}

const HOUR = 3600 * 1000
const fail = (message: string, details: Row | null = null): Reply => ({
  status: 400,
  body: { code: 'P0001', message, details: details ? JSON.stringify(details) : null, hint: null },
})

export class FakeChallenges {
  readonly rows: FakeChallenge[]
  private readonly now: () => number
  private readonly playlists: Row[]
  private readonly log: (action: string, table: string, target: string, details: Row) => void
  private readonly labels: CatalogLabels
  private nextOptionId = 100
  private nextResponseId = 1000

  constructor(
    now: () => number,
    playlists: Row[],
    log: (action: string, table: string, target: string, details: Row) => void,
    labels: CatalogLabels = { guest: () => undefined, track: () => undefined },
  ) {
    this.now = now
    this.playlists = playlists
    this.log = log
    this.labels = labels
    const t0 = now()
    const iso = (ms: number) => new Date(ms).toISOString()
    this.rows = [
      {
        id: 1,
        title: 'Le titre qui ouvre le concert',
        description: 'Mets en premier le morceau qui doit lancer la soirée.',
        focus: 'tracks',
        state: 'scheduled',
        starts_at: iso(t0 - 30 * HOUR),
        ends_at: iso(t0 - 6 * HOUR),
        cancelled_at: null,
        created_at: iso(t0 - 48 * HOUR),
        kind: 'setlist',
        series_key: 'setlist',
        answer_source: null,
        min_selections: null,
        max_selections: null,
        options: [],
        responses: [],
      },
      {
        id: 2,
        title: 'Cinq titres, pas un de plus',
        description: 'Ta set-list idéale en cinq titres seulement.',
        focus: 'tracks',
        state: 'scheduled',
        starts_at: iso(t0 - 2 * HOUR),
        ends_at: iso(t0 + 20 * HOUR),
        cancelled_at: null,
        created_at: iso(t0 - 24 * HOUR),
        kind: 'setlist',
        series_key: 'setlist',
        answer_source: null,
        min_selections: null,
        max_selections: null,
        options: [],
        responses: [],
      },
      // Duel de guests en cours, 12 votes dont 1 exclu.
      {
        id: 3,
        title: 'Qui doit monter sur scène ?',
        description: 'Deux guests, un seul choix : un souhait de fan.',
        focus: 'tracks',
        state: 'scheduled',
        starts_at: iso(t0 - 3 * HOUR),
        ends_at: iso(t0 + 21 * HOUR),
        cancelled_at: null,
        created_at: iso(t0 - 26 * HOUR),
        kind: 'guest_duel',
        series_key: 'guest_duel',
        answer_source: 'guests',
        min_selections: 1,
        max_selections: 1,
        options: [
          { id: 31, position: 1, guestId: 1, trackId: null, label: 'Artiste Test Alpha' },
          { id: 32, position: 2, guestId: 2, trackId: null, label: 'Artiste Test Bêta' },
        ],
        responses: Array.from({ length: 12 }, (_, i) => ({
          id: 901 + i,
          optionId: i % 3 === 0 ? 32 : 31,
          status: i === 11 ? ('excluded' as const) : ('valid' as const),
          createdAt: iso(t0 - 2 * HOUR + i * 60_000),
        })),
      },
    ]
  }

  handle(fn: string, args: Row): Reply | null {
    switch (fn) {
      case 'admin_list_challenges':
        return { status: 200, body: this.sorted().map((c) => this.json(c)) }
      case 'admin_save_challenge':
        return this.save(args)
      case 'admin_publish_challenge':
        return this.publish(Number(args.p_id))
      case 'admin_close_challenge':
        return this.close(Number(args.p_id))
      case 'admin_cancel_challenge':
        return this.cancel(Number(args.p_id))
      case 'admin_set_challenge_options':
        return this.setOptions(Number(args.p_id), args.p_options)
      case 'admin_list_responses':
        return this.listResponses(Number(args.p_id))
      case 'admin_exclude_response':
        return this.exclude(Number(args.p_id), args.p_comment)
      case 'admin_challenge_results':
        return this.results(Number(args.p_id))
      case 'admin_challenge_timeline':
        return this.timeline(Number(args.p_id))
      default:
        return null
    }
  }

  private sorted(): FakeChallenge[] {
    const key = (c: FakeChallenge) => Date.parse(c.starts_at ?? c.created_at)
    return [...this.rows].sort((x, y) => key(y) - key(x) || y.id - x.id)
  }

  private status(c: FakeChallenge) {
    return challengeStatusAt(
      { state: c.state, startsAt: c.starts_at, endsAt: c.ends_at },
      new Date(this.now()),
    )
  }

  private json(c: FakeChallenge): AdminChallenge {
    const mine: readonly { status?: unknown }[] =
      c.kind === 'setlist' ? this.playlists.filter((p) => p.challenge_id === c.id) : c.responses
    return {
      kind: c.kind,
      seriesKey: c.series_key,
      answerSource: c.answer_source,
      minSelections: c.min_selections,
      maxSelections: c.max_selections,
      options: c.options.map((o) => ({ ...o })),
      id: c.id,
      title: c.title,
      description: c.description,
      focus: c.focus,
      state: c.state,
      status: this.status(c),
      startsAt: c.starts_at,
      endsAt: c.ends_at,
      createdAt: c.created_at,
      participations: {
        valid: mine.filter((p) => p.status === 'valid').length,
        excluded: mine.filter((p) => p.status === 'excluded').length,
      },
    }
  }

  private overlaps(c: FakeChallenge, start: string | null, end: string | null): boolean {
    if (!start || !end) return false
    const [s, e] = [Date.parse(start), Date.parse(end)]
    return this.rows.some(
      (o) =>
        o.id !== c.id &&
        o.state === 'scheduled' &&
        o.series_key === c.series_key &&
        Date.parse(o.starts_at ?? '') < e &&
        s < Date.parse(o.ends_at ?? ''),
    )
  }

  private check(
    title: unknown,
    description: unknown,
    start: unknown,
    end: unknown,
    publish: boolean,
  ) {
    const t = typeof title === 'string' ? title.trim() : ''
    const d = typeof description === 'string' ? description.trim() : ''
    let field: string | null = null
    if (t.length < 3 || t.length > 80) field = 'title'
    else if (d.length < 1 || d.length > 400) field = 'description'
    else if (publish && !start) field = 'startsAt'
    else if (publish && !end) field = 'endsAt'
    else if (start && end && Date.parse(String(end)) <= Date.parse(String(start))) field = 'endsAt'
    return field ? fail('HUTE_CHALLENGE_INVALID', { field }) : null
  }

  private update(c: FakeChallenge, patch: Partial<FakeChallenge>): Reply {
    const changes: Row = {}
    for (const [key, value] of Object.entries(patch)) {
      const before = c[key as keyof FakeChallenge]
      if (before !== value) changes[key] = [before, value]
    }
    Object.assign(c, patch)
    if (Object.keys(changes).length > 0)
      this.log('update', 'challenges', String(c.id), { changes, origin: 'api' })
    return { status: 200, body: this.json(c) }
  }

  private save(args: Row): Reply {
    const kindArg = (args.p_kind ?? null) as ChallengeKind | null
    if (kindArg !== null && !CHALLENGE_KINDS.includes(kindArg))
      return fail('HUTE_CHALLENGE_INVALID', { field: 'kind' })
    const seriesArg = (args.p_series_key ?? null) as string | null
    if (seriesArg !== null && !new RegExp(SERIES_KEY_PATTERN).test(seriesArg))
      return fail('HUTE_CHALLENGE_INVALID', { field: 'seriesKey' })
    const start = (args.p_starts_at as string | null) ?? null
    const end = (args.p_ends_at as string | null) ?? null
    const focus = (args.p_focus ?? 'tracks') as ChallengeFocus
    if (focus !== 'tracks' && focus !== 'guests')
      return fail('HUTE_CHALLENGE_INVALID', { field: 'focus' })
    const existing =
      args.p_id === null || args.p_id === undefined
        ? null
        : this.rows.find((r) => r.id === Number(args.p_id))
    if (existing && existing.state !== 'draft' && kindArg !== null && kindArg !== existing.kind)
      return fail('HUTE_CHALLENGE_LOCKED', { field: 'kind' })
    const kind = kindArg ?? existing?.kind ?? 'setlist'
    const same = existing?.kind === kind
    // DEF-19 : un duel ou une chanson d'entrée ne se crée plus ; un brouillon existant se garde.
    if ((kind === 'guest_duel' || kind === 'entrance_song') && !same)
      return fail('HUTE_CHALLENGE_INVALID', { field: 'kind' })
    const rule = this.rule(kind, same ? existing : null, args)
    if ('status' in rule) return rule
    if (args.p_id === null || args.p_id === undefined) {
      const invalid = this.check(args.p_title, args.p_description, start, end, false)
      if (invalid) return invalid
      const row: FakeChallenge = {
        kind,
        series_key: kind === 'setlist' ? 'setlist' : (seriesArg ?? kind),
        ...rule,
        options: [],
        responses: [],
        id: Math.max(0, ...this.rows.map((r) => r.id)) + 1,
        title: String(args.p_title).trim(),
        description: String(args.p_description).trim(),
        focus: focus,
        state: 'draft',
        starts_at: start,
        ends_at: end,
        cancelled_at: null,
        created_at: new Date(this.now()).toISOString(),
      }
      this.rows.push(row)
      this.log('insert', 'challenges', String(row.id), { new: row, origin: 'api' })
      return { status: 200, body: this.json(row) }
    }
    const c = existing
    if (!c) return fail('HUTE_NOT_FOUND')
    const status = this.status(c)
    if (status === 'completed' || status === 'cancelled') return fail('HUTE_CHALLENGE_LOCKED')
    const series =
      kind === 'setlist' ? 'setlist' : (seriesArg ?? (kind === c.kind ? c.series_key : kind))
    if (status !== 'draft' && (kind !== c.kind || series !== c.series_key))
      return fail('HUTE_CHALLENGE_LOCKED', { field: 'kind' })
    if (
      status !== 'draft' &&
      (rule.answer_source !== c.answer_source ||
        rule.min_selections !== c.min_selections ||
        rule.max_selections !== c.max_selections)
    )
      return fail('HUTE_CHALLENGE_LOCKED', { field: 'answerSource' })
    if (status === 'active' && (start !== c.starts_at || end !== c.ends_at))
      return fail('HUTE_CHALLENGE_LOCKED', { field: 'startsAt' })
    if (status === 'active' && focus !== c.focus)
      return fail('HUTE_CHALLENGE_LOCKED', { field: 'focus' })
    const invalid = this.check(args.p_title, args.p_description, start, end, status !== 'draft')
    if (invalid) return invalid
    if (status === 'scheduled' && end && Date.parse(end) <= this.now())
      return fail('HUTE_CHALLENGE_INVALID', { field: 'endsAt' })
    if (c.state === 'scheduled' && this.overlaps(c, start, end))
      return fail('HUTE_CHALLENGE_OVERLAP')
    // Changer le type ou la source d'un brouillon retire ses options.
    if (kind !== c.kind || rule.answer_source !== c.answer_source) c.options = []
    return this.update(c, {
      kind,
      series_key: series,
      ...rule,
      title: String(args.p_title).trim(),
      description: String(args.p_description).trim(),
      starts_at: start,
      ends_at: end,
      focus,
    })
  }

  private publish(id: number): Reply {
    const c = this.rows.find((r) => r.id === id)
    if (!c) return fail('HUTE_NOT_FOUND')
    if (c.state !== 'draft') return fail('HUTE_CHALLENGE_LOCKED')
    const invalid = this.check(c.title, c.description, c.starts_at, c.ends_at, true)
    if (invalid) return invalid
    if (Date.parse(c.ends_at ?? '') <= this.now())
      return fail('HUTE_CHALLENGE_INVALID', { field: 'endsAt' })
    if (optionsIssue(c.kind, c.options, c.answer_source))
      return fail('HUTE_CHALLENGE_OPTIONS_INVALID', { field: 'options' })
    if (c.kind !== 'setlist' && (c.max_selections ?? 1) > c.options.length)
      return fail('HUTE_CHALLENGE_OPTIONS_INVALID', { field: 'maxSelections' })
    if (this.overlaps(c, c.starts_at, c.ends_at)) return fail('HUTE_CHALLENGE_OVERLAP')
    return this.update(c, { state: 'scheduled' })
  }

  private close(id: number): Reply {
    const c = this.rows.find((r) => r.id === id)
    if (!c) return fail('HUTE_NOT_FOUND')
    if (this.status(c) !== 'active') return fail('HUTE_CHALLENGE_LOCKED')
    return this.update(c, { ends_at: new Date(this.now()).toISOString() })
  }

  private cancel(id: number): Reply {
    const c = this.rows.find((r) => r.id === id)
    if (!c) return fail('HUTE_NOT_FOUND')
    const status = this.status(c)
    if (status === 'completed' || status === 'cancelled') return fail('HUTE_CHALLENGE_LOCKED')
    if (this.playlists.some((p) => p.challenge_id === id) || c.responses.length > 0)
      return fail('HUTE_CHALLENGE_HAS_ENTRIES')
    return this.update(c, { state: 'cancelled', cancelled_at: new Date(this.now()).toISOString() })
  }

  private setOptions(id: number, raw: unknown): Reply {
    const c = this.rows.find((r) => r.id === id)
    if (!c) return fail('HUTE_NOT_FOUND')
    if (c.state !== 'draft') return fail('HUTE_CHALLENGE_LOCKED', { field: 'options' })
    const invalid = fail('HUTE_CHALLENGE_OPTIONS_INVALID', { field: 'options' })
    if (!Array.isArray(raw)) return invalid
    const options = (raw as Row[]).map((o) => ({
      guestId: typeof o.guestId === 'number' ? o.guestId : null,
      trackId: typeof o.trackId === 'number' ? o.trackId : null,
    }))
    const rule = optionsIssue(c.kind, options, c.answer_source)
    // Comme les contraintes SQL : cible du bon type, sans doublon, présente au catalogue.
    if (rule !== null && rule !== 'too_few') return invalid
    const labels = options.map((o) =>
      o.guestId !== null ? this.labels.guest(o.guestId) : this.labels.track(o.trackId ?? 0),
    )
    if (labels.some((l) => l === undefined)) return invalid
    c.options = options.map((o, i) => ({
      id: this.nextOptionId++,
      position: i + 1,
      ...o,
      label: labels[i] ?? '',
    }))
    this.log('challenge_options', 'challenges', String(id), { options: raw as Row[] })
    return { status: 200, body: this.json(c) }
  }

  private listResponses(id: number): Reply {
    const c = this.rows.find((r) => r.id === id && r.kind !== 'setlist')
    if (!c) return fail('HUTE_NOT_FOUND')
    return { status: 200, body: [...c.responses].sort((x, y) => y.id - x.id) }
  }

  private exclude(id: number, comment: unknown): Reply {
    const c = this.rows.find((r) => r.responses.some((x) => x.id === id))
    const response = c?.responses.find((x) => x.id === id)
    if (!c || !response) return fail('HUTE_NOT_FOUND')
    if (response.status !== 'excluded') {
      response.status = 'excluded'
      this.log('response_exclude', 'challenge_responses', String(id), {
        challengeId: c.id,
        optionId: response.optionId,
        comment: typeof comment === 'string' && comment.trim() ? comment.trim() : null,
      })
    }
    return { status: 200, body: { id, status: 'excluded' } }
  }

  /** Source et bornes d'un vote (admin_save_challenge), ou la réponse d'erreur. */
  private rule(
    kind: ChallengeKind,
    before: FakeChallenge | null,
    args: Row,
  ): Pick<FakeChallenge, 'answer_source' | 'min_selections' | 'max_selections'> | Reply {
    if (kind === 'setlist')
      return { answer_source: null, min_selections: null, max_selections: null }
    const source = (args.p_answer_source ?? before?.answer_source ?? null) as AnswerSource | null
    const min = Number(args.p_min_selections ?? before?.min_selections ?? 1)
    const max = Number(args.p_max_selections ?? before?.max_selections ?? min)
    if (
      (source !== 'tracks' && source !== 'guests') ||
      (kind === 'guest_duel' && source !== 'guests') ||
      (kind === 'entrance_song' && source !== 'tracks')
    )
      return fail('HUTE_CHALLENGE_INVALID', { field: 'answerSource' })
    const issue = selectionIssue(min, max)
    if (issue === 'min_invalid') return fail('HUTE_CHALLENGE_INVALID', { field: 'minSelections' })
    if (issue !== null || (kind !== 'poll' && max !== 1))
      return fail('HUTE_CHALLENGE_INVALID', { field: 'maxSelections' })
    return { answer_source: source, min_selections: min, max_selections: max }
  }

  /** admin_challenge_results : sans seuil, dans l'ordre des options. */
  private results(id: number): Reply {
    const c = this.rows.find((r) => r.id === id && r.kind !== 'setlist')
    if (!c) return fail('HUTE_NOT_FOUND')
    const valid = c.responses.filter((r) => r.status === 'valid')
    const ids = (r: AdminChallengeResponse) =>
      r.optionIds ?? (r.optionId === null ? [] : [r.optionId])
    const body: AdminChallengeResults = {
      challengeId: id,
      computedAt: new Date(this.now()).toISOString(),
      updatedAt: c.responses.at(-1)?.createdAt ?? null,
      totals: {
        participations: valid.length,
        excluded: c.responses.length - valid.length,
        selections: valid.reduce((n, r) => n + ids(r).length, 0),
      },
      options: c.options.map((o) => {
        const responses = valid.filter((r) => ids(r).includes(o.id)).length
        return {
          optionId: o.id,
          position: o.position,
          label: o.label,
          responses,
          percent: valid.length ? Math.round((responses * 1000) / valid.length) / 10 : null,
        }
      }),
    }
    return { status: 200, body }
  }

  /** admin_challenge_timeline : participations valides par heure. */
  private timeline(id: number): Reply {
    const c = this.rows.find((r) => r.id === id && r.kind !== 'setlist')
    if (!c) return fail('HUTE_NOT_FOUND')
    const hours = new Map<string, number>()
    for (const r of c.responses.filter((x) => x.status === 'valid')) {
      const hour = new Date(Math.floor(Date.parse(r.createdAt) / HOUR) * HOUR).toISOString()
      hours.set(hour, (hours.get(hour) ?? 0) + 1)
    }
    const body: AdminChallengeTimeline = [...hours]
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([hour, participations]) => ({ hour, participations }))
    return { status: 200, body }
  }

  /** Vote reçu pendant un test (le Worker n'existe pas dans le faux). */
  addResponse(challengeId: number, optionId: number): void {
    const c = this.rows.find((r) => r.id === challengeId)
    c?.responses.push({
      id: this.nextResponseId++,
      optionId,
      status: 'valid',
      createdAt: new Date(this.now()).toISOString(),
    })
  }
}
