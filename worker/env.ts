/** Liaisons et variables du Worker (wrangler.toml, secrets via `wrangler secret put`). */
export interface Env {
  ASSETS: Fetcher
  APP_VERSION: string
  SUPABASE_URL: string
  ALLOWED_ORIGINS: string
  // Limiteurs de débit par adresse IP ([[ratelimits]] dans wrangler.toml). Absents en local et
  // dans les tests : la requête passe alors sans limite.
  SUBMIT_LIMITER?: RateLimit
  SHARE_LIMITER?: RateLimit
  /** ADR-016, DEF-26 : votes répétés, 300 par minute et par adresse IP. */
  VOTE_LIMITER?: RateLimit
  // Secrets, jamais exposés au navigateur ni journalisés :
  SUPABASE_SECRET_KEY?: string
  TURNSTILE_SECRET_KEY?: string
}
