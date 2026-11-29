// Connexion admin (architecture §5.4.2) avec le vrai client supabase-js, branché sur le faux
// Supabase de tests/fixtures/admin.ts : mot de passe, enrôlement TOTP, code, droits.
import { describe, expect, it } from 'vitest'
import {
  failureOf,
  isTotpCode,
  resolveStage,
  signIn,
  verifyCode,
} from '../../src/features/admin/auth.ts'
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  FAN_EMAIL,
  FakeSupabase,
  NEW_ADMIN_EMAIL,
  TOTP_CODE,
} from '../fixtures/admin.ts'
import { fakeClient } from './admin-client.ts'

describe('connexion admin', () => {
  it('sans session : déconnecté', async () => {
    expect(await resolveStage(fakeClient())).toEqual({ kind: 'signed_out' })
  })

  it('mauvais mot de passe : refus sans dire quel champ est faux', async () => {
    const outcome = await signIn(fakeClient(), ADMIN_EMAIL, 'pas-le-bon')
    expect(outcome).toEqual({ ok: false, failure: 'credentials' })
  })

  it('admin enrôlé : code demandé, code faux refusé, bon code donne accès', async () => {
    const client = fakeClient()
    const step1 = await signIn(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    expect(step1).toEqual({ ok: true, stage: { kind: 'verify', factorId: 'f-admin' } })
    expect(await verifyCode(client, 'f-admin', '000000')).toEqual({ ok: false, failure: 'code' })
    expect(await verifyCode(client, 'f-admin', TOTP_CODE)).toEqual({
      ok: true,
      stage: { kind: 'ready', email: ADMIN_EMAIL },
    })
  })

  it('première connexion : enrôlement, puis accès', async () => {
    const client = fakeClient()
    const step1 = await signIn(client, NEW_ADMIN_EMAIL, ADMIN_PASSWORD)
    if (!step1.ok || step1.stage.kind !== 'enroll') throw new Error('enrôlement attendu')
    expect(step1.stage.qrCode).toMatch(/^data:image\/svg\+xml/)
    expect(step1.stage.secret).toBe('JBSWY3DPEHPK3PXP')
    const step2 = await verifyCode(client, step1.stage.factorId, TOTP_CODE)
    expect(step2).toEqual({ ok: true, stage: { kind: 'ready', email: NEW_ADMIN_EMAIL } })
  })

  it('un enrôlement abandonné est remplacé, pas empilé', async () => {
    const fake = new FakeSupabase()
    const first = await signIn(fakeClient(fake), NEW_ADMIN_EMAIL, ADMIN_PASSWORD)
    const second = await signIn(fakeClient(fake), NEW_ADMIN_EMAIL, ADMIN_PASSWORD)
    expect(first.ok && second.ok).toBe(true)
    expect(fake.users.find((u) => u.email === NEW_ADMIN_EMAIL)?.factors).toHaveLength(1)
  })

  it('compte sans droit : accès refusé même en aal2', async () => {
    const client = fakeClient()
    await signIn(client, FAN_EMAIL, ADMIN_PASSWORD)
    expect(await verifyCode(client, 'f-fan', TOTP_CODE)).toEqual({
      ok: true,
      stage: { kind: 'forbidden', email: FAN_EMAIL },
    })
  })

  it('traduit les erreurs d’Auth', () => {
    expect(failureOf({ status: 429, code: 'over_request_rate_limit', name: 'AuthApiError' })).toBe(
      'rate_limited',
    )
    expect(failureOf({ status: 0, code: undefined, name: 'AuthRetryableFetchError' })).toBe(
      'network',
    )
    expect(failureOf({ status: 400, code: 'invalid_credentials', name: 'AuthApiError' })).toBe(
      'credentials',
    )
    expect(isTotpCode('123456')).toBe(true)
    expect(isTotpCode('12345a')).toBe(false)
  })
})
