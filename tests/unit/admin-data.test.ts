// Données de l'administration (maquettes A5 et A7) : requêtes PostgREST, état de la campagne
// et contrôles du formulaire de campagne.
import { describe, expect, it } from 'vitest'
import {
  campaignRowPatch,
  campaignState,
  failureOf,
  getCampaign,
  getCatalogNames,
  likeEscape,
  listPlaylists,
  manualPatch,
  searchTarget,
  setPlaylistStatus,
  updateCampaign,
  type Campaign,
} from '../../src/features/admin/data.ts'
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
      maxTracks: '21',
      maxGuests: '-1',
      closesAt: '2026-11-30T10:00',
    })
    expect(bad.patch).toBeNull()
    expect(Object.keys(bad.errors).sort()).toEqual(
      ['campaignName', 'closesAt', 'maxGuests', 'maxTracks', 'noticeVersion'].sort(),
    )
  })

  it('heures d’Abidjan (GMT) dans les champs date et heure', () => {
    expect(toLocalInput('2026-12-01T10:00:00Z')).toBe('2026-12-01T10:00')
    expect(toLocalInput(null)).toBe('')
    expect(fromLocalInput('2026-12-01T10:00')).toBe('2026-12-01T10:00:00.000Z')
    expect(fromLocalInput('')).toBeNull()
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
