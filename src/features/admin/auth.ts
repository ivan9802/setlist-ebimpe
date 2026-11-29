// Connexion de l'administrateur (architecture §5.4.2) : e-mail et mot de passe (aal1), puis code
// TOTP (aal2). Sans aal2, RLS ne laisse rien voir : la garde de la SPA ne sert qu'à la navigation.
// Fonctions sans React, testées avec un faux client.
import type { AuthError, SupabaseClient } from '@supabase/supabase-js'

export type AdminStage =
  | { kind: 'loading' }
  | { kind: 'signed_out' }
  /** aal1, facteur TOTP déjà vérifié : on demande le code (maquette A1b). */
  | { kind: 'verify'; factorId: string }
  /** aal1, aucun facteur vérifié : première connexion, on enrôle l'application d'authentification. */
  | { kind: 'enroll'; factorId: string; qrCode: string; secret: string }
  /** aal2, mais le compte n'est pas dans admin_users. */
  | { kind: 'forbidden'; email: string }
  | { kind: 'ready'; email: string }

/** Raisons d'un échec de connexion, traduites par la page. */
export type AuthFailure = 'credentials' | 'code' | 'rate_limited' | 'network' | 'unknown'

export type AuthOutcome = { ok: true; stage: AdminStage } | { ok: false; failure: AuthFailure }

type Auth = SupabaseClient['auth']
type Client = { auth: Auth; rpc: SupabaseClient['rpc'] }

const TOTP_NAME = 'HUTE admin'

export function failureOf(error: Pick<AuthError, 'status' | 'code' | 'name'> | null): AuthFailure {
  if (!error) return 'unknown'
  if (error.status === 429 || error.code === 'over_request_rate_limit') return 'rate_limited'
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'network'
  if (error.code === 'invalid_credentials' || error.status === 400) return 'credentials'
  if (error.code === 'mfa_verification_failed' || error.code === 'mfa_challenge_expired')
    return 'code'
  return 'unknown'
}

/** Où en est la session : déconnecté, code à saisir, enrôlement, accès refusé ou prêt. */
export async function resolveStage(client: Client): Promise<AdminStage> {
  const { data: sessionData } = await client.auth.getSession()
  const session = sessionData.session
  if (!session) return { kind: 'signed_out' }
  const email = session.user.email ?? ''

  const { data: level, error: levelError } = await client.auth.mfa.getAuthenticatorAssuranceLevel()
  if (levelError || !level) return { kind: 'signed_out' }

  if (level.currentLevel === 'aal2') {
    const { data: isAdmin, error } = await client.rpc('is_admin')
    return !error && isAdmin === true ? { kind: 'ready', email } : { kind: 'forbidden', email }
  }

  const { data: factors, error: factorsError } = await client.auth.mfa.listFactors()
  if (factorsError) return { kind: 'signed_out' }
  const verified = factors.totp[0]
  if (verified) return { kind: 'verify', factorId: verified.id }

  // Un enrôlement abandonné laisse un facteur non vérifié : on le retire avant d'en créer un neuf.
  for (const factor of factors.all) {
    if (factor.factor_type === 'totp' && factor.status === 'unverified') {
      await client.auth.mfa.unenroll({ factorId: factor.id })
    }
  }
  const { data: enrolled, error: enrollError } = await client.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: TOTP_NAME,
  })
  if (enrollError) return { kind: 'signed_out' }
  return {
    kind: 'enroll',
    factorId: enrolled.id,
    qrCode: enrolled.totp.qr_code,
    secret: enrolled.totp.secret,
  }
}

export async function signIn(
  client: Client,
  email: string,
  password: string,
): Promise<AuthOutcome> {
  try {
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
    if (error) return { ok: false, failure: failureOf(error) }
    return { ok: true, stage: await resolveStage(client) }
  } catch {
    return { ok: false, failure: 'network' }
  }
}

/** Code à 6 chiffres de l'application d'authentification, pour un facteur enrôlé ou en cours. */
export async function verifyCode(
  client: Client,
  factorId: string,
  code: string,
): Promise<AuthOutcome> {
  try {
    const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code })
    if (error)
      return { ok: false, failure: failureOf(error) === 'unknown' ? 'code' : failureOf(error) }
    return { ok: true, stage: await resolveStage(client) }
  } catch {
    return { ok: false, failure: 'network' }
  }
}

export async function signOut(client: Client): Promise<void> {
  try {
    await client.auth.signOut()
  } catch {
    // Hors ligne : la session locale est oubliée quand même au prochain chargement.
  }
}

/** Six chiffres, rien d'autre : ce que l'application d'authentification affiche. */
export const isTotpCode = (code: string) => /^\d{6}$/.test(code)
