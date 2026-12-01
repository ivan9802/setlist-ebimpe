// Client Supabase de l'administration (architecture §5.4, ADR-007). Il n'existe que dans le chunk
// /admin : le parcours fan n'embarque jamais supabase-js. La session de l'admin est gardée sous une
// clé à part et rafraîchie automatiquement (JWT de 1 h).
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from '../../lib/env.ts'

export const AUTH_STORAGE_KEY = 'hute-admin-auth'

let client: SupabaseClient | null = null

/**
 * Adresse absolue de Supabase. En mode maquette, VITE_SUPABASE_URL est un chemin (`/__mock__`)
 * que supabase-js n'accepte pas seul : il est résolu par rapport à l'origine de la page.
 */
export function supabaseBaseUrl(url: string, origin: string): string {
  return new URL(url || '/', origin).href.replace(/\/+$/, '')
}

export function adminClient(): SupabaseClient {
  client ??= createClient(
    supabaseBaseUrl(env.supabaseUrl, window.location.origin),
    env.supabasePublishableKey,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: AUTH_STORAGE_KEY,
      },
    },
  )
  return client
}
