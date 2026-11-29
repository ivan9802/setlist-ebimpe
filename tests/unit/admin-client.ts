// Vrai client supabase-js branché sur le faux Supabase (tests/fixtures/admin.ts), pour les tests
// unitaires de l'administration : même code que dans le navigateur, sans réseau. Pas un test.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { signIn, verifyCode } from '../../src/features/admin/auth.ts'
import { ADMIN_EMAIL, ADMIN_PASSWORD, FakeSupabase, TOTP_CODE } from '../fixtures/admin.ts'

export function fakeClient(fake = new FakeSupabase()): SupabaseClient {
  const fetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const headers: Record<string, string> = {}
    new Headers(init.headers).forEach((value, key) => (headers[key] = value))
    const reply = fake.handle({
      method: init.method ?? 'GET',
      path: url.pathname.replace(/^\/__mock__/, ''),
      search: url.searchParams,
      headers,
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null,
    })
    return Promise.resolve(
      new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
        status: reply.status,
        headers: { 'content-type': 'application/json', ...reply.headers },
      }),
    )
  }
  const store = new Map<string, string>()
  return createClient('http://localhost/__mock__', 'sb_publishable_fictive', {
    global: { fetch },
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => void store.set(key, value),
        removeItem: (key) => void store.delete(key),
      },
    },
  })
}

/** Client déjà connecté en aal2 avec le compte administrateur. */
export async function adminSession(fake = new FakeSupabase()): Promise<SupabaseClient> {
  const client = fakeClient(fake)
  await signIn(client, ADMIN_EMAIL, ADMIN_PASSWORD)
  await verifyCode(client, 'f-admin', TOTP_CODE)
  return client
}
