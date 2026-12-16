# Revue de sécurité avant la mise en production

Date : 15/12/2026. Branche : `feat/audit-preproduction`, construite à partir de `develop` (`f87a7ef`).
Périmètre : le code du dépôt (23 migrations, le Worker, le client) et la préproduction (`hute-staging`) pour des contrôles non intrusifs. **La production n'a pas été sondée.**

## Synthèse

Je n'ai trouvé aucune faille bloquante. Les écritures publiques passent toutes par le Worker (Turnstile, limitation de débit, idempotence, contrôle de l'origine), puis par des fonctions SQL `security definer` dont le `search_path` est figé. Le rôle `anon` n'exécute que des fonctions de lecture. Toutes les fonctions d'administration exigent un compte admin connecté avec la double authentification (`aal2`).

Deux points mineurs restent ouverts (section 4). Le test de restauration d'une sauvegarde reste à faire : c'est le seul vrai préalable à la mise en production (section 5).

## 1. Méthode

| Contrôle | Comment | Résultat |
|---|---|---|
| Dépendances | `npm audit` | 0 vulnérabilité |
| Secrets dans le dépôt | `git ls-files` (aucun `.env` ni `.dev.vars` suivi) et `npm run check:secrets` sur `dist/` | Rien trouvé |
| Fonctions SQL | Script d'analyse statique sur la dernière définition de chaque fonction des 23 migrations | Voir section 2 |
| Droits `EXECUTE` | Relevé des `grant` et des `revoke` sur l'ensemble des migrations | Voir section 2 |
| Worker | Lecture de `worker/` (routes, garde-fous, limiteurs) et de `wrangler.toml` | Voir section 3 |
| En-têtes HTTP | `curl -I` sur la préproduction | HSTS, CSP, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` et COOP présents |
| Requête forgée | `POST /api/submit` vide sur la préproduction | 403 (origine refusée) |
| CORS | Requête avec une origine étrangère sur la préproduction | Aucun `Access-Control-Allow-Origin` renvoyé |
| Tests automatisés | pgTAP (24 fichiers), tests du Worker, E2E `securite.spec.ts` | Tous verts (CI locale du 15/12) |

Ce qui n'a **pas** été fait : test d'intrusion, conseiller de sécurité Supabase (*Advisors*), contrôles sur la production. La règle du projet interdit aux outils de toucher Supabase et la production. Ces contrôles reviennent au porteur (section 5).

## 2. Base de données

- **`security definer`** : 44 des 62 fonctions le sont. Toutes fixent `set search_path = ''`, donc aucun détournement par un objet homonyme n'est possible.
- **Droits par défaut** : `alter default privileges … revoke all on functions from anon, authenticated, service_role`. Les 28 fonctions du schéma `public` retirent aussi explicitement `EXECUTE` à `public`.
- **Accès `anon`** : seulement les lectures `get_catalog`, `get_stats`, `get_challenges`, `get_challenge_options`, `get_challenge_stats` et `get_public_playlist`. `increment_share` a été réservée à `service_role` le 02/12 (migration `20261202000100`).
- **Écritures publiques** : `submit_playlist_v3` et l'enregistrement d'un vote ne sont accessibles qu'à `service_role`, c'est-à-dire au Worker. Les plafonds (30 titres, 10 guests, DEF-29) sont vérifiés à la fois dans la fonction et par des contraintes `check` sur la table.
- **Admin** :
  - `is_admin()` exige le rôle `authenticated`, un jeton `aal2` (TOTP) et une ligne dans `admin_users`.
  - Les 15 fonctions `public.admin_*` vérifient `private.require_admin()` ou `is_admin()`.
  - La seule autre fonction relevée par l'analyse, `private.challenge_admin_json`, est interne et n'est accessible à aucun rôle d'API.
- **Journal** :
  - Les écritures sur `projects`, `tracks`, `guests`, `campaign_settings`, `blocked_terms` et `challenges` sont journalisées par déclencheur (`private.audit_row`), que la modification vienne de l'API ou de l'éditeur SQL. Le réglage des plafonds (DEF-29) est donc journalisé.
  - Le recalcul des statistiques et la modération des participations écrivent eux-mêmes dans `admin_actions`.

## 3. Worker

- **Origine et contenu** : `assertAllowedOrigin` et `assertJsonContentType` sur chaque `POST`. Les corps sont limités à 4 096 octets (le plus gros envoi valide, 30 titres et 10 guests, passe et fait l'objet d'un test).
- **Turnstile** : vérifié par le serveur pour les dépôts de set-list (`submit`) et les votes (`vote`). `share` n'a pas de Turnstile : c'est un simple compteur anonyme, limité par adresse IP.
- **Limitation de débit** : les limiteurs Cloudflare `SUBMIT` (60/min), `SHARE` (120/min) et `VOTE` (300/min) sont déclarés pour la production et pour la préproduction. L'adresse IP sert de clé de comptage, sans être journalisée ni transmise à la base. Si le limiteur tombe en panne, la requête passe ; Turnstile et la base restent alors les vraies protections. Ce choix est assumé et commenté dans le code.
- **Idempotence** : une clé est exigée pour chaque dépôt et chaque vote. « VOTER ENCORE » tire une clé neuve (ADR-016) ; un nouvel essai après une panne réseau reprend la même clé (test unitaire).
- **CORS** : aucun en-tête n'est envoyé, l'API ne sert que la même origine.
- **CSP** : `script-src` est limité à `'self'` et Turnstile, `object-src 'none'` et `base-uri 'self'`. `img-src` est limité à `'self'`, `data:`, `blob:` et Supabase.

## 4. Points ouverts (non bloquants)

| # | Constat | Gravité | Correction proposée | Charge |
|---|---|---|---|---|
| S1 | L'export CSV des participations (`admin_export_playlists`, des pseudos publics et des choix) n'est pas inscrit dans `admin_actions`. La fonction est `stable` et ne peut donc pas écrire. | Mineur | Inscrire l'export dans le journal depuis l'admin, par un appel `volatile` dédié. C'est une nouvelle migration, à décider par le porteur. | Petit |
| S2 | Le format d'URL d'image accepte toute adresse `https://`, alors que la CSP n'autorise que la même origine et Supabase. Une image hébergée ailleurs serait donc bloquée. | Mineur | Aucune pour l'instant : les 101 images sont rapatriées sous `/images/`, et un portrait bloqué retombe sur le monogramme (DEF-30). À resserrer si d'autres hébergeurs sont un jour admis. | Petit |

## 5. À faire par le porteur avant la production

1. **Tester une restauration de sauvegarde.** La dernière sauvegarde de la production date du 14/12 à 14:15, alors que la tâche est prévue toutes les 6 heures. Il faut expliquer cet écart, puis restaurer une sauvegarde sur un projet jetable.
2. **Lancer *Advisors › Security* et *Advisors › Performance*** dans le tableau de bord Supabase, sur la préproduction puis sur la production. Ce sont des lectures seules, faites par le porteur.
3. **Vérifier que la double authentification est active** sur chaque compte de `admin_users` en production.
4. Relancer `npm audit` et `npm run check:secrets` sur le commit final de `main`.
