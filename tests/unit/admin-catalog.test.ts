// Catalogue et guests de l'administration (maquettes A3 et A4) : formulaires alignés sur les
// contraintes des tables, écritures et ordre des guests sur le faux Supabase.
import { describe, expect, it } from 'vitest'
import {
  deleteRow,
  guestForm,
  guestRow,
  listGuests,
  listProjects,
  listTracks,
  moveGuest,
  projectForm,
  projectRow,
  saveRow,
  trackForm,
  trackRow,
} from '../../src/features/admin/catalog.ts'
import { FakeSupabase } from '../fixtures/admin.ts'
import { adminSession } from './admin-client.ts'

describe('formulaires du catalogue', () => {
  it('titre : champs nettoyés, vides en null, contrôles des contraintes', () => {
    const form = {
      ...trackForm(null),
      title: '  Strip ',
      projectId: '1',
      featuredArtists: ' ',
      year: '2026',
      durationS: '185',
    }
    expect(trackRow(form).row).toEqual({
      project_id: 1,
      title: 'Strip',
      track_type: 'solo',
      featured_artists: null,
      release_year: 2026,
      duration_seconds: 185,
      cover_url: null,
      is_active: true,
      display_order: null,
    })
    const bad = trackRow({
      ...form,
      title: '',
      year: '1980',
      durationS: '0',
      coverUrl: 'http://x',
      displayOrder: '1.5',
    })
    expect(bad.row).toBeNull()
    expect(bad.errors).toEqual({
      title: 'required',
      year: 'year',
      durationS: 'positive',
      coverUrl: 'image',
      displayOrder: 'integer',
    })
  })

  it('projet et guest : longueurs et adresses https', () => {
    expect(projectRow({ ...projectForm(null), name: 'x'.repeat(121) }).errors).toEqual({
      name: 'too_long',
    })
    expect(guestRow({ ...guestForm(null), name: 'Gazo', imageUrl: 'ftp://x' }).errors).toEqual({
      imageUrl: 'image',
    })
    expect(
      guestRow({
        ...guestForm(null),
        name: 'Gazo',
        imageUrl: '/images/guests/gazo.webp',
        referenceUrl: '/images/x.webp',
      }).errors,
    ).toEqual({ referenceUrl: 'https' })
    expect(guestRow({ ...guestForm(null), name: ' Gazo ', category: 'Rap' }).row).toMatchObject({
      artist_name: 'Gazo',
      category: 'Rap',
      image_url: null,
      is_active: true,
    })
  })
})

describe('portrait validé pour les images partagées (DEF-34)', () => {
  const NOW = () => '2026-12-16T10:00:00.000Z'
  const base = { ...guestForm(null), name: 'Kadja', imageUrl: '/images/guests/kadja.webp' }
  const saved = {
    id: 1,
    name: 'Kadja',
    category: null,
    description: null,
    imageUrl: '/images/guests/kadja.webp',
    imageSource: 'Photo officielle',
    imageValidatedAt: '2026-12-12T08:00:00.000Z',
    referenceUrl: null,
    isActive: true,
    displayOrder: 1,
    selections: 0,
  }

  it('valider demande un portrait et sa source', () => {
    expect(guestRow({ ...base, imageValidated: true }, null, NOW).errors).toEqual({
      imageSource: 'required',
    })
    expect(
      guestRow({ ...base, imageUrl: '', imageValidated: true, imageSource: 'x' }, null, NOW).errors,
    ).toEqual({ imageValidated: 'validation_needs_image' })
  })

  it('date de validation : gardée si le portrait ne change pas, du jour sinon, vide sans validation', () => {
    expect(guestRow(guestForm(saved), saved, NOW).row?.image_validated_at).toBe(
      '2026-12-12T08:00:00.000Z',
    )
    expect(
      guestRow({ ...guestForm(saved), imageUrl: '/images/guests/autre.webp' }, saved, NOW).row
        ?.image_validated_at,
    ).toBe('2026-12-16T10:00:00.000Z')
    expect(guestRow({ ...guestForm(saved), imageValidated: false }, saved, NOW).row).toMatchObject({
      image_validated_at: null,
      image_source: 'Photo officielle',
    })
  })
})

describe('catalogue sur le faux Supabase', () => {
  it('liste les titres avec leur nombre de set-lists, dans l’ordre d’affichage', async () => {
    const db = await adminSession()
    const tracks = await listTracks(db)
    if (!tracks.ok) throw new Error(tracks.failure)
    expect(tracks.value).toHaveLength(25)
    expect(tracks.value[0]).toMatchObject({ id: 1, title: 'Éclaté' })
    expect(tracks.value[0]?.selections).toBeGreaterThan(0)
    expect(tracks.value.find((tr) => tr.id === 25)?.selections).toBe(0)
    const projects = await listProjects(db)
    expect(projects.ok && projects.value.map((p) => p.name)).toEqual([
      'Album Fictif',
      'EP Imaginaire',
      'Single Test',
    ])
  })

  it('ajoute, modifie, puis supprime un titre jamais choisi ; refuse un titre choisi', async () => {
    const fake = new FakeSupabase()
    const db = await adminSession(fake)
    const { row } = trackRow({ ...trackForm(null), title: 'Nouveau' })
    if (!row) throw new Error('formulaire refusé')
    expect((await saveRow('tracks', row, null, db)).ok).toBe(true)
    const added = fake.tracks.find((tr) => tr.title === 'Nouveau')
    expect(added).toBeDefined()
    expect((await saveRow('tracks', { is_active: false }, Number(added?.id), db)).ok).toBe(true)
    expect(added?.is_active).toBe(false)
    expect((await deleteRow('tracks', Number(added?.id), db)).ok).toBe(true)
    expect(fake.tracks.some((tr) => tr.title === 'Nouveau')).toBe(false)
    expect(await deleteRow('tracks', 1, db)).toEqual({ ok: false, failure: 'referenced' })
    expect(await deleteRow('projects', 1, db)).toEqual({ ok: false, failure: 'referenced' })
  })

  it('chaque écriture est inscrite au journal', async () => {
    const fake = new FakeSupabase()
    const db = await adminSession(fake)
    const before = fake.actions.length
    await saveRow(
      'guests',
      { artist_name: 'Nouveau guest', is_active: true, display_order: 9 },
      null,
      db,
    )
    await saveRow('tracks', { title: 'Éclaté (live)' }, 1, db)
    expect(fake.actions.slice(before).map((x) => [x.action, x.target_table])).toEqual([
      ['insert', 'guests'],
      ['update', 'tracks'],
    ])
    expect(fake.actions.at(-1)?.details).toEqual({
      changes: { title: ['Éclaté', 'Éclaté (live)'] },
    })
  })

  it('monter un guest échange sa place avec le précédent', async () => {
    const fake = new FakeSupabase()
    const db = await adminSession(fake)
    const guests = await listGuests(db)
    if (!guests.ok) throw new Error(guests.failure)
    expect((await moveGuest(guests.value, 3, -1, db)).ok).toBe(true)
    const after = await listGuests(db)
    expect(after.ok && after.value.slice(0, 3).map((g) => g.id)).toEqual([1, 3, 2])
    // Le premier ne monte pas, le dernier ne descend pas.
    expect(await moveGuest(guests.value, 1, -1, db)).toEqual({ ok: true, value: null })
  })
})
