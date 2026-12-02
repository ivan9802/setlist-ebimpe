# Revue finale : RLS, administration et secrets

| | |
|---|---|
| **Date** | 29 novembre 2026 |
| **Version revue** | `develop` à `9188b19` (back, front fan, front admin des lots 1 et 2, lot 4 côté base) |
| **Référence** | ADR-002, architecture §5 et §6, cadrage CA-18, CA-19, CA-NF-05, CA-NF-06 |
| **Auteur** | Koffi (back), avec Claude Code |

## 1. Verdict

**Go pour le code, sous conditions pour la mise en ligne.** Aucun défaut bloquant dans le dépôt. Les
points 4.1 à 4.9 se vérifient sur les consoles Supabase, Cloudflare et GitHub ; ils sont à cocher sur
la préproduction, puis sur la production, avant l'ouverture.

Garde-fou ajouté par cette revue : `supabase/tests/080_revue_droits.test.sql` fige la liste exacte
des droits de chaque rôle. Une migration qui ouvre une table ou une fonction sans le dire fait
échouer la CI.

## 2. Base de données (vérifié, automatisé en CI)

| Contrôle | Résultat | Preuve |
|---|---|---|
| RLS active sur toutes les tables de `public` | OK (12 tables) | test 080 |
| `anon` : aucun droit de table | OK | tests 010, 080 |
| `anon` : seulement `get_catalog`, `get_stats`, `get_public_playlist`, `increment_share` | OK | tests 010, 080 |
| `service_role` (Worker) : `submit_playlist` et lectures publiques, aucune procédure admin | OK | test 080 |
| Droits de table de `authenticated` limités à l'admin par des politiques `is_admin()` | OK, chaque politique vérifiée | test 080 |
| `is_admin()` exige un TOTP validé (`aal2`) et une ligne `admin_users` (CA-18) | OK | tests 010, 070 |
| Procédures `admin_*` : SECURITY DEFINER et `require_admin()` | OK | tests 050, 070, 080 |
| Toute fonction SECURITY DEFINER fixe `search_path` | OK | test 080 |
| Schéma `private` inaccessible à l'API | OK | test 080 |
| `admin_users` : aucune écriture par l'API (comptes créés en console SQL) | OK | test 080 |
| Participation immuable, éléments déjà choisis non supprimables | OK | test 050 |
| Toute écriture admin journalisée (`admin_actions`, origine `api` ou `sql`) | OK | tests 050, 070 |
| Droits par défaut de Supabase sur les futurs objets retirés | Ajouté (migration `20261129000200`) | test 080 |
| Aucun `DELETE` ni `UPDATE` sans `WHERE` dans les fonctions (pg-safeupdate les refuse via l'API) | Corrigé le 29/11 (migration `20261129000300`), après l'échec des exclusions en préproduction | tests 080, 090 |

## 3. Front admin, Worker et bundle (vérifié)

| Contrôle | Résultat |
|---|---|
| Chaque appel de l'écran admin (`src/features/admin/`) correspond à un droit et une politique ci-dessus | OK : lectures et CRUD du catalogue, guests, termes, campagne ; set-lists en lecture ; exclusion et export par RPC |
| Recherche par pseudo : saisie échappée (`likeEscape`), filtre passé en paramètre et non en chaîne `or()` | OK |
| Export CSV neutralisé contre les formules (CA-19) | OK : `csvCell`, apostrophe devant `= + - @` tabulation et retour chariot |
| Session admin : clé de stockage dédiée, jeton de 1 h rafraîchi, aucune donnée admin sans `aal2` | OK |
| supabase-js présent uniquement dans le chunk `AdminApp` | OK (build analysé) |
| Aucun secret dans `dist/` (`sb_secret_`, `service_role`, `sbp_`, clés Turnstile) | OK. Seule détection : le code de supabase-js qui teste le préfixe des clés |
| Dépendances de production | 0 vulnérabilité (`npm audit --omit=dev`) |
| Worker : secrets lus dans l'environnement, jamais journalisés ; journal sans IP, pseudo ni corps | OK (`worker/log.ts`, tests du Worker) |
| Écritures publiques limitées par adresse IP : `/api/submit` 60/min, `/api/share` 120/min ; `increment_share` réservée à `service_role` | Ajouté le 02/12 (audit, points 1 et 3 ; `worker/rate-limit.ts`, migration `20261202000100`) |
| Sentry : aucune donnée identifiante, `beforeSend` filtre | OK (`src/lib/observability.ts`) |
| En-têtes et CSP sans `unsafe-inline` (PR #15) | OK, vérifié par 140 tests de bout en bout |

## 4. À vérifier sur chaque environnement (préproduction puis production)

Ces réglages ne sont pas dans le dépôt : `supabase/config.toml` ne règle que la base locale.

| # | Où | Réglage attendu | Préprod | Prod |
|---|---|---|---|---|
| 4.1 | Supabase → Authentication → Sign In / Providers | Inscriptions **désactivées** ; connexion anonyme désactivée | ✅ 29/11 | ✅ 29/11 |
| 4.2 | Supabase → Authentication → Multi-Factor | TOTP activé (inscription et vérification) | ✅ 29/11 | ✅ 29/11 |
| 4.3 | Supabase → Authentication → Policies | Mot de passe de 12 caractères minimum, avec la protection contre les mots de passe divulgués si l'offre la propose. Le local est à 6, ce qui n'est pas acceptable en ligne | ✅ 29/11 | ✅ 29/11 |
| 4.4 | Supabase → Authentication → URL Configuration | Site URL = l'URL du Worker de l'environnement ; aucune URL de redirection superflue | ✅ 29/11 | ⚠️ à refaire (nouvelle URL) |
| 4.5 | Supabase → Data API | Schémas exposés : `public` et `graphql_public` seulement (jamais `private`) | ☐ | ☐ |
| 4.6 | Supabase → SQL : `select count(*) from public.admin_users` | 1 compte, dont le TOTP a été enrôlé le jour de sa création (sinon, qui connaît le mot de passe peut enrôler son propre TOTP) | ✅ 29/11 | ☐ après la release |
| 4.7 | Cloudflare → Worker → Settings → Variables | Secrets `SUPABASE_SECRET_KEY` (clé `sb_secret_…` du **même** projet) et `TURNSTILE_SECRET_KEY` posés ; aucun secret en variable en clair | ✅ 29/11 (soumission réelle passée) | ☐ |
| 4.8 | GitHub → Settings → Environments | `staging` : `SUPABASE_ACCESS_TOKEN` est un jeton personnel `sbp_…` (le déploiement du 29/11 a échoué sur ce point). `production` : approbation manuelle requise | ✅ 29/11 | ☐ |
| 4.9 | GitHub → Settings → Branches | `main` et `develop` protégées : PR, CI verte et une approbation, sans contournement par les admins (#16 et #22 ont été fusionnées sans approbation enregistrée) | ✅ `develop` | — (`main` à vérifier) |
| 4.10 | Navigateur, sur l'URL déployée | Les tests anon de 010 rejoués à la main avec la clé publiable : `select` sur une table → refus ; `rpc/submit_playlist` → refus ; `rpc/admin_dashboard` → refus | ✅ 29/11 (6/6) | ✅ 02/12 (7/7) |

**Suivi** (Koffi, avec Claude Code) :
- **29/11, préproduction** (`cbuqrkrrgmjwaclowjky`) :
  - 4.1 à 4.4 réglés dans le tableau de bord, et compte admin créé avec TOTP enrôlé le jour même (4.6) ;
  - 4.7 : une set-list réelle est passée par `/api/submit`, ce qui suppose les deux secrets du Worker ;
  - 4.8 : déploiements automatiques verts depuis la correction du jeton ;
  - 4.10 : rejeu anon avec la clé publiable, 6 sur 6 (lecture de `playlists` et `admin_users` 401, `admin_dashboard` et `admin_set_playlist_status` 401, `submit_playlist` 404, `get_catalog` 200).
- **29/11, production** (`fqkbrbdgzqptydjsvygo`) : 4.1 à 4.3 réglés et utilisateur admin créé. La base n'a pas encore de migration : 4.6 et 4.10 se font après la release.
- **30/11** : le Worker de production s'appelle maintenant `tracklist`, servi sur `https://tracklist.concert-ebimpe.workers.dev`. La **Site URL** de la production (4.4) est à remplacer par cette adresse, et le widget Turnstile de production doit l'autoriser.
- **02/12, production** : 4.10 rejoué sur `https://tracklist.concert-ebimpe.workers.dev`, 7 sur 7 (lecture de `playlists` et `admin_users` 401, `admin_dashboard` et `admin_set_playlist_status` 401, `submit_playlist` 404, `get_catalog` 200, `/api/catalog` par le Worker 200 avec cache `MISS` au premier appel).

## 5. Risques acceptés

| Risque | Impact | Pourquoi il est accepté |
|---|---|---|
| `increment_share` est appelable par n'importe qui avec la clé publiable, sans limite de débit | Compteurs de partage gonflables par un script ; aucune donnée exposée | Choix de l'architecture (§5.7, ADR-001 : pas de limitation de débit native sur `*.workers.dev`). Ces compteurs sont indicatifs et n'apparaissent que dans le tableau de bord admin |
| Une fonction créée dans `public` sans `revoke ... from public` reste exécutable par tous (défaut de PostgreSQL qu'on ne peut pas retirer pour un seul schéma) | Fonction exposée à l'API par oubli | Bloqué en CI par le test 080, qui fige la liste exacte des fonctions de chaque rôle |
| Les cartes source (`*.js.map`) sont publiées avec le site | Le code source est lisible | Le dépôt est public : elles n'exposent rien de plus |
