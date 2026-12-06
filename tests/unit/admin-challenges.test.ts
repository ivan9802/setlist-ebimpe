// Défis quotidiens, administration (ADR-010, contrats-defis.md §4) : procédures sur le faux
// Supabase, traduction des erreurs de la base, actions proposées selon l'état, journal.
import { describe, expect, it } from 'vitest'
import {
  availableActions,
  challengeErrorOf,
  listChallenges,
  saveChallenge,
  transitionChallenge,
} from '../../src/features/admin/challenges.ts'
import { describeEntry } from '../../src/pages/admin/JournalPage.tsx'
import { FakeSupabase } from '../fixtures/admin.ts'
import { adminSession, fakeClient } from './admin-client.ts'

const NOW = Date.parse('2026-12-10T12:00:00Z')
const HOUR = 3600 * 1000
const iso = (ms: number) => new Date(ms).toISOString()

async function setup() {
  const fake = new FakeSupabase(() => NOW)
  return { fake, db: await adminSession(fake) }
}

describe('traduction des erreurs de la base', () => {
  it('codes propres aux défis, avec le champ visé quand la base le donne', () => {
    expect(
      challengeErrorOf({ code: 'P0001', message: 'HUTE_CHALLENGE_OVERLAP', details: '' }),
    ).toEqual({ failure: 'overlap' })
    expect(
      challengeErrorOf({
        code: 'P0001',
        message: 'HUTE_CHALLENGE_INVALID',
        details: '{"field":"endsAt"}',
      }),
    ).toEqual({ failure: 'invalid', field: 'endsAt' })
    expect(
      challengeErrorOf({ code: 'P0001', message: 'HUTE_CHALLENGE_HAS_ENTRIES', details: '' }),
    ).toEqual({ failure: 'has_entries' })
  })

  it('les autres erreurs suivent la règle commune de l’admin', () => {
    expect(challengeErrorOf({ code: '42501', message: 'HUTE_FORBIDDEN', details: '' })).toEqual({
      failure: 'forbidden',
    })
    expect(challengeErrorOf({ code: '', message: 'TypeError: fetch failed', details: '' })).toEqual(
      { failure: 'network' },
    )
  })
})

describe('actions proposées selon l’état', () => {
  const none = { valid: 0, excluded: 0 }
  it.each([
    ['draft', none, { edit: true, publish: true, close: false, cancel: true }],
    ['scheduled', none, { edit: true, publish: false, close: false, cancel: true }],
    ['active', none, { edit: true, publish: false, close: true, cancel: true }],
    ['completed', none, { edit: false, publish: false, close: false, cancel: false }],
    ['cancelled', none, { edit: false, publish: false, close: false, cancel: false }],
    [
      'scheduled',
      { valid: 0, excluded: 1 },
      { edit: true, publish: false, close: false, cancel: false },
    ],
  ] as const)('%s', (status, participations, expected) => {
    expect(availableActions({ status, participations })).toEqual(expected)
  })
})

describe('procédures admin_*_challenge sur le faux Supabase', () => {
  it('liste : le plus récent d’abord, état calculé et set-lists rattachées', async () => {
    const { db } = await setup()
    const result = await listChallenges(db)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.map((c) => [c.id, c.status])).toEqual([
      [2, 'active'],
      [1, 'completed'],
    ])
    expect(result.value[0]?.participations.valid).toBeGreaterThan(0)
  })

  it('un compte sans droit d’administration est refusé', async () => {
    const result = await listChallenges(fakeClient())
    expect(result).toEqual({ ok: false, error: { failure: 'forbidden' } })
  })

  it('création en brouillon, puis publication sur un créneau libre', async () => {
    const { db, fake } = await setup()
    const created = await saveChallenge(
      {
        id: null,
        title: '  Le titre de la fin  ',
        description: 'Celui qui doit fermer le concert.',
        startsAt: iso(NOW + 20 * HOUR),
        endsAt: iso(NOW + 44 * HOUR),
      },
      db,
    )
    expect(created.ok && created.value.status).toBe('draft')
    if (!created.ok) return
    expect(created.value.title).toBe('Le titre de la fin')

    const published = await transitionChallenge(created.value.id, 'publish', db)
    expect(published.ok && published.value.status).toBe('scheduled')
    expect(fake.actions.at(-1)).toMatchObject({
      action: 'update',
      target_table: 'challenges',
      details: { changes: { state: ['draft', 'scheduled'] } },
    })
  })

  it('publication refusée sur un créneau déjà pris', async () => {
    const { db } = await setup()
    const created = await saveChallenge(
      {
        id: null,
        title: 'Doublon',
        description: 'Même créneau que le défi en cours.',
        startsAt: iso(NOW),
        endsAt: iso(NOW + HOUR),
      },
      db,
    )
    if (!created.ok) throw new Error('création attendue')
    expect(await transitionChallenge(created.value.id, 'publish', db)).toEqual({
      ok: false,
      error: { failure: 'overlap' },
    })
  })

  it('brouillon sans dates : publication refusée, champ du début visé', async () => {
    const { db } = await setup()
    const created = await saveChallenge(
      { id: null, title: 'Sans date', description: 'À dater.', startsAt: null, endsAt: null },
      db,
    )
    if (!created.ok) throw new Error('création attendue')
    expect(await transitionChallenge(created.value.id, 'publish', db)).toEqual({
      ok: false,
      error: { failure: 'invalid', field: 'startsAt' },
    })
  })

  it('défi en cours : dates figées, clôture possible, annulation refusée', async () => {
    const { db } = await setup()
    const list = await listChallenges(db)
    if (!list.ok) throw new Error('liste attendue')
    const active = list.value.find((c) => c.status === 'active')
    if (!active) throw new Error('défi en cours attendu')

    expect(await saveChallenge({ ...active, endsAt: iso(NOW + 48 * HOUR) }, db)).toEqual({
      ok: false,
      error: { failure: 'locked', field: 'startsAt' },
    })
    expect(await transitionChallenge(active.id, 'cancel', db)).toEqual({
      ok: false,
      error: { failure: 'has_entries' },
    })
    const closed = await transitionChallenge(active.id, 'close', db)
    expect(closed.ok && closed.value.status).toBe('completed')
  })
})

describe('sujet du défi (sprint G3)', () => {
  it('un défi sur les guests se crée et se relit ; sans sujet, il porte sur les titres', async () => {
    const { db } = await setup()
    const base = { id: null, description: 'Consigne.', startsAt: null, endsAt: null }
    const guests = await saveChallenge({ ...base, title: 'Un seul guest', focus: 'guests' }, db)
    expect(guests.ok && guests.value.focus).toBe('guests')
    const plain = await saveChallenge({ ...base, title: 'Cinq titres' }, db)
    expect(plain.ok && plain.value.focus).toBe('tracks')
  })

  it('défi en cours : le sujet est figé, champ visé', async () => {
    const { db } = await setup()
    const list = await listChallenges(db)
    const active = list.ok ? list.value.find((c) => c.status === 'active') : undefined
    if (!active) throw new Error('défi en cours attendu')
    expect(await saveChallenge({ ...active, focus: 'guests' }, db)).toEqual({
      ok: false,
      error: { failure: 'locked', field: 'focus' },
    })
  })

  it('la base désigne le champ « focus » d’un sujet refusé', () => {
    expect(
      challengeErrorOf({
        code: 'P0001',
        message: 'HUTE_CHALLENGE_INVALID',
        details: JSON.stringify({ field: 'focus' }),
      }),
    ).toEqual({ failure: 'invalid', field: 'focus' })
  })
})

describe('journal (RG-MOD-02)', () => {
  it('une publication se lit « Défi modifié », états en français', () => {
    const line = describeEntry(
      {
        id: 1,
        at: iso(NOW),
        action: 'update',
        table: 'challenges',
        targetId: '3',
        details: { changes: { state: ['draft', 'scheduled'] }, origin: 'api' },
      },
      null,
    )
    expect(line.action).toBe('Défi modifié')
    expect(line.detail).toBe('état : Brouillon → À venir')
  })
})
