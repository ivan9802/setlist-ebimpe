# Architecture actuelle de HUTE

| | |
|---|---|
| **Date de l'audit** | 30 novembre 2026 |
| **Référence auditée** | `origin/develop` à `d2b56c8` (candidate de la release v1.0.0, PR #37), lue sans changer de branche. Copie locale sur `fix/import-csv-suivi` (`9100f81`), 9 commits derrière `develop`, état propre |
| **Méthode** | Lecture du dépôt, lecture seule de l'API GitHub (protections, environnements, noms des secrets, historique des workflows). Aucun appel aux consoles Supabase ou Cloudflare, aucun appel aux URL déployées |

Rapport principal : [REPORT.md](REPORT.md).

## 1. Ce qu'est HUTE

HIMRA ULTRA TRACKLIST EXPERIENCE : un site de fans où chacun compose la set-list qu'il rêve d'entendre au concert du Stade d'Ebimpé (26/12/2026), la signe d'un pseudo et la partage. Les classements sont publics. Une console d'administration (TOTP obligatoire) gère le catalogue, les guests, la campagne, la modération et les exports.

C'est une application **événementielle** : un pic de trafic attendu sur environ trois semaines, puis une activité quasi nulle. Ce point pèse sur tous les choix de coût et de continuité.

## 2. Stack constatée

| Couche | Technologie | Preuve |
|---|---|---|
| Front | React 19.3, TypeScript 6 strict, Vite 8, Tailwind 4, React Router 8, Motion 14, dnd-kit, PWA (vite-plugin-pwa) | `package.json` |
| Back public | Un Worker Cloudflare (`worker/index.ts`), Static Assets, routes `/api/*` et `/t/*` seulement (`run_worker_first`) | `wrangler.toml` |
| Données | Supabase PostgreSQL, PostgREST (RPC), Auth (admin + TOTP), Storage (seau `catalogue`), pg_cron | `supabase/migrations/` (10 migrations sur `develop`) |
| Anti-robot | Turnstile (widget front, `siteverify` dans le Worker) + champ piège | `worker/turnstile.ts`, `worker/routes/submit.ts` |
| Observabilité | `@sentry/browser` (chargé après rendu, sans PII), Workers Logs (JSON, `observability.enabled`) | `src/lib/observability.ts`, `worker/log.ts` |
| Tests | Vitest (unitaires + Worker), pgTAP (`supabase test db`), Playwright + axe (sur données fictives), k6 (script prêt, jamais lancé) | `tests/`, `supabase/tests/`, `.github/workflows/` |
| CI/CD | GitHub Actions : `ci.yml`, `deploy.yml`, `load-test.yml` (sur `develop`) | `.github/workflows/` |

Services absents du dépôt : Realtime (non utilisé, sondage de 60 s), Edge Functions (aucune), Supavisor en connexion directe (inutile : tout passe par PostgREST en HTTP), UptimeRobot (aucune trace de configuration), domaine personnalisé (aucun).

## 3. Diagramme

```mermaid
flowchart LR
  subgraph Navigateur
    SPA["SPA React<br/>(bundle public sans supabase-js)"]
    ADM["Chunk admin<br/>supabase-js + TOTP"]
  end
  subgraph Cloudflare["Cloudflare (*.workers.dev)"]
    SA["Static Assets<br/>_headers : CSP, HSTS…"]
    W["Worker hute<br/>/api/submit · /api/health · /t/:code"]
    TS["Turnstile siteverify"]
  end
  subgraph Supabase["Supabase hute-prod / hute-staging"]
    PR["PostgREST<br/>RPC + RLS"]
    PG[("PostgreSQL<br/>public · private · pg_cron")]
    AU["Auth (admin, aal2)"]
    ST["Storage : catalogue (public en lecture)"]
  end
  SEN["Sentry (DSN non configuré)"]
  GH["GitHub Actions"]

  SPA -->|"get_catalog, get_stats,<br/>get_public_playlist, increment_share<br/>(clé publiable)"| PR
  SPA -->|POST /api/submit| W
  SPA --> SA
  W -->|jeton| TS
  W -->|"submit_playlist<br/>(clé secrète)"| PR
  W -->|"/t/:code : pseudo pour l'aperçu"| PR
  ADM -->|"JWT aal2"| PR
  ADM --> AU
  ADM --> ST
  PR --> PG
  SPA -. erreurs .-> SEN
  GH -->|"migrations + wrangler deploy"| W
  GH -->|supabase db push| PG
```

## 4. Flux principaux

| Flux | Chemin | Contrôles |
|---|---|---|
| Lecture du catalogue et des classements | Navigateur → PostgREST (`get_catalog`, `get_stats`), clé publiable | Fonctions SECURITY DEFINER, `anon` sans droit de table (test 080) |
| Dépôt d'une set-list | Navigateur → Worker `/api/submit` → Turnstile → Zod → `submit_playlist` (clé secrète) | Type JSON, `Origin`, corps ≤ 4 Ko lu en flux, champ piège, Turnstile (action + hostname), schéma partagé, revalidation complète en SQL, idempotence par UUID |
| Page partagée `/t/:code` | Worker → `get_public_playlist` → HTML avec balises OG échappées | Code validé par motif, `noindex`, tentative de cache 60 s via `caches.default` |
| Statistiques | pg_cron chaque minute → `private.refresh_stats()` (incrémental, 5 000 lignes max) → `stats_snapshot` | Instantané précalculé (ADR-004) |
| Administration | Chunk admin → Supabase Auth (mot de passe + TOTP) → PostgREST avec JWT `aal2` | `is_admin()` = rôle `authenticated` + `aal2` + ligne `admin_users`, politiques RLS sur chaque table, journal `admin_actions` |
| Déploiement | `develop` → préproduction ; `main` → production après approbation | Voir §6 |

## 5. Environnements

| Environnement | Worker | Base Supabase | État constaté |
|---|---|---|---|
| Local | `wrangler dev` | Supabase CLI (Docker) + `seed.sql` fictif | Documenté (README) |
| Mode maquette | `vite --mode mock` | Faux Supabase (`scripts/mock-api.ts`) | Utilisé par les tests E2E |
| Préproduction | `hute-staging` (+ une URL par PR) | `hute-staging` (`cbuqrkrrgmjwaclowjky`) | **Déployé et vérifié** : dernier run `Deploy` sur `develop` (29/11, 23:51 UTC) vert ; `GET /api/health` le 30/11 → `200 {"status":"ok","version":"d2b56c8"}`, en-têtes de l'API conformes (`no-store`, CSP `default-src 'none'`, `X-Frame-Options: DENY`) ; `GET /` → `200`, en-têtes de sécurité des pages tous présents, `noindex` |
| Production | `hute` | `hute-prod` (`fqkbrbdgzqptydjsvygo`, eu-west-1) | **Non déployé (vérifié)** : le job `Production` n'a jamais tourné, et `GET /api/health` sur `PRODUCTION_URL` le 30/11 → `404 text/plain` servi par Cloudflare, sans les en-têtes du Worker : aucun Worker ne répond à cette adresse. État de la base `hute-prod` : NON VÉRIFIÉ |

Séparation staging / production dans le dépôt : Workers distincts (ADR-009), projets Supabase distincts, environnements GitHub distincts avec leurs propres secrets, garde-fou dans `deploy.yml` qui refuse une production pointant vers la base de préproduction. Séparation effective dans les consoles : NON VÉRIFIÉ.

## 6. Configuration GitHub constatée (API, lecture seule)

| Élément | Constat |
|---|---|
| Visibilité | Dépôt **public**. Branche par défaut : `develop` |
| `main` | Protégée : 3 contrôles requis (qualité, SQL, E2E), branche à jour exigée, 1 approbation, avis périmés retirés, conversations résolues, admins inclus, ni force-push ni suppression |
| `develop` | Protégée : mêmes contrôles, 1 approbation, admins inclus |
| Environnement `production` | 2 relecteurs désignés, auto-approbation interdite, déploiement limité à `main` |
| Environnement `staging` | **Aucune règle** : ni relecteur, ni restriction de branche |
| Secrets `staging` / `production` | `CLOUDFLARE_API_TOKEN`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` dans les deux. **`SUPABASE_SECRET_KEY` absent de `staging`** (requis par le test de charge) |
| Variables | `VITE_SENTRY_DSN` **absent des deux environnements** : Sentry n'est initialisé dans aucun build déployé |
| PR ouvertes | #37 release v1.0.0 (`develop` → `main`, contrôles verts), #36 recette admin, #35 sitemap et retrait du `noindex` |
| Workflows | `CI` vert sur les dernières PR ; `Test de charge` jamais lancé |

## 7. Modèle de données (résumé)

12 tables dans `public`, RLS activée sur toutes : `projects`, `tracks`, `guests`, `campaign_settings` (ligne unique), `playlists` (une ligne par participation, tableaux d'identifiants, ADR-003), `track_stats`, `guest_stats`, `stats_snapshot`, `share_counters`, `admin_users`, `blocked_terms`, `admin_actions`. Schéma `private` (fonctions internes) fermé à l'API. Index sur les colonnes filtrées (`playlists.created_at`, index partiel des lignes à compter, `lower(nickname)`, `tracks(is_active, project_id, display_order)`).

Détail : [docs/architecture/architecture-technique.md](../architecture/architecture-technique.md) et les migrations.
