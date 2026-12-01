# HIMRA ULTRA TRACKLIST EXPERIENCE

Application web de fans : chacun compose la set-list qu'il rêve d'entendre au concert du Stade d'Ebimpé, la signe d'un pseudo et la partage. Les classements de la communauté sont publics.

Initiative indépendante, sans lien officiel avec l'artiste ni avec l'organisation du concert.

## Documentation

| Document | Rôle |
|---|---|
| `cahier_des_charges_setlist-ebimpé.md` | Cahier des charges v5 |
| `docs/cadrage/document-de-cadrage.md` | Besoin, règles de gestion (RG-*), cas d'utilisation, critères d'acceptation |
| `docs/architecture/architecture-technique.md` | Architecture, modèle de données, flux, déploiement |
| `docs/adr/` | Décisions d'architecture |
| `docs/design/direction-artistique.md` | Direction artistique, composants, motion |
| `docs/maquettes/README.md` | Index des maquettes Figma |
| `docs/planning/sprints.md` | Plan de réalisation |
| `docs/procedures/` | Procédures d'exploitation |
| `docs/recette/recette-front.md` | Recette du front : critères vérifiés, mesures, tests sur appareils réels, bloquants avant l'ouverture |

## Stack

React 19, TypeScript 6 (strict), Vite 8, Tailwind 4, Cloudflare Workers + Static Assets, Supabase (PostgreSQL, Auth, Storage), Turnstile. Versions exactes : `package.json` et architecture §10.

```text
src/       interface (SPA)            worker/    Worker Cloudflare (/api/*, /t/*)
shared/    code commun sans DOM       supabase/  migrations, tests SQL, seed fictif
tests/     unit, worker, e2e, load    scripts/   contrôles de build
```

Règles d'import entre dossiers (vérifiées par ESLint) : `shared/` n'importe que Zod, `worker/` n'importe jamais `src/`, une feature n'importe pas une autre feature, supabase-js et papaparse ne vivent que dans le module admin.

## Démarrer en local

Prérequis :

- **Node 24.22.2** (voir `.nvmrc`). Avec Node 22, l'installation fonctionne mais certains outils de test exigent Node 24.15 ou plus.
- **Docker Desktop**, démarré (pour la base Supabase locale).
- Git.

```bash
npm ci                      # installe les versions exactes du lockfile
cp .env.example .env.local  # valeurs locales, jamais commitées
npm run db:start            # base Supabase locale (Docker), migrations et seed fictif
npm run dev                 # interface sur http://localhost:5173
npm run dev:mock            # interface avec des données FICTIVES, sans Supabase ni Docker
npm run build && npm run preview   # site complet (statique + Worker) sur http://localhost:8787
```

Les secrets du Worker en local vont dans `.dev.vars` (ignoré par Git). Voir la fin de `.env.example`.

Mode maquette (`.env.mock`) : le serveur de dev répond lui-même aux appels Supabase avec les données de `tests/fixtures/`. Le scénario se choisit avec la variable `HUTE_MOCK` : `complet` (par défaut), `attente` (moins de 10 set-lists), `clos` (campagne close) ou `sans-guests`. Le dépôt (`/api/submit`) est simulé avec un Turnstile factice : un pseudo qui contient « officiel » est refusé, et `HUTE_MOCK_ENVOI` force un refus (`bloque`, `verification`, `inactif`, `clos`, `notice`, `indisponible`), par exemple `HUTE_MOCK_ENVOI=inactif npm run dev:mock`. Les écrans de la maquette sont exportés dans `docs/maquettes/png/`. L'administration (`/admin`) tourne aussi en mode maquette, sur un faux Supabase : comptes `admin@exemple.ci` (déjà enrôlé), `nouveau@exemple.ci` (premier enrôlement TOTP) et `fan@exemple.ci` (sans droit), mot de passe `motdepasse-fictif`, code `123456`.

## Vérifier avant une PR

```bash
npm run ci        # lint, format, types, tests unitaires, build, budgets, secrets
npm run db:test   # tests SQL (RLS, fonctions), base locale démarrée
npm run build:mock && npm run test:e2e  # Playwright + axe, données fictives interceptées
```

## Règles de contribution

- Aucun push direct sur `main` : une PR, une CI verte, une relecture.
- Les dépendances sont épinglées sans `^`. Une mise à jour passe par une PR dédiée.
- Les migrations suivent la règle « étendre puis contracter » (architecture §11.2).
- Aucune donnée personnelle autre que le pseudo. Aucun secret dans le dépôt.
- Chaque changement visible est noté dans `CHANGELOG.md`.

## Environnements

| Environnement | Worker | Base |
|---|---|---|
| Local | `wrangler dev` | Supabase CLI (Docker), données fictives |
| Préproduction | `hute-staging`, une URL par PR | Projet `hute-staging` |
| Production | `tracklist` | Projet `hute-prod` |

Configuration GitHub attendue (Settings → Environments → `staging`) :

| Nom | Type | Contenu |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Secret | Jeton limité à « Workers Scripts : Edit » |
| `SUPABASE_ACCESS_TOKEN` | Secret | Jeton personnel Supabase |
| `SUPABASE_DB_PASSWORD` | Secret | Mot de passe de la base `hute-staging` |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Identifiant du compte Cloudflare |
| `SUPABASE_PROJECT_REF` | Variable | Référence du projet `hute-staging` |
| `STAGING_URL` | Variable | URL `https://hute-staging.concert-ebimpe.workers.dev` |
| `VITE_SUPABASE_URL` | Variable | URL du projet Supabase `hute-staging` (publique, intégrée au bundle) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Variable | Clé publiable `sb_publishable_…` du projet (publique par conception) |
| `VITE_TURNSTILE_SITE_KEY` | Variable | Clé de site du widget Turnstile de préproduction |
| `VITE_SENTRY_DSN` | Variable | DSN Sentry du front (facultatif) |

Configuration GitHub attendue (Settings → Environments → `production`) :

- **Relecteur obligatoire** (« Required reviewers ») : le job de production attend son approbation avant toute action.
- **Branches de déploiement** : `main` seulement.

| Nom | Type | Contenu |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Secret | Jeton limité à « Workers Scripts : Edit » |
| `SUPABASE_ACCESS_TOKEN` | Secret | Jeton personnel Supabase |
| `SUPABASE_DB_PASSWORD` | Secret | Mot de passe de la base `hute-prod` |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Identifiant du compte Cloudflare |
| `SUPABASE_PROJECT_REF` | Variable | Référence du projet `hute-prod` (`fqkbrbdgzqptydjsvygo`) |
| `PRODUCTION_URL` | Variable | URL `https://tracklist.concert-ebimpe.workers.dev` |
| `VITE_SUPABASE_URL` | Variable | URL du projet `hute-prod` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Variable | Clé publiable `sb_publishable_…` de `hute-prod` |
| `VITE_TURNSTILE_SITE_KEY` | Variable | Clé de site du widget Turnstile de production |
| `VITE_SENTRY_DSN` | Variable | DSN Sentry du front (facultatif) |
| `VITE_INDEX_SITE_URL` | Variable | Adresse https définitive du site, **à renseigner le jour de l'ouverture seulement** : elle publie `sitemap.xml`, le cite dans `robots.txt` et retire le `noindex` (`shared/seo.ts`). Vide, le site n'est pas indexable |

Le job échoue si une valeur manque, ou si `SUPABASE_PROJECT_REF`, `VITE_SUPABASE_URL` et `SUPABASE_URL` (`wrangler.toml`) ne désignent pas le même projet. Les secrets du Worker `tracklist` se posent à part : `npx wrangler secret put SUPABASE_SECRET_KEY` et `npx wrangler secret put TURNSTILE_SECRET_KEY`, sans `--env`.

Déploiement de production (`deploy.yml`, job `Production`), après la fusion d'une release dans `main` et l'approbation : état des migrations, liste de celles qui vont être appliquées, migrations, build, déploiement, puis smoke test. Le smoke test vérifie que `/api/health` sert la nouvelle version, que `/` répond et que `get_catalog` répond depuis la base. S'il échoue, le Worker revient à sa version précédente. Les migrations, elles, restent en place.
