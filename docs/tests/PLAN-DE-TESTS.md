# Plan de tests : moteur de défis configurables et non-régression

| | |
|---|---|
| **Version testée** | branche `feat/moteur-defis` (`2f91853`), identique au commit `15d61d7` (fusion de la PR #61 dans `develop`) servi par `hute-staging` |
| **Date** | 11/12/2026 |
| **Environnements** | poste local (WSL, sans Docker) et préproduction `hute-staging` en lecture seule. **Production : hors périmètre, aucun accès** |
| **Rapport** | [`RAPPORT-DE-TESTS.md`](RAPPORT-DE-TESTS.md), anomalies dans [`ANOMALIES.md`](ANOMALIES.md), validation dans [`CHECKLIST-PREPRODUCTION.md`](CHECKLIST-PREPRODUCTION.md) |

## 1. Audit de l'existant

### 1.1 Architecture testée

```
Navigateur (React 19, Vite, PWA)
  │  GET  /api/catalog | stats | challenges | challenges/:id/{stats,options}   (mémoire du Worker : 60 s, 30 s, 30 s, 5 s, 30 s)
  │  POST /api/submit | share | challenges/:id/responses                        (gardes → Turnstile → Zod → RPC)
  ▼
Worker Cloudflare (worker/index.ts) ── siteverify Turnstile (3 s)
  │  clé secrète, PostgREST /rest/v1/rpc/*  (5 s)
  ▼
Supabase PostgreSQL : fonctions SECURITY DEFINER, RLS, pg_cron (refresh_stats), journal admin_actions
  ▲
Console admin (supabase-js, session authentifiée + MFA, is_admin())
```

- Écritures publiques : uniquement par le Worker puis des fonctions SQL contrôlées (ADR-005, ADR-007). Le navigateur garde une lecture directe de secours de PostgREST avec la clé publiable.
- Votes (ADR-014 à ADR-019) : `submit_challenge_response_v2` vérifie dans une transaction le défi actif, la forme de la sélection, les bornes `min_selections`/`max_selections` et l'appartenance des options, puis met à jour `challenge_option_stats` et `challenge_vote_totals`. Idempotence par `(challenge_id, idempotency_key)`.
- Résultats publics : lus dans les compteurs, masqués sous 10 participations valides ; relus toutes les 10 s par la page quand elle est visible.

### 1.2 Inventaire

| Couche | Contenu | Tests existants |
|---|---|---|
| Base | 21 migrations ; dernière : `20261213000100_defis_configurables.sql` (type `poll`, 60 options, `challenge_response_items`, `challenge_vote_totals`) | 22 fichiers pgTAP, 606 assertions |
| Worker | 6 routes (`health`, `public-read`, `submit`, `vote`, `share`, `playlist-og`), gardes, limiteurs `SUBMIT/SHARE/VOTE_LIMITER` | `tests/worker/*.test.ts` (6 fichiers) |
| Partagé | contrats `api-types.ts`, `admin-contracts.ts`, schémas Zod `schemas.ts`, codes d'erreur | `shared-*.test.ts`, `sql-contracts.test.ts` |
| Front public | accueil, composition de set-list, défis, page de vote, résultats, cartes PNG | 50 fichiers Vitest au total ; 13 spécifications Playwright (mobile Pixel 7 et ordinateur), axe |
| Admin | constructeur de défis, publication, participations, exclusion, export CSV, journal | `admin-*.test.ts`, `challenge-builder.test.tsx`, `admin.spec.ts` |
| Charge | `tests/load/charge.js` (k6) via `.github/workflows/load-test.yml`, cible préproduction seulement | non relancé depuis le moteur de défis |

### 1.3 Lacunes repérées avant exécution

1. pg-safeupdate n'existe pas sur le banc local : les 7 assertions de `090_safeupdate` y sont sautées ; seule la CI les exécute.
2. Aucun projet Playwright tablette (seulement Pixel 7 et ordinateur).
3. Pas de test automatisé de concurrence entre un vote et `refresh_stats_full` (recalcul complet déclenché par l'admin).
4. Le parcours d'écriture réel en préproduction (Turnstile réel, base réelle) n'a pas de test automatisé : il repose sur la fiche `docs/procedures/recette-defis.md` (V1 à V12).
5. Le test de charge k6 des votes n'a tourné que contre un faux serveur.

## 2. Stratégie et règles

| Niveau | Outil | Où | Commande |
|---|---|---|---|
| 1. Statique | ESLint, Prettier, `tsc -b`, build, budgets, secrets | local | `npm run ci` |
| 2. Unitaires | Vitest (+ Testing Library, jsdom) | local | `npm run ci` |
| 3. Intégration base | pgTAP sur PostgreSQL 17 autonome (rôles Supabase imités) | local | `~/.local/bin/hute-db-test "$PWD"` |
| 4. Bout en bout | Playwright + axe, API simulée (`build:mock`) | local | `npm run build:mock && ~/.local/bin/hute-e2e` |
| 5. Sécurité | requêtes HTTP refusées avant la base, droits `anon`, en-têtes | préproduction, lecture seule | `curl` |
| 6. Performance | k6 (workflow GitHub) ; temps de réponse unitaires | préproduction | porteur |
| 7. Non-régression | suites 1 à 4 complètes (set-list, partage, résultats, admin historiques) | local | idem |

Règles appliquées :

- Aucune écriture en préproduction par un outil : seules des lectures `GET` et des `POST` refusés par les gardes du Worker **avant** Turnstile et la base. Les écritures réelles (vote, set-list, admin) restent à la recette manuelle du porteur (CLAUDE.md : aucun outil ne touche les données Supabase).
- Aucune requête vers la production.
- Aucune protection désactivée ; un test sauté ou non exécuté est compté comme tel, jamais comme réussi.
- Données de test : celles des faux serveurs du dépôt (`tests/fixtures/`, `scripts/mock-api.ts`) et du `seed.sql` du banc local.

## 3. Scénarios et critères d'acceptation

### A. Architecture et infrastructure

| ID | Scénario | Critère | Niveau |
|---|---|---|---|
| A-01 | `/api/health` en préproduction | 200, `version` = commit déployé | 5 |
| A-02 | Lectures publiques servies par le Worker | 200, JSON valide, `x-cache` | 5 |
| A-03 | Base ou Turnstile injoignable, délai dépassé | `unavailable` (503), aucune écriture, copie en mémoire servie ≤ 15 min | 2 |
| A-04 | Cache des résultats d'un vote | ≤ 5 s côté Worker, relecture 10 s côté page, page masquée : pas de relecture | 2, 4 |
| A-05 | Configuration des environnements | préproduction sur `cbuqrkrrgmjwaclowjky`, liaisons de limiteurs distinctes de la production | revue |

### B. Backend et API

| ID | Scénario | Critère | Niveau |
|---|---|---|---|
| B-01 | Vote à choix unique et multiple valide | 201, `optionIds` dans l'ordre des options | 2, 3 |
| B-02 | Même clé d'idempotence renvoyée | 200, mêmes choix, un seul enregistrement | 2, 3 |
| B-03 | Nombre de choix hors bornes | 400 `HUTE_SELECTION_COUNT`, rien d'écrit | 3, 4 |
| B-04 | Option d'un autre défi, doublon, `null` | `HUTE_OPTION_INVALID` | 3 |
| B-05 | Défi clos, brouillon, annulé, setlist | `challenge_closed` (409) | 3, 4 |
| B-06 | Corps historique `optionId` | accepté (compatibilité) | 2 |
| B-07 | Erreurs HTTP : méthode, route, JSON, taille | 405, 404, 400, 413 | 2, 5 |
| B-08 | Statistiques cohérentes | Σ des options = `selections` ; `participations` = votes valides ; pourcentages sur les participations | 3 |

### C. Base de données

| ID | Scénario | Critère | Niveau |
|---|---|---|---|
| C-01 | Migrations appliquées dans l'ordre sur base vierge + seed | 21/21 sans erreur | 3 |
| C-02 | Contraintes : bornes 1–60, source figée, options verrouillées après publication | refus par la base, même en SQL direct | 3 |
| C-03 | Sélections et participations immuables | `HUTE_RESPONSE_IMMUTABLE` | 3 |
| C-04 | Droits : `anon`/`authenticated` sans accès aux tables ; fonctions admin réservées | inventaire 010/080 ; refus réels en préproduction | 3, 5 |
| C-05 | Exclusion d'une participation | compteurs décrémentés dans la transaction, journal `admin_actions` | 3 |
| C-06 | Recalcul complet `refresh_stats_full` | compteurs identiques à un recomptage depuis les sélections | 3 |
| C-07 | Concurrence (votes simultanés, même clé, clôture) | pas d'interblocage, pas de double comptage | 3, analyse |
| C-08 | Sauvegarde et restauration | procédure `docs/procedures/restauration.md` rejouée | porteur |

### D. Frontend et expérience

| ID | Scénario | Critère | Niveau |
|---|---|---|---|
| D-01 | 320, 360 px à 1 440 px | aucun défilement horizontal | 4 |
| D-02 | Sélection simple et multiple, compteur, bornes | bouton bloqué hors bornes ; refus serveur affiché | 4 |
| D-03 | États chargement, erreur, vide, succès | messages en français, derniers résultats gardés en cas d'erreur | 2 |
| D-04 | Cartes PNG personnelle, collective, story, carré | vrais PNG aux dimensions prévues ; partage natif simulé | 4 |
| D-05 | Accessibilité | axe sans violation sérieuse ; parcours au clavier | 4 |
| D-06 | Budgets | `npm run check:budgets` | 1 |
| D-07 | Vrais téléphones, navigateurs intégrés | partage du PNG | porteur |

### E. Métier

| ID | Scénario | Critère | Niveau |
|---|---|---|---|
| E-01 | Créer, modifier, publier, annuler, clôturer un défi | chaque action journalisée | 3, 4 |
| E-02 | Plusieurs défis actifs, séries | chevauchement refusé dans une même série seulement | 3, 4 |
| E-03 | Options tirées du catalogue (titres, guests), réordonnées | 2 à 60 options actives à la publication ; `max ≤ nombre d'options` | 3, 4 |
| E-04 | Participations répétées (ADR-016) | nouvelle clé = nouvelle participation | 3, 4 |
| E-05 | Résultats au seuil de 10 | masqués dessous, visibles dessus | 3, 4 |
| E-06 | Création de set-list historique | inchangée avec des votes ouverts | 4 |
| E-07 | Guests présentés comme souhaits de fans, pas de classement individuel | revue des écrans | 4 |

### F. Sécurité

| ID | Scénario | Critère | Niveau |
|---|---|---|---|
| F-01 | Origine absente ou étrangère | 403 `forbidden_origin` | 2, 5 |
| F-02 | Champ piège, jeton absent ou faux | 403 `verification` | 2, 5 |
| F-03 | Limitation de débit | 429 au-delà de la limite | 2 |
| F-04 | Données malformées, injection dans le pseudo | 400 ou refus avant la base ; requêtes SQL paramétrées (RPC) | 2, 3, 5 |
| F-05 | Clés dans le bundle | aucune clé secrète ; seule la clé publiable | 1, 5 |
| F-06 | Réponses d'erreur | code et `requestId` seulement, aucun texte de la base | 2, 5 |
| F-07 | En-têtes | CSP stricte, HSTS, `X-Frame-Options: DENY`, `nosniff` | 2, 5 |
| F-08 | Admin : MFA, compte sans droit refusé | refus et journal | 3, 4 |

### G. Performance et robustesse

| ID | Scénario | Critère | Niveau |
|---|---|---|---|
| G-01 | k6 : 50 votes/s + lectures | vote p95 < 1 s, lectures p95 < 500 ms, 0 erreur serveur | 6 (porteur) |
| G-02 | `refresh_stats` sous charge | durée mesurée (`explain analyze`) | 6 (porteur) |
| G-03 | Temps de réponse unitaires des lectures | indicatif < 800 ms | 5 |
| G-04 | Quota Worker (offre gratuite 100 000 requêtes/jour) | estimation avec la relecture de 10 s | analyse |

## 4. Critères de sortie

Reprennent la section 7 de la demande : parcours critiques complets, suites automatiques vertes, aucune anomalie bloquante ou critique ouverte, non-régression vérifiée, statistiques cohérentes, sécurité concluante, performance mesurée en préproduction, sauvegarde et restauration vérifiées. Le détail est dans [`CHECKLIST-PREPRODUCTION.md`](CHECKLIST-PREPRODUCTION.md).
