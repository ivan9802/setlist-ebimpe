// Défis quotidiens, administration (ADR-010, contrats-defis.md §4) : procédures sur le faux
// Supabase, traduction des erreurs de la base, actions proposées selon l'état, journal.
import { describe, expect, it } from 'vitest'
import {
  availableActions,
  challengeErrorOf,
  excludeResponse,
  getChallengeResults,
  getChallengeTimeline,
  listChallenges,
  listResponses,
  responsesCsvRows,
  resultsCsvRows,
  saveChallenge,
  setChallengeOptions,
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
    ['draft', none, { responses: false, edit: true, publish: true, close: false, cancel: true }],
    [
      'scheduled',
      none,
      { responses: false, edit: true, publish: false, close: false, cancel: true },
    ],
    ['active', none, { responses: false, edit: true, publish: false, close: true, cancel: true }],
    [
      'completed',
      none,
      { responses: false, edit: false, publish: false, close: false, cancel: false },
    ],
    [
      'cancelled',
      none,
      { responses: false, edit: false, publish: false, close: false, cancel: false },
    ],
    [
      'scheduled',
      { valid: 0, excluded: 1 },
      { responses: false, edit: true, publish: false, close: false, cancel: false },
    ],
  ] as const)('%s', (status, participations, expected) => {
    expect(availableActions({ status, participations })).toEqual(expected)
  })

  it('un vote publié ouvre ses participations, pas un brouillon', () => {
    expect(
      availableActions({ status: 'active', participations: none, kind: 'guest_duel' }).responses,
    ).toBe(true)
    expect(
      availableActions({ status: 'completed', participations: none, kind: 'entrance_song' })
        .responses,
    ).toBe(true)
    expect(
      availableActions({ status: 'draft', participations: none, kind: 'guest_duel' }).responses,
    ).toBe(false)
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
      [3, 'active'],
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

describe('défis de vote (ADR-013 à ADR-019)', () => {
  const draft = (seriesKey?: string) => ({
    id: null,
    title: 'Trois sons pour le stade',
    description: 'Choisis trois sons de Himra.',
    startsAt: iso(NOW + 30 * HOUR),
    endsAt: iso(NOW + 40 * HOUR),
    kind: 'poll' as const,
    answerSource: 'guests' as const,
    minSelections: 1,
    maxSelections: 2,
    ...(seriesKey ? { seriesKey } : {}),
  })

  it('une question se crée, reçoit ses guests, se publie ; type, règle et options sont figés', async () => {
    const { db, fake } = await setup()
    const created = await saveChallenge(draft(), db)
    if (!created.ok) throw new Error('création refusée')
    expect(created.value).toMatchObject({
      kind: 'poll',
      seriesKey: 'poll',
      answerSource: 'guests',
      minSelections: 1,
      maxSelections: 2,
    })
    const id = created.value.id

    const refused = await transitionChallenge(id, 'publish', db)
    expect(refused).toEqual({ ok: false, error: { failure: 'options', field: 'options' } })

    const withOptions = await setChallengeOptions(id, [{ guestId: 1 }, { guestId: 2 }], db)
    expect(withOptions.ok && withOptions.value.options?.map((o) => o.label)).toEqual([
      'Artiste Test Alpha',
      'Artiste Test Bêta',
    ])
    expect(fake.actions.at(-1)).toMatchObject({ action: 'challenge_options' })
    expect((await transitionChallenge(id, 'publish', db)).ok).toBe(true)

    expect(await setChallengeOptions(id, [{ guestId: 3 }, { guestId: 4 }], db)).toEqual({
      ok: false,
      error: { failure: 'locked', field: 'options' },
    })
    expect(await saveChallenge({ ...draft(), id, kind: 'setlist' }, db)).toEqual({
      ok: false,
      error: { failure: 'locked', field: 'kind' },
    })
    expect(await saveChallenge({ ...draft(), id, maxSelections: 1 }, db)).toEqual({
      ok: false,
      error: { failure: 'locked', field: 'answerSource' },
    })
  })

  it('DEF-19 : plus de nouveau duel ni de chanson d’entrée', async () => {
    const { db } = await setup()
    for (const kind of ['guest_duel', 'entrance_song'] as const)
      expect(await saveChallenge({ ...draft(), kind }, db)).toEqual({
        ok: false,
        error: { failure: 'invalid', field: 'kind' },
      })
  })

  it('règle refusée : minimum, maximum, et maximum au-dessus des options à la publication', async () => {
    const { db } = await setup()
    const invalid = (field: string) => ({ ok: false, error: { failure: 'invalid', field } })
    expect(await saveChallenge({ ...draft(), minSelections: 0 }, db)).toEqual(
      invalid('minSelections'),
    )
    expect(await saveChallenge({ ...draft(), minSelections: 3, maxSelections: 2 }, db)).toEqual(
      invalid('maxSelections'),
    )
    expect(await saveChallenge({ ...draft(), maxSelections: 61 }, db)).toEqual(
      invalid('maxSelections'),
    )
    expect(await saveChallenge({ ...draft(), answerSource: null }, db)).toEqual(
      invalid('answerSource'),
    )

    const created = await saveChallenge({ ...draft(), minSelections: 3, maxSelections: 3 }, db)
    if (!created.ok) throw new Error('création refusée')
    await setChallengeOptions(created.value.id, [{ guestId: 1 }, { guestId: 2 }], db)
    expect(await transitionChallenge(created.value.id, 'publish', db)).toEqual({
      ok: false,
      error: { failure: 'options', field: 'maxSelections' },
    })
  })

  it('options refusées : doublon, morceau pour une question sur les guests, plus de 60', async () => {
    const { db } = await setup()
    const created = await saveChallenge(draft(), db)
    if (!created.ok) throw new Error('création refusée')
    const invalid = { ok: false, error: { failure: 'options', field: 'options' } }
    const id = created.value.id
    expect(await setChallengeOptions(id, [{ guestId: 1 }, { guestId: 1 }], db)).toEqual(invalid)
    expect(await setChallengeOptions(id, [{ trackId: 1 }, { trackId: 2 }], db)).toEqual(invalid)
    const many = Array.from({ length: 61 }, (_, i) => ({ guestId: i + 1 }))
    expect(await setChallengeOptions(id, many, db)).toEqual(invalid)
  })

  it('séries : deux questions de la même série ne se chevauchent pas, une autre série si', async () => {
    const { db } = await setup()
    const publish = async (seriesKey: string) => {
      const c = await saveChallenge(
        { ...draft(seriesKey), startsAt: iso(NOW - HOUR), endsAt: iso(NOW + HOUR) },
        db,
      )
      if (!c.ok) throw new Error('création refusée')
      await setChallengeOptions(c.value.id, [{ guestId: 1 }, { guestId: 2 }], db)
      return transitionChallenge(c.value.id, 'publish', db)
    }
    // Le duel n° 3 du faux occupe déjà la série guest_duel.
    expect(await publish('guest_duel')).toEqual({ ok: false, error: { failure: 'overlap' } })
    expect((await publish('question-soir')).ok).toBe(true)
  })

  it('résultats sans seuil, frise horaire et export CSV', async () => {
    const { db } = await setup()
    const results = await getChallengeResults(3, db)
    if (!results.ok) throw new Error('résultats refusés')
    expect(results.value.totals).toEqual({ participations: 11, excluded: 1, selections: 11 })
    expect(results.value.options.map((o) => [o.label, o.responses, o.percent])).toEqual([
      ['Artiste Test Alpha', 7, 63.6],
      ['Artiste Test Bêta', 4, 36.4],
    ])
    const timeline = await getChallengeTimeline(3, db)
    expect(timeline.ok && timeline.value.reduce((n, h) => n + h.participations, 0)).toBe(11)
    const csv = resultsCsvRows(results.value)
    expect(csv[0]).toEqual(['position', 'option', 'participations', 'pourcentage', 'calcul'])
    expect(csv[1]?.slice(0, 4)).toEqual([1, 'Artiste Test Alpha', 7, 63.6])
    expect(await getChallengeResults(2, db)).toEqual({ ok: false, error: { failure: 'not_found' } })
  })

  it('participations : liste, exclusion journalisée, export sans donnée personnelle', async () => {
    const { db, fake } = await setup()
    const listed = await listResponses(3, db)
    if (!listed.ok) throw new Error('liste refusée')
    expect(listed.value).toHaveLength(12)
    expect(listed.value[0]?.id).toBeGreaterThan(listed.value[1]?.id ?? Infinity)

    const target = listed.value.find((r) => r.status === 'valid')
    expect((await excludeResponse(target?.id ?? 0, '  Rafale  ', db)).ok).toBe(true)
    expect(fake.actions.at(-1)).toMatchObject({
      action: 'response_exclude',
      details: { challengeId: 3, comment: 'Rafale' },
    })
    const after = await listChallenges(db)
    expect(after.ok && after.value.find((c) => c.id === 3)?.participations).toEqual({
      valid: 10,
      excluded: 2,
    })
    expect(await listResponses(2, db)).toEqual({ ok: false, error: { failure: 'not_found' } })

    const csv = responsesCsvRows(listed.value.slice(0, 1), [
      { id: 31, position: 1, guestId: 1, trackId: null, label: 'Artiste Test Alpha' },
      { id: 32, position: 2, guestId: 2, trackId: null, label: 'Artiste Test Bêta' },
    ])
    expect(csv[0]).toEqual(['id', 'option_id', 'option', 'statut', 'date'])
    expect(csv[1]).toHaveLength(5)
  })

  it('journal : exclusion et options lisibles', () => {
    const line = describeEntry(
      {
        id: 1,
        at: iso(NOW),
        action: 'response_exclude',
        table: 'challenge_responses',
        targetId: '905',
        details: { challengeId: 3, optionId: 31, comment: 'Rafale' },
      },
      null,
    )
    expect(line).toEqual({
      action: 'Participation exclue',
      target: 'Participation n° 905',
      detail: 'Défi n° 3 · « Rafale »',
    })
  })
})
