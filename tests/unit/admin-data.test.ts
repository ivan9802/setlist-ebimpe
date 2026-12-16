// Données de l'administration (maquettes A5 à A7) : requêtes PostgREST, état de la campagne, test
// d'un terme interdit (miroir de la migration 0002) et contrôles du formulaire de campagne.
import { describe, expect, it } from 'vitest'
import moderationSql from '../../supabase/migrations/20261128000200_moderation.sql?raw'
import {
  addBlockedTerm,
  campaignRowPatch,
  campaignState,
  failureOf,
  getCampaign,
  getCatalogNames,
  likeEscape,
  listBlockedTerms,
  listPlaylists,
  manualPatch,
  recentNicknames,
  removeBlockedTerm,
  searchTarget,
  setPlaylistStatus,
  updateCampaign,
  type Campaign,
} from '../../src/features/admin/data.ts'
import {
  LOOKALIKE_FROM,
  LOOKALIKE_TO,
  blockedNicknames,
  isBlockedBy,
  isEmptyTerm,
  squash,
} from '../../src/features/admin/termTest.ts'
import { fromLocalInput, toLocalInput, validate } from '../../src/pages/admin/CampaignPage.tsx'
import { FakeSupabase } from '../fixtures/admin.ts'
import { adminSession, fakeClient } from './admin-client.ts'

const NOW = Date.parse('2026-12-10T12:00:00Z')
const HOUR = 3600 * 1000

describe('set-lists', () => {
  it('liste paginée, la plus récente d’abord, avec le total', async () => {
    const db = await adminSession(new FakeSupabase(() => NOW))
    const page = await listPlaylists({ search: '', status: 'all', period: 'all', page: 0 }, NOW, db)
    if (!page.ok) throw new Error(page.failure)
    expect(page.value.total).toBe(120)
    expect(page.value.rows).toHaveLength(50)
    const dates = page.value.rows.map((r) => r.createdAt)
    expect([...dates].sort().reverse()).toEqual(dates)
    const third = await listPlaylists(
      { search: '', status: 'all', period: 'all', page: 2 },
      NOW,
      db,
    )
    expect(third.ok && third.value.rows).toHaveLength(20)
  })

  it('filtres : statut, période, pseudo (sans motif LIKE) et code exact', async () => {
    const fake = new FakeSupabase(() => NOW)
    const db = await adminSession(fake)
    const q = { search: '', status: 'all', period: 'all', page: 0 } as const
    const excluded = await listPlaylists({ ...q, status: 'excluded' }, NOW, db)
    expect(excluded.ok && excluded.value.rows.map((r) => r.nickname)).toEqual(['SPAM_9912'])
    const day = await listPlaylists({ ...q, period: '24h' }, NOW, db)
    expect(day.ok && day.value.total).toBe(39)
    const spam = await listPlaylists({ ...q, search: 'spam' }, NOW, db)
    expect(spam.ok && spam.value.total).toBe(2)
    // « _ » est un caractère comme un autre, pas un joker : « _ltra » ne trouve pas « Ultra ».
    const underscore = await listPlaylists({ ...q, search: '_ltra' }, NOW, db)
    expect(underscore.ok && underscore.value.total).toBe(0)
    const code = String(fake.playlists[5]?.public_code)
    const byCode = await listPlaylists({ ...q, search: code.toLowerCase() }, NOW, db)
    expect(byCode.ok && byCode.value.rows.map((r) => r.code)).toEqual([code])
  })

  it('reconnaît un code public complet, sinon cherche dans les pseudos', () => {
    expect(searchTarget('  ')).toBeNull()
    expect(searchTarget('k7qm2xh9pa')).toEqual({ code: 'K7QM2XH9PA' })
    expect(searchTarget('K7QM2XH9P')).toEqual({ nickname: 'K7QM2XH9P' })
    expect(likeEscape('50%_a\\b')).toBe('50\\%\\_a\\\\b')
  })

  it('exclusion avec motif, puis rétablissement', async () => {
    const fake = new FakeSupabase(() => NOW)
    const db = await adminSession(fake)
    const code = String(fake.playlists[3]?.public_code)
    const excluded = await setPlaylistStatus(
      code,
      { status: 'excluded', reason: 'insulting', comment: '  pseudo injurieux  ' },
      db,
    )
    expect(excluded.ok).toBe(true)
    expect(fake.playlists[3]).toMatchObject({
      status: 'excluded',
      excluded_reason: 'insulting',
      excluded_comment: 'pseudo injurieux',
    })
    expect((await setPlaylistStatus(code, { status: 'valid' }, db)).ok).toBe(true)
    expect(fake.playlists[3]).toMatchObject({ status: 'valid', excluded_reason: null })
    const missing = await setPlaylistStatus('ZZZZZZZZZZ', { status: 'valid' }, db)
    expect(missing).toEqual({ ok: false, failure: 'not_found' })
  })

  it('noms des titres et des guests pour « Voir »', async () => {
    const names = await getCatalogNames(await adminSession())
    if (!names.ok) throw new Error(names.failure)
    expect(names.value.tracks.get(1)?.title).toBeTruthy()
    expect(names.value.guests.size).toBeGreaterThan(0)
  })

  it('sans session aal2, la base refuse tout (RLS)', async () => {
    const result = await listPlaylists(
      { search: '', status: 'all', period: 'all', page: 0 },
      NOW,
      fakeClient(),
    )
    expect(result).toEqual({ ok: false, failure: 'forbidden' })
  })
})

describe('campagne', () => {
  const base: Campaign = {
    campaignName: 'C',
    eventLabel: 'E',
    eventDate: null,
    isOpen: true,
    opensAt: new Date(NOW - HOUR).toISOString(),
    closesAt: new Date(NOW + HOUR).toISOString(),
    maxTracks: 20,
    maxGuests: 5,
    noticeVersion: '1.0',
    updatedAt: '',
  }

  it('état calculé comme private.campaign_is_open', () => {
    expect(campaignState(base, NOW)).toBe('open')
    expect(campaignState({ ...base, isOpen: false }, NOW)).toBe('closed')
    expect(campaignState({ ...base, opensAt: new Date(NOW + HOUR).toISOString() }, NOW)).toBe(
      'scheduled',
    )
    expect(campaignState({ ...base, closesAt: new Date(NOW - 1).toISOString() }, NOW)).toBe('ended')
    expect(campaignState({ ...base, opensAt: null, closesAt: null }, NOW)).toBe('open')
  })

  it('ouverture manuelle : l’emporte sur la programmation ; clôture : drapeau baissé', () => {
    expect(manualPatch(base, false, NOW)).toEqual({ isOpen: false })
    const ended = { ...base, isOpen: false, closesAt: new Date(NOW - HOUR).toISOString() }
    expect(manualPatch(ended, true, NOW)).toEqual({ isOpen: true, closesAt: null })
    const later = { ...base, isOpen: false, opensAt: new Date(NOW + HOUR).toISOString() }
    expect(manualPatch(later, true, NOW)).toEqual({ isOpen: true, opensAt: null })
    expect(campaignState({ ...ended, ...manualPatch(ended, true, NOW) }, NOW)).toBe('open')
  })

  it('lecture et mise à jour, colonnes en snake_case', async () => {
    const fake = new FakeSupabase(() => NOW)
    const db = await adminSession(fake)
    const read = await getCampaign(db)
    expect(read.ok && read.value.maxTracks).toBe(20)
    expect(campaignRowPatch({ noticeVersion: '1.1', closesAt: null })).toEqual({
      notice_version: '1.1',
      closes_at: null,
    })
    const updated = await updateCampaign({ noticeVersion: '1.1', isOpen: false }, db)
    expect(updated.ok && updated.value).toMatchObject({ noticeVersion: '1.1', isOpen: false })
    expect(fake.campaign).toMatchObject({ notice_version: '1.1', is_open: false })
  })

  it('formulaire : contrôles alignés sur campaign_settings', () => {
    const form = {
      campaignName: ' HUTE ',
      eventLabel: 'Concert',
      eventDate: '2026-12-26',
      noticeVersion: '1.2.3',
      opensAt: '2026-12-01T10:00',
      closesAt: '2026-12-26T12:00',
      maxTracks: '20',
      maxGuests: '0',
    }
    expect(validate(form).patch).toEqual({
      campaignName: 'HUTE',
      eventLabel: 'Concert',
      eventDate: '2026-12-26',
      noticeVersion: '1.2.3',
      opensAt: '2026-12-01T10:00:00.000Z',
      closesAt: '2026-12-26T12:00:00.000Z',
      maxTracks: 20,
      maxGuests: 0,
    })
    const bad = validate({
      ...form,
      campaignName: ' ',
      noticeVersion: '1.x',
      maxTracks: '31',
      maxGuests: '-1',
      closesAt: '2026-11-30T10:00',
    })
    expect(bad.patch).toBeNull()
    expect(Object.keys(bad.errors).sort()).toEqual(
      ['campaignName', 'closesAt', 'maxGuests', 'maxTracks', 'noticeVersion'].sort(),
    )
  })

  it('formulaire : plafonds de 30 titres et 10 guests acceptés, 11 guests refusé (DEF-29)', () => {
    const form = {
      campaignName: 'HUTE',
      eventLabel: 'Concert',
      eventDate: '',
      noticeVersion: '1.0',
      opensAt: '',
      closesAt: '',
      maxTracks: '30',
      maxGuests: '10',
    }
    expect(validate(form).patch).toMatchObject({ maxTracks: 30, maxGuests: 10 })
    expect(Object.keys(validate({ ...form, maxGuests: '11' }).errors)).toEqual(['maxGuests'])
  })

  it('heures d’Abidjan (GMT) dans les champs date et heure', () => {
    expect(toLocalInput('2026-12-01T10:00:00Z')).toBe('2026-12-01T10:00')
    expect(toLocalInput(null)).toBe('')
    expect(fromLocalInput('2026-12-01T10:00')).toBe('2026-12-01T10:00:00.000Z')
    expect(fromLocalInput('')).toBeNull()
  })
})

describe('termes interdits', () => {
  it('liste, ajout (forme normalisée), doublon refusé, retrait', async () => {
    const fake = new FakeSupabase(() => NOW)
    const db = await adminSession(fake)
    const before = await listBlockedTerms(db)
    expect(before.ok && before.value.length).toBe(8)
    expect(
      await addBlockedTerm({ term: '  Spam ', mode: 'substring', category: 'usurpation' }, db),
    ).toEqual({
      ok: true,
      value: null,
    })
    expect(fake.terms[0]).toMatchObject({
      term: 'spam',
      match_mode: 'substring',
      category: 'usurpation',
    })
    expect(await addBlockedTerm({ term: 'spam', mode: 'word', category: '' }, db)).toEqual({
      ok: false,
      failure: 'conflict',
    })
    expect((await removeBlockedTerm('spam', db)).ok).toBe(true)
    expect(fake.terms.some((t) => t.term === 'spam')).toBe(false)
    const recent = await recentNicknames(db)
    expect(recent.ok && recent.value).toHaveLength(120)
  })

  it('forme comprimée identique à la base (docs/moderation §1.1)', () => {
    expect(squash('C0nn4rd', true)).toBe('connard')
    expect(squash('c.o.n.n.a.r.d', true)).toBe('connard')
    expect(squash('connnnard', false)).toBe('connard')
    expect(squash('KKK', false)).toBe('kk')
    expect(squash('Éclaté', false)).toBe('eclate')
    expect(squash('Cœur', true)).toBe('coeur')
  })

  it('repère un terme que la base refuserait (HUTE_TERM_EMPTY)', () => {
    // Le trigger ne retire la ponctuation qu'en mode « contenu ».
    expect(isEmptyTerm('***', 'substring')).toBe(true)
    expect(isEmptyTerm('- . _', 'substring')).toBe(true)
    expect(isEmptyTerm('***', 'word')).toBe(false)
    // Sosies : « @ » et « $ » se lisent comme des lettres, le terme n'est donc pas vide.
    expect(isEmptyTerm('@$', 'substring')).toBe(false)
    expect(isEmptyTerm('c.o.n', 'substring')).toBe(false)
  })

  it('les exemples du document de modération', () => {
    expect(isBlockedBy('Confiance_225', 'con', 'word')).toBe(false)
    expect(isBlockedBy('Le_Con', 'con', 'word')).toBe(true)
    expect(isBlockedBy('C0nn4rd', 'connard', 'substring')).toBe(true)
    expect(isBlockedBy('Badminton_Fan', 'admin', 'word')).toBe(false)
    expect(isBlockedBy('Technique', 'nique', 'word')).toBe(false)
    expect(isBlockedBy('HIMRA_Officiel', 'officiel', 'substring')).toBe(true)
    expect(isBlockedBy('Team Himra', 'connard', 'substring')).toBe(false)
    expect(isBlockedBy('x', '   ', 'substring')).toBe(false)
  })

  it('test sur les derniers pseudos : sans doublon, dans l’ordre', () => {
    expect(
      blockedNicknames(
        ['Badminton_Fan', 'Admin225', 'Badminton_Fan', 'ULTRA'],
        'admin',
        'substring',
      ),
    ).toEqual(['Badminton_Fan', 'Admin225'])
  })

  it('les sosies de chiffres et de symboles sont ceux de la migration 0002', () => {
    const sql = moderationSql
    expect(sql).toContain(`'${LOOKALIKE_FROM}', '${LOOKALIKE_TO}'`)
    expect(sql).toContain("regexp_split_to_table(p_nickname, $re$[ _.'-]+$re$)")
    expect(sql).toContain("regexp_replace(v, '(.)\\1\\1+', '\\1\\1', 'g')")
  })
})

describe('erreurs PostgREST', () => {
  it('traduit les codes SQL en raisons affichables', () => {
    expect(failureOf({ code: '42501', message: 'permission denied' })).toBe('forbidden')
    expect(failureOf({ code: '23505', message: 'duplicate' })).toBe('conflict')
    expect(failureOf({ code: '23514', message: 'check' })).toBe('invalid')
    expect(failureOf({ code: 'P0001', message: 'HUTE_NOT_FOUND' })).toBe('not_found')
    expect(failureOf({ code: '', message: 'TypeError: Failed to fetch' })).toBe('network')
    expect(failureOf({ code: 'XX000', message: 'boom' })).toBe('unknown')
  })
})
