// Journal (maquette A8) et exports CSV (maquette A9, CA-19) sur le faux Supabase.
import { describe, expect, it } from 'vitest'
import {
  PLAYLIST_HEADER,
  csvCell,
  exportPlaylists,
  exportRankings,
  toCsv,
} from '../../src/features/admin/exportCsv.ts'
import { listJournal, type JournalEntry } from '../../src/features/admin/journal.ts'
import { saveRow } from '../../src/features/admin/catalog.ts'
import { setPlaylistStatus } from '../../src/features/admin/data.ts'
import { describeEntry } from '../../src/pages/admin/JournalPage.tsx'
import { FakeSupabase } from '../fixtures/admin.ts'
import { adminSession } from './admin-client.ts'

const NOW = Date.parse('2026-12-10T12:00:00Z')

describe('CSV', () => {
  it('neutralise les cellules qui commencent comme une formule (CA-19)', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+225 07')).toBe("'+225 07")
    expect(csvCell('-1')).toBe("'-1")
    expect(csvCell('@ULTRA')).toBe("'@ULTRA")
    expect(csvCell('\tcaché')).toBe("'\tcaché")
    expect(csvCell('ULTRA_225')).toBe('ULTRA_225')
    // Un nombre reste un nombre, même négatif.
    expect(csvCell(-1)).toBe('-1')
    expect(csvCell(null)).toBe('')
  })

  it('guillemets pour « ; », les guillemets et les retours à la ligne ; BOM et CRLF', () => {
    expect(csvCell('a;b')).toBe('"a;b"')
    expect(csvCell('dit "oui"')).toBe('"dit ""oui"""')
    expect(
      toCsv([
        ['a', 1],
        ['b', null],
      ]),
    ).toBe('﻿a;1\r\nb;\r\n')
  })

  it('export des set-lists : valides seules par défaut, exclues sur demande', async () => {
    const db = await adminSession(new FakeSupabase(() => NOW))
    const valid = await exportPlaylists(false, db)
    if (!valid.ok) throw new Error(valid.failure)
    expect(valid.value.count).toBe(119)
    const lines = valid.value.csv.replace('﻿', '').trim().split('\r\n')
    expect(lines[0]?.split(';')).toEqual(PLAYLIST_HEADER)
    expect(lines).toHaveLength(120)
    expect(lines.slice(1).some((l) => l.includes(';exclue;'))).toBe(false)
    const all = await exportPlaylists(true, db)
    expect(all.ok && all.value.count).toBe(120)
    expect(all.ok && all.value.csv).toContain(';exclue;automated;')
    // Titres et guests en clair, dans l'ordre de la set-list ; lignes par identifiant croissant.
    expect(lines.find((l) => l.startsWith('K7QM2XH9PA;'))).toMatch(
      /^K7QM2XH9PA;ULTRA_225;\d{4}-\d{2}-\d{2} \d{2}:\d{2};valide;;\d+;Éclaté;/,
    )
  })

  it('export des classements : titres, guests et projets, du plus choisi au moins choisi', async () => {
    const db = await adminSession(new FakeSupabase(() => NOW))
    const result = await exportRankings(db)
    if (!result.ok) throw new Error(result.failure)
    const lines = result.value.csv.replace('﻿', '').trim().split('\r\n')
    expect(lines[0]).toBe('classement;rang;nom;projet;selections;premieres_positions;pourcentage')
    expect(lines[1]).toMatch(/^titres;1;Éclaté;Album Fictif;\d+;\d+;[\d.]+$/)
    expect(lines.some((l) => l.startsWith('guests;1;'))).toBe(true)
    expect(lines.some((l) => l.startsWith('projets;1;Album Fictif;'))).toBe(true)
    expect(result.value.computedAt).toBeTruthy()
  })
})

describe('journal', () => {
  it('liste du plus récent au plus ancien, filtres par action et par période', async () => {
    const fake = new FakeSupabase(() => NOW)
    const db = await adminSession(fake)
    await saveRow('tracks', { title: 'Éclaté (live)' }, 1, db)
    await setPlaylistStatus(
      String(fake.playlists[5]?.public_code),
      { status: 'excluded', reason: 'insulting', comment: '' },
      db,
    )
    const all = await listJournal({ group: 'all', period: 'all', page: 0 }, NOW, db)
    if (!all.ok) throw new Error(all.failure)
    expect(all.value.total).toBe(5)
    expect(all.value.entries[0]?.action).toBe('playlist_exclude')
    const catalog = await listJournal({ group: 'catalog', period: 'all', page: 0 }, NOW, db)
    expect(catalog.ok && catalog.value.entries.map((e) => e.table)).toEqual(['tracks'])
    const day = await listJournal({ group: 'all', period: '24h', page: 0 }, NOW, db)
    expect(day.ok && day.value.total).toBe(3)
  })

  const entry = (patch: Partial<JournalEntry>): JournalEntry => ({
    id: 1,
    at: '2026-11-26T21:40:00Z',
    action: 'update',
    table: 'tracks',
    targetId: '5',
    details: {},
    ...patch,
  })

  it('décrit chaque action en français (maquette A8)', () => {
    const names = {
      tracks: new Map([[5, { title: 'STRIP', featuredArtists: null }]]),
      guests: new Map(),
    }
    expect(
      describeEntry(
        entry({
          action: 'playlist_exclude',
          table: 'playlists',
          targetId: '7Q2M8KXV4D',
          details: { reason: 'automated', comment: 'Rafale de 40 dépôts en 2 minutes.' },
        }),
        names,
      ),
    ).toEqual({
      action: 'Exclusion',
      target: 'Set-list 7Q2M8KXV4D',
      detail: 'Motif : Soumission automatisée. « Rafale de 40 dépôts en 2 minutes. »',
    })
    expect(
      describeEntry(
        entry({
          details: {
            changes: { featured_artists: [null, 'Gazo'], track_type: ['solo', 'collaboration'] },
            origin: 'api',
          },
        }),
        names,
      ),
    ).toEqual({
      action: 'Titre modifié',
      target: 'STRIP',
      detail: 'Invités : — → Gazo · type : solo → collaboration',
    })
    expect(
      describeEntry(
        entry({
          action: 'insert',
          table: 'blocked_terms',
          targetId: 'bangala',
          details: { new: { term: 'bangala', match_mode: 'substring', category: 'injure_locale' } },
        }),
        names,
      ),
    ).toEqual({
      action: 'Terme ajouté',
      target: 'Termes interdits',
      detail: '« bangala » · contenu · Injure (nouchi)',
    })
    expect(
      describeEntry(
        entry({
          table: 'campaign_settings',
          targetId: '1',
          details: { changes: { is_open: [false, true] }, origin: 'sql' },
        }),
        names,
      ),
    ).toEqual({
      action: 'Campagne ouverte',
      target: 'Campagne',
      detail: 'ouverte : non → oui (console SQL)',
    })
    expect(
      describeEntry(
        entry({ action: 'playlist_restore', table: 'playlists', targetId: 'M8XQ2VZK7H' }),
        names,
      ),
    ).toEqual({
      action: 'Rétablissement',
      target: 'Set-list M8XQ2VZK7H',
      detail: 'Exclusion annulée.',
    })
    expect(
      describeEntry(
        entry({
          action: 'delete',
          table: 'guests',
          targetId: '9',
          details: { old: { artist_name: 'M24' } },
        }),
        names,
      ),
    ).toEqual({
      action: 'Guest supprimé',
      target: 'M24',
      detail: 'Suppression.',
    })
  })
})
