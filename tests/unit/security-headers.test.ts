// Source unique des en-têtes de sécurité (plan, tâche 3.4 ; architecture §5.1.2).
import { describe, expect, it } from 'vitest'
import {
  API_SECURITY_HEADERS,
  contentSecurityPolicy,
  headersFile,
  originOf,
  securityHeaders,
  TURNSTILE_ORIGIN,
} from '../../shared/security-headers.ts'

const directive = (csp: string, name: string) =>
  csp
    .split('; ')
    .find((d) => d.startsWith(`${name} `))
    ?.split(' ')
    .slice(1) ?? []

describe('CSP', () => {
  const csp = contentSecurityPolicy({
    supabaseUrl: 'https://abcd.supabase.co/',
    sentryDsn: 'https://cle@o123.ingest.de.sentry.io/456',
  })

  it('n’autorise ni script ni style en ligne, ni eval', () => {
    expect(csp).not.toContain('unsafe-inline')
    expect(csp).not.toContain('unsafe-eval')
    expect(directive(csp, 'script-src')).toEqual(["'self'", TURNSTILE_ORIGIN])
    expect(directive(csp, 'style-src')).toEqual(["'self'"])
  })

  it('autorise Turnstile en script et en cadre, et rien d’autre en cadre', () => {
    expect(directive(csp, 'frame-src')).toEqual([TURNSTILE_ORIGIN])
    expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"])
    expect(directive(csp, 'object-src')).toEqual(["'none'"])
  })

  it('autorise Supabase et Sentry en connexion, par leur origine seulement', () => {
    expect(directive(csp, 'connect-src')).toEqual([
      "'self'",
      'https://abcd.supabase.co',
      'https://o123.ingest.de.sentry.io',
    ])
    expect(directive(csp, 'img-src')).toEqual([
      "'self'",
      'data:',
      'blob:',
      'https://abcd.supabase.co',
    ])
    expect(csp).not.toContain('cle@')
  })

  it('reste valide sans configuration (mode maquette, URL relative)', () => {
    const local = contentSecurityPolicy({ supabaseUrl: '/__mock__', sentryDsn: '' })
    expect(directive(local, 'connect-src')).toEqual(["'self'"])
    expect(directive(local, 'img-src')).toEqual(["'self'", 'data:', 'blob:'])
  })

  it('accepte une base locale en http pour le développement', () => {
    expect(originOf('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321')
    expect(originOf('javascript:alert(1)')).toBeNull()
    expect(originOf('pas une url')).toBeNull()
  })
})

describe('en-têtes', () => {
  it('pages : CSP, HSTS, nosniff, cadre interdit, référent limité, permissions coupées', () => {
    const headers = securityHeaders()
    expect(Object.keys(headers)).toEqual([
      'Content-Security-Policy',
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
      'Cross-Origin-Opener-Policy',
    ])
    expect(headers['X-Frame-Options']).toBe('DENY')
    expect(headers['Permissions-Policy']).toContain('geolocation=()')
  })

  it('API : une CSP qui n’autorise rien', () => {
    expect(API_SECURITY_HEADERS['Content-Security-Policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    )
  })

  it('fichier _headers : une règle pour tout le site, cache long pour les fichiers versionnés', () => {
    const file = headersFile({ supabaseUrl: 'https://abcd.supabase.co' })
    expect(file).toMatch(/^\/\*\n {2}Content-Security-Policy: default-src 'self';/m)
    expect(file).toContain('/assets/*\n  Cache-Control: public, max-age=31536000, immutable')
    expect(file).toContain('/fonts/*\n  Cache-Control: public, max-age=31536000, immutable')
    expect(file.endsWith('\n')).toBe(true)
  })
})
