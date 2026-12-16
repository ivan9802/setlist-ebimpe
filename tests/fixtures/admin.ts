// Faux Supabase pour l'administration (Auth avec TOTP, PostgREST sous « RLS », procédures admin_*),
// partagé par le mode maquette (`npm run dev:mock`, /admin) et les tests de bout en bout. Il ne
// reproduit que ce dont l'espace admin se sert, avec les mêmes formes de réponse.
//
// Comptes (mot de passe commun ADMIN_PASSWORD, code TOTP valide TOTP_CODE) :
// - admin@exemple.ci : administrateur, TOTP déjà enrôlé ;
// - nouveau@exemple.ci : administrateur, première connexion (enrôlement) ;
// - fan@exemple.ci : compte sans droit d'administration.
import { FakeChallenges } from './challenges.ts'
import { FAKE_SHARES, fakeDashboard } from './admin-dashboard.ts'
import { fakeImport } from './admin-import.ts'
import { makeCatalog } from './catalog.ts'
import { FIXTURE_CODE } from './stats.ts'

export const ADMIN_EMAIL = 'admin@exemple.ci'
export const NEW_ADMIN_EMAIL = 'nouveau@exemple.ci'
export const FAN_EMAIL = 'fan@exemple.ci'
export const ADMIN_PASSWORD = 'motdepasse-fictif'
export const TOTP_CODE = '123456'

export type FakeRequest = {
  method: string
  /** Chemin après le préfixe Supabase : /auth/v1/… ou /rest/v1/… */
  path: string
  search: URLSearchParams
  headers: Record<string, string | undefined>
  body: unknown
}

export type FakeResponse = {
  status: number
  headers?: Record<string, string>
  body?: unknown
}

type Factor = {
  id: string
  factor_type: 'totp'
  status: 'verified' | 'unverified'
  friendly_name: string
}
type User = { id: string; email: string; admin: boolean; factors: Factor[] }

type Row = Record<string, unknown>

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** Codes publics déterministes (10 caractères Crockford). */
function codeFor(n: number): string {
  let x = (n + 7) * 2654435761
  let out = ''
  for (let i = 0; i < 10; i++) {
    out += CROCKFORD[x % 32]
    x = Math.floor(x / 32) + (n + 1) * 97 * (i + 3)
  }
  return out
}

const b64url = (value: string) =>
  btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (value: string) => atob(value.replace(/-/g, '+').replace(/_/g, '/'))

/** JWT non signé, lisible par auth-js (aal et amr dans la charge utile). */
function jwt(user: User, aal: 'aal1' | 'aal2', now: number): string {
  const payload = {
    sub: user.id,
    email: user.email,
    role: 'authenticated',
    aud: 'authenticated',
    aal,
    amr:
      aal === 'aal2'
        ? [{ method: 'totp', timestamp: now }]
        : [{ method: 'password', timestamp: now }],
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + 3600,
    session_id: `s-${user.id}`,
  }
  return `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}.${b64url('signature-fictive')}`
}

function readJwt(header: string | undefined): { sub: string; aal: string } | null {
  const token = header?.replace(/^Bearer /, '') ?? ''
  const part = token.split('.')[1]
  if (!part) return null
  try {
    return JSON.parse(fromB64url(part)) as { sub: string; aal: string }
  } catch {
    return null
  }
}

const NICKNAMES = [
  'ULTRA_225',
  'Yop_Ultra',
  'Kader.225',
  'AwaDrill',
  'Badminton_Fan',
  'Admin225',
  'Team Himra',
  'Confiance_225',
  'Mariam_Abj',
  'Kone.Ultra',
]

const QR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><rect x="1" y="1" width="3" height="3"/><rect x="6" y="1" width="3" height="3"/><rect x="1" y="6" width="3" height="3"/><rect x="6" y="6" width="2" height="2"/></svg>'

export class FakeSupabase {
  readonly users: User[]
  readonly playlists: Row[]
  readonly terms: Row[]
  readonly projects: Row[]
  readonly tracks: Row[]
  readonly guests: Row[]
  /** Journal en ajout seul, le plus récent en dernier (admin_actions). */
  readonly actions: Row[] = []
  campaign: Row
  readonly challenges: FakeChallenges
  private readonly sessions = new Map<string, { userId: string; aal: 'aal1' | 'aal2' }>()
  private readonly now: () => number
  private serial = 0

  constructor(
    now: () => number = Date.now,
    { playlistCount = 120 }: { playlistCount?: number } = {},
  ) {
    this.now = now
    const t0 = now()
    this.users = [
      {
        id: 'u-admin',
        email: ADMIN_EMAIL,
        admin: true,
        factors: [
          { id: 'f-admin', factor_type: 'totp', status: 'verified', friendly_name: 'HUTE admin' },
        ],
      },
      { id: 'u-new', email: NEW_ADMIN_EMAIL, admin: true, factors: [] },
      {
        id: 'u-fan',
        email: FAN_EMAIL,
        admin: false,
        factors: [
          { id: 'f-fan', factor_type: 'totp', status: 'verified', friendly_name: 'HUTE admin' },
        ],
      },
    ]
    this.campaign = {
      id: 1,
      campaign_name: 'HIMRA ULTRA TRACKLIST EXPERIENCE',
      event_label: 'Concert de HIMRA au Stade d’Ebimpé',
      event_date: '2026-12-26',
      is_open: true,
      opens_at: new Date(t0 - 3 * 24 * 3600 * 1000).toISOString(),
      closes_at: new Date(t0 + 20 * 24 * 3600 * 1000).toISOString(),
      max_tracks: 20,
      max_guests: 5,
      notice_version: '1.0',
      updated_at: new Date(t0 - 3600 * 1000).toISOString(),
    }
    this.playlists = Array.from({ length: playlistCount }, (_, i) => {
      // Deux dépôts éclair au même instant, comme une rafale (indices d'abus de la maquette A5).
      const spam = i === 1 || i === 2
      return {
        id: playlistCount - i,
        public_code: i === 0 ? FIXTURE_CODE : codeFor(i),
        nickname: spam ? `SPAM_99${10 + i}` : (NICKNAMES[i % NICKNAMES.length] ?? 'Fan'),
        track_ids: spam
          ? Array.from({ length: 20 }, (_, k) => k + 1)
          : [1, 2, 3].slice(0, 1 + (i % 3)),
        guest_ids: spam ? [1, 2, 3, 4, 5] : i % 4 === 0 ? [] : [1 + (i % 3)],
        compose_duration_s: spam ? 5 : 40 + ((i * 17) % 120),
        status: i === 2 ? 'excluded' : 'valid',
        excluded_reason: i === 2 ? 'automated' : null,
        excluded_comment: i === 2 ? 'Rafale de dépôts.' : null,
        excluded_at: i === 2 ? new Date(t0 - 3600 * 1000).toISOString() : null,
        created_at: new Date(t0 - (spam ? 7 : i * 37) * 60 * 1000).toISOString(),
        // Défis du faux Supabase (fixtures/challenges.ts) : n° 2 en cours depuis 2 h, n° 1 de -30 h à -6 h.
        challenge_id: spam || i * 37 < 120 ? 2 : i * 37 >= 360 && i * 37 < 1800 ? 1 : null,
      }
    })
    this.challenges = new FakeChallenges(
      now,
      this.playlists,
      (action, table, target, details) => this.log(action, table, target, details),
      {
        guest: (id) => this.guests.find((g) => g.id === id && g.is_active)?.artist_name as string,
        track: (id) => this.tracks.find((t) => t.id === id && t.is_active)?.title as string,
      },
    )
    const created = new Date(t0 - 2 * 24 * 3600 * 1000).toISOString()
    this.terms = [
      ['connard', 'substring', 'injure'],
      ['con', 'word', 'injure'],
      ['nique', 'word', 'injure'],
      ['admin', 'word', 'usurpation'],
      ['officiel', 'substring', 'usurpation'],
      ['djandjou', 'substring', 'injure_locale'],
      ['nazi', 'word', 'haine'],
      ['porn', 'substring', 'sexuel'],
    ].map(([term, match_mode, category]) => ({ term, match_mode, category, created_at: created }))
    const catalog = makeCatalog()
    this.projects = catalog.projects.map((p, i) => ({
      id: p.id,
      name: p.name,
      project_type: p.type,
      release_year: p.year,
      cover_url: p.coverUrl,
      is_active: true,
      display_order: i + 1,
    }))
    this.tracks = catalog.tracks.map((t, i) => ({
      id: t.id,
      project_id: t.projectId,
      title: t.title,
      track_type: t.type,
      featured_artists: t.featuredArtists,
      release_year: t.year,
      duration_seconds: t.durationS,
      cover_url: t.coverUrl,
      is_active: i !== 7,
      display_order: i + 1,
    }))
    this.guests = catalog.guests.map((g, i) => ({
      id: g.id,
      artist_name: g.name,
      category: g.category,
      description: g.description,
      image_url: g.imageUrl,
      reference_url: null,
      is_active: i !== 7,
      display_order: i + 1,
    }))
    // Journal de départ : une exclusion, un ajout de terme, une campagne ouverte.
    this.log(
      'playlist_exclude',
      'playlists',
      String(this.playlists[2]?.public_code ?? ''),
      {
        reason: 'automated',
        comment: 'Rafale de dépôts.',
      },
      t0 - 3600 * 1000,
    )
    this.log(
      'insert',
      'blocked_terms',
      'djandjou',
      {
        new: { term: 'djandjou', match_mode: 'substring', category: 'injure_locale' },
      },
      t0 - 2 * 24 * 3600 * 1000,
    )
    this.log(
      'update',
      'campaign_settings',
      '1',
      { changes: { is_open: [false, true] } },
      t0 - 3 * 24 * 3600 * 1000,
    )
  }

  private log(action: string, table: string, target: string | null, details: Row, at = this.now()) {
    this.actions.push({
      id: this.actions.length + 1,
      admin_id: 'u-admin',
      action,
      target_table: table,
      target_id: target,
      details,
      created_at: new Date(at).toISOString(),
    })
  }

  /** Statistiques recalculées sur les set-lists valides, comme refresh_stats_full. */
  private stats(): { tracks: Row[]; guests: Row[]; snapshot: Row } {
    const valid = this.playlists.filter((p) => p.status === 'valid')
    const tracks = new Map<number, { selections: number; first: number }>()
    const guests = new Map<number, number>()
    for (const p of valid) {
      ;(p.track_ids as number[]).forEach((id, i) => {
        const s = tracks.get(id) ?? { selections: 0, first: 0 }
        s.selections++
        if (i === 0) s.first++
        tracks.set(id, s)
      })
      for (const id of p.guest_ids as number[]) guests.set(id, (guests.get(id) ?? 0) + 1)
    }
    return {
      tracks: [...tracks].map(([track_id, s]) => ({
        track_id,
        selections: s.selections,
        first_positions: s.first,
      })),
      guests: [...guests].map(([guest_id, selections]) => ({ guest_id, selections })),
      snapshot: {
        id: 1,
        computed_at: new Date(this.now() - 60 * 1000).toISOString(),
        payload: { totals: { participations: valid.length } },
      },
    }
  }

  handle(req: FakeRequest): FakeResponse {
    if (req.path.startsWith('/auth/v1/')) return this.auth(req)
    if (req.path.startsWith('/rest/v1/')) return this.rest(req)
    return { status: 404, body: { message: 'inconnu (faux Supabase)' } }
  }

  // -------------------------------------------------------------------------------------------
  // Auth
  // -------------------------------------------------------------------------------------------

  private session(user: User, aal: 'aal1' | 'aal2') {
    const now = this.now()
    const refresh = `r-${user.id}-${++this.serial}`
    this.sessions.set(refresh, { userId: user.id, aal })
    return {
      access_token: jwt(user, aal, now),
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(now / 1000) + 3600,
      refresh_token: refresh,
      user: this.userJson(user),
    }
  }

  private userJson(user: User) {
    return {
      id: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      app_metadata: { provider: 'email' },
      user_metadata: {},
      created_at: '2026-11-20T10:00:00Z',
      factors: user.factors.map((f) => ({
        ...f,
        created_at: '2026-11-20T10:00:00Z',
        updated_at: '2026-11-20T10:00:00Z',
      })),
    }
  }

  private auth(req: FakeRequest): FakeResponse {
    const route = req.path.slice('/auth/v1'.length)
    const body = (req.body ?? {}) as Record<string, string>
    const claims = readJwt(req.headers.authorization)
    const me = this.users.find((u) => u.id === claims?.sub)
    const authError = (status: number, code: string, msg: string) => ({
      status,
      body: { code: status, error_code: code, msg },
    })

    if (route === '/token' && req.search.get('grant_type') === 'password') {
      const user = this.users.find((u) => u.email === body.email?.toLowerCase())
      if (!user || body.password !== ADMIN_PASSWORD)
        return authError(400, 'invalid_credentials', 'Invalid login credentials')
      return { status: 200, body: this.session(user, 'aal1') }
    }
    if (route === '/token' && req.search.get('grant_type') === 'refresh_token') {
      const known = this.sessions.get(body.refresh_token ?? '')
      const user = this.users.find((u) => u.id === known?.userId)
      if (!known || !user) return authError(400, 'refresh_token_not_found', 'Invalid Refresh Token')
      return { status: 200, body: this.session(user, known.aal) }
    }
    if (route === '/logout') return { status: 204 }
    if (!me) return authError(401, 'bad_jwt', 'invalid JWT')
    if (route === '/user' && req.method === 'GET') return { status: 200, body: this.userJson(me) }

    const factorMatch = /^\/factors(?:\/([^/]+))?(?:\/(challenge|verify))?$/.exec(route)
    if (!factorMatch) return authError(404, 'not_found', 'route inconnue')
    const [, factorId, action] = factorMatch
    if (!factorId && req.method === 'POST') {
      const factor: Factor = {
        id: `f-${me.id}-${++this.serial}`,
        factor_type: 'totp',
        status: 'unverified',
        friendly_name: body.friendly_name ?? 'HUTE admin',
      }
      me.factors.push(factor)
      return {
        status: 200,
        body: {
          id: factor.id,
          type: 'totp',
          friendly_name: factor.friendly_name,
          totp: { qr_code: QR_SVG, secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/HUTE:admin' },
        },
      }
    }
    const factor = me.factors.find((f) => f.id === factorId)
    if (!factor) return authError(404, 'mfa_factor_not_found', 'Factor not found')
    if (req.method === 'DELETE') {
      me.factors = me.factors.filter((f) => f.id !== factorId)
      return { status: 200, body: { id: factorId } }
    }
    if (action === 'challenge') {
      return {
        status: 200,
        body: {
          id: `c-${++this.serial}`,
          type: 'totp',
          expires_at: Math.floor(this.now() / 1000) + 300,
        },
      }
    }
    if (action === 'verify') {
      if (body.code !== TOTP_CODE)
        return authError(422, 'mfa_verification_failed', 'Invalid TOTP code entered')
      factor.status = 'verified'
      return { status: 200, body: this.session(me, 'aal2') }
    }
    return authError(404, 'not_found', 'route inconnue')
  }

  // -------------------------------------------------------------------------------------------
  // PostgREST
  // -------------------------------------------------------------------------------------------

  /** is_admin() : compte listé ET session aal2. */
  private isAdmin(req: FakeRequest): boolean {
    const claims = readJwt(req.headers.authorization)
    const user = this.users.find((u) => u.id === claims?.sub)
    return Boolean(user?.admin && claims?.aal === 'aal2')
  }

  private rest(req: FakeRequest): FakeResponse {
    const route = req.path.slice('/rest/v1/'.length)
    const denied = {
      status: 403,
      body: { code: '42501', message: 'permission denied', details: null, hint: null },
    }
    if (route.startsWith('rpc/')) {
      const fn = route.slice(4)
      if (fn === 'is_admin') return { status: 200, body: this.isAdmin(req) }
      if (!this.isAdmin(req)) return denied
      if (fn === 'admin_set_playlist_status') return this.setStatus(req.body as Row)
      const challenge = this.challenges.handle(fn, (req.body ?? {}) as Row)
      if (challenge) return challenge
      if (fn === 'admin_dashboard') {
        const stats = this.stats()
        return {
          status: 200,
          body: fakeDashboard({
            now: this.now(),
            playlists: this.playlists,
            tracks: this.tracks,
            guests: this.guests,
            campaign: this.campaign,
            trackStats: stats.tracks,
            guestStats: stats.guests,
            shares: { ...FAKE_SHARES },
          }),
        }
      }
      if (fn === 'admin_import_catalog') {
        const args = (req.body ?? {}) as { p_payload?: unknown; p_dry_run?: boolean }
        const dryRun = args.p_dry_run ?? false
        const report = fakeImport(
          { projects: this.projects, tracks: this.tracks },
          args.p_payload,
          dryRun,
          (name) => Math.max(0, ...this[name].map((r) => r.id as number)) + 1,
        )
        if (report.ok && !dryRun)
          this.log('catalog_import', 'tracks', null, { ...report.projects, ...report.tracks })
        return { status: 200, body: report }
      }
      if (fn === 'admin_export_playlists') {
        const args = (req.body ?? {}) as { p_after_id?: number; p_limit?: number }
        const rows = [...this.playlists]
          .sort((x, y) => (x.id as number) - (y.id as number))
          .filter((r) => (r.id as number) > (args.p_after_id ?? 0))
          .slice(0, Math.min(Math.max(args.p_limit ?? 1000, 1), 5000))
          .map((r) => ({
            id: r.id,
            public_code: r.public_code,
            nickname: r.nickname,
            track_ids: r.track_ids,
            guest_ids: r.guest_ids,
            status: r.status,
            excluded_reason: r.excluded_reason,
            compose_duration_s: r.compose_duration_s,
            created_at: r.created_at,
          }))
        return { status: 200, body: rows }
      }
      return {
        status: 404,
        body: { code: 'PGRST202', message: 'fonction inconnue (faux Supabase)' },
      }
    }
    if (!this.isAdmin(req)) return denied

    const table = this.table(route)
    if (!table) return { status: 404, body: { code: '42P01', message: 'table inconnue' } }
    const matches = (row: Row) => this.filters(req.search).every((test) => test(row))

    if (req.method === 'GET' || req.method === 'HEAD') {
      let rows = table.filter(matches)
      rows = this.sort(rows, req.search.get('order'))
      const total = rows.length
      const offset = Number(req.search.get('offset') ?? 0)
      const limit = req.search.get('limit')
      rows = rows.slice(offset, limit ? offset + Number(limit) : undefined)
      const selected = rows.map((r) => this.project(r, req.search.get('select')))
      const headers: Record<string, string> = {
        'content-range': rows.length
          ? `${offset}-${offset + rows.length - 1}/${total}`
          : `*/${total}`,
      }
      if (req.method === 'HEAD') return { status: 200, headers }
      return this.reply(req, selected, headers)
    }
    const catalogue = { projects: this.projects, tracks: this.tracks, guests: this.guests }[route]
    if (catalogue) return this.writeCatalogue(req, route, catalogue, matches)
    if (req.method === 'POST' && route === 'blocked_terms') {
      const row = req.body as Row
      if (this.terms.some((t) => t.term === row.term))
        return {
          status: 409,
          body: { code: '23505', message: 'duplicate key value', details: null, hint: null },
        }
      this.terms.unshift({ ...row, created_at: new Date(this.now()).toISOString() })
      this.log('insert', 'blocked_terms', String(row.term), { new: row })
      return { status: 201 }
    }
    if (req.method === 'PATCH' && route === 'campaign_settings') {
      const before = { ...this.campaign }
      Object.assign(this.campaign, req.body as Row, {
        updated_at: new Date(this.now()).toISOString(),
      })
      this.log('update', 'campaign_settings', '1', { changes: this.changes(before, this.campaign) })
      return this.reply(req, [this.project(this.campaign, req.search.get('select'))])
    }
    if (req.method === 'DELETE' && route === 'blocked_terms') {
      const gone = this.terms.filter(matches)
      for (const row of gone) {
        this.terms.splice(this.terms.indexOf(row), 1)
        this.log('delete', 'blocked_terms', String(row.term), { old: row })
      }
      return { status: 204 }
    }
    return { status: 405, body: { code: 'PGRST105', message: 'méthode non prise en charge' } }
  }

  private table(route: string): Row[] | null {
    switch (route) {
      case 'playlists':
        return this.playlists
      case 'blocked_terms':
        return this.terms
      case 'campaign_settings':
        return [this.campaign]
      case 'projects':
        return this.projects
      case 'tracks':
        return this.tracks
      case 'guests':
        return this.guests
      case 'track_stats':
        return this.stats().tracks
      case 'guest_stats':
        return this.stats().guests
      case 'stats_snapshot':
        return [this.stats().snapshot]
      case 'admin_actions':
        return this.actions
      default:
        return null
    }
  }

  /** Réponse unique (Accept: vnd.pgrst.object) ou liste. */
  private reply(req: FakeRequest, rows: Row[], headers: Record<string, string> = {}): FakeResponse {
    if ((req.headers.accept ?? '').includes('vnd.pgrst.object')) {
      if (rows.length !== 1)
        return {
          status: 406,
          body: {
            code: 'PGRST116',
            message: 'JSON object requested, multiple (or no) rows returned',
          },
        }
      return { status: 200, headers, body: rows[0] }
    }
    return { status: 200, headers, body: rows }
  }

  private project(row: Row, select: string | null): Row {
    if (!select || select === '*') return { ...row }
    return Object.fromEntries(select.split(',').map((c) => [c, row[c]]))
  }

  private sort(rows: Row[], order: string | null): Row[] {
    if (!order) return rows
    const keys = order.split(',').map((part) => {
      const [column = '', direction = 'asc'] = part.split('.')
      return { column, sign: direction === 'desc' ? -1 : 1 }
    })
    return [...rows].sort((x, y) => {
      for (const { column, sign } of keys) {
        const a = x[column] as string | number
        const b = y[column] as string | number
        if (a < b) return -sign
        if (a > b) return sign
      }
      return 0
    })
  }

  private filters(search: URLSearchParams): ((row: Row) => boolean)[] {
    const reserved = new Set(['select', 'order', 'limit', 'offset'])
    const tests: ((row: Row) => boolean)[] = []
    for (const [column, expression] of search) {
      if (reserved.has(column)) continue
      const dot = expression.indexOf('.')
      const op = expression.slice(0, dot)
      const value = expression.slice(dot + 1)
      if (op === 'eq') tests.push((row) => String(row[column]) === value)
      if (op === 'neq') tests.push((row) => String(row[column]) !== value)
      if (op === 'in') {
        const set = new Set(
          value
            .replace(/^\(|\)$/g, '')
            .split(',')
            .map((v) => v.replace(/^"|"$/g, '')),
        )
        tests.push((row) => set.has(String(row[column])))
      }
      if (op === 'gte') tests.push((row) => String(row[column]) >= value)
      if (op === 'ilike') {
        const pattern = value.replace(
          /\\([\\%_])|([.*+?^${}()|[\]\\])|%|_/g,
          (m, escaped: string | undefined, special: string | undefined) => {
            if (escaped) return `\\${escaped}`
            if (special) return `\\${special}`
            return m === '%' ? '.*' : '.'
          },
        )
        const re = new RegExp(`^${pattern}$`, 'i')
        tests.push((row) => re.test(String(row[column])))
      }
    }
    return tests
  }

  private changes(before: Row, after: Row): Row {
    const out: Row = {}
    for (const key of Object.keys(after)) {
      if (key === 'updated_at') continue
      if (JSON.stringify(before[key]) !== JSON.stringify(after[key]))
        out[key] = [before[key], after[key]]
    }
    return out
  }

  /** Projets, titres et guests : insertion, mise à jour, suppression, journalisées. */
  private writeCatalogue(
    req: FakeRequest,
    route: string,
    table: Row[],
    matches: (row: Row) => boolean,
  ): FakeResponse {
    const select = req.search.get('select')
    if (req.method === 'POST') {
      const row: Row = {
        ...(req.body as Row),
        id: Math.max(0, ...table.map((r) => r.id as number)) + 1,
      }
      table.push(row)
      this.log('insert', route, String(row.id), { new: row })
      return select
        ? { ...this.reply(req, [this.project(row, select)]), status: 201 }
        : { status: 201 }
    }
    if (req.method === 'PATCH') {
      const hit = table.filter(matches)
      for (const row of hit) {
        const before = { ...row }
        Object.assign(row, req.body as Row)
        this.log('update', route, String(row.id), { changes: this.changes(before, row) })
      }
      return select
        ? this.reply(
            req,
            hit.map((r) => this.project(r, select)),
          )
        : { status: 204 }
    }
    if (req.method === 'DELETE') {
      const hit = table.filter(matches)
      const column = route === 'tracks' ? 'track_ids' : route === 'guests' ? 'guest_ids' : null
      for (const row of hit) {
        if (
          column &&
          this.playlists.some((p) => (p[column] as number[]).includes(row.id as number))
        )
          return { status: 400, body: { code: 'P0001', message: 'HUTE_ITEM_REFERENCED' } }
        if (route === 'projects' && this.tracks.some((t) => t.project_id === row.id))
          return { status: 409, body: { code: '23503', message: 'foreign key violation' } }
      }
      for (const row of hit) {
        table.splice(table.indexOf(row), 1)
        this.log('delete', route, String(row.id), { old: row })
      }
      return { status: 204 }
    }
    return { status: 405, body: { code: 'PGRST105', message: 'méthode non prise en charge' } }
  }

  private setStatus(args: Row): FakeResponse {
    const row = this.playlists.find((p) => p.public_code === args.p_code)
    if (!row) return { status: 400, body: { code: 'P0001', message: 'HUTE_NOT_FOUND' } }
    if (args.p_status === 'excluded') {
      if (!args.p_reason)
        return { status: 400, body: { code: 'P0001', message: 'HUTE_REASON_INVALID' } }
      Object.assign(row, {
        status: 'excluded',
        excluded_reason: args.p_reason,
        excluded_comment: args.p_comment ?? null,
        excluded_at: new Date(this.now()).toISOString(),
      })
      this.log('playlist_exclude', 'playlists', String(args.p_code), {
        reason: args.p_reason,
        comment: args.p_comment ?? null,
      })
    } else {
      this.log('playlist_restore', 'playlists', String(args.p_code), {})
      Object.assign(row, {
        status: 'valid',
        excluded_reason: null,
        excluded_comment: null,
        excluded_at: null,
      })
    }
    return { status: 200, body: { code: args.p_code, status: args.p_status } }
  }
}
