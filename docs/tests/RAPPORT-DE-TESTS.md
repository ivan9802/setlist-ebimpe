# Rapport de tests : moteur de défis configurables

| | |
|---|---|
| **Date** | 11/12/2026, entre 03 h 45 et 04 h 05 (heure d'Abidjan) |
| **Version** | `feat/moteur-defis` `2f91853` ; préproduction `hute-staging` sur `15d61d7` (même code, `git diff` vide) |
| **Plan** | [`PLAN-DE-TESTS.md`](PLAN-DE-TESTS.md) |
| **Exécutant** | Claude Code, à la demande du porteur |

## 1. Synthèse

| Campagne | Prévus | Exécutés | Réussis | Échoués | Sautés / non exécutés |
|---|---:|---:|---:|---:|---:|
| 1. Statique (lint, format, types, build, budgets, secrets) | 6 | 6 | 6 | 0 | 0 |
| 2. Unitaires Vitest (50 fichiers) | 646 | 646 | 646 | 0 | 0 |
| 3. pgTAP (22 fichiers, assertions) | 606 | 599 | 599 | 0 | 7 (090, pg-safeupdate absent du banc) |
| 4. Bout en bout Playwright (2 projets × 119) | 238 | 215 | 215 | 0 | 23 (sautés à dessein, voir §4) |
| 5. Préproduction, lecture seule et refus avant la base | 25 | 25 | 25 | 0 | 0 |
| 6-7. Contrôles manuels et opérationnels (§6) | 9 | 0 | 0 | 0 | 9 (bloqués ou réservés au porteur) |
| **Total** | **1 530** | **1 491** | **1 491** | **0** | **39** |

**Mode de calcul.** Taux de réussite = réussis / exécutés = 1 491 / 1 491 = **100 %**. Taux d'exécution = exécutés / prévus = 1 491 / 1 530 = **97,5 %**. Les unités diffèrent par campagne (une assertion pgTAP, un test Vitest, un scénario Playwright, une requête HTTP, un contrôle manuel) : le total sert à suivre l'avancement, pas à pondérer les risques. Les 9 contrôles non exécutés sont justement ceux qui conditionnent la production (charge, écriture réelle, sauvegarde, téléphones).

**Anomalies** : 0 bloquante, 0 critique, 0 majeure, 3 moyennes, 1 faible ([`ANOMALIES.md`](ANOMALIES.md)).

**Mise à jour du 11/12 : ANO-01 corrigée.** Migration `20261214000100_vote_recount_lock.sql` et test `220_verrou_votes.test.sql` : 7/7 sur le banc local sans saut, 3/7 sans la migration (le test détecte le défaut). Suite pgTAP rejouée : 23 fichiers verts (606 + 7 assertions, toujours 7 sautées dans `090`). `npm run ci` rejoué : vert (646 tests). Non encore déployée en préproduction.

## 2. Statique (`npm run ci`, sortie 0)

- `eslint . --max-warnings=0`, `prettier --check .`, `tsc -b` : OK.
- `vite build` : OK.
- Budgets : chargement initial JS 100,3 / 110 Ko ; CSS 12,6 / 30 Ko ; vote 2,9 / 10 Ko ; défis 3,2 / 15 Ko ; carte PNG 5,0 / 15 Ko ; administration 100,9 / 150 Ko ; polices 61,4 / 120 Ko. Premier chargement mobile bien sous 500 Ko.
- `check:secrets` : « aucun secret dans dist/ ».

## 3. Unitaires et intégration

- Vitest : `Test Files 50 passed (50)`, `Tests 646 passed (646)`. Couvre le Worker (`tests/worker/vote.test.ts`, `submit`, `share`, `public-read`, `health`, `playlist-og` : gardes, Turnstile, délais, limiteur, idempotence, cache 5 s), les contrats partagés et la concordance SQL ↔ TypeScript (`sql-contracts.test.ts`), le constructeur admin et la page de vote.
- pgTAP sur PostgreSQL 17 autonome (`hute-db-test`) : 21 migrations + seed appliquées sur base vierge, puis 22 fichiers verts dont `180_votes` (72), `200_votes_stats` (16), `210_defis_configurables` (71). `090_safeupdate` : 7 assertions marquées `skip` (extension absente du banc) ; elles ne comptent pas comme réussies.

## 4. Bout en bout (`build:mock` puis `hute-e2e`, sortie 0)

`215 passed (6.7m)`, `23 skipped`, aucune relance (`flaky` : 0). Parcours couverts : composition de set-list (CA-02 à CA-05), partage, résultats publics, administration (connexion MFA, set-lists, modération, campagne, défis quotidiens, constructeur de vote, participations, exclusion journalisée, export, catalogue, journal), votes (scénarios 1 à 5, 8 à 10, 12 à 17 : choix unique et multiple, bornes refusées par le serveur, revote, panne puis renvoi de la même clé, seuil de 10, résultats au-delà de 100 %, cartes PNG réelles, carré et story, partage natif simulé, set-list inchangée avec des votes ouverts), axe et 320/360 px.

Les 23 tests sautés le sont par `test.skip` explicite et une seule fois chacun : 19 tests admin et 3 de recette ne tournent que sur ordinateur, 1 test « admin sur téléphone » que sur mobile. Ils ont tous été exécutés dans l'autre projet.

## 5. Préproduction (`https://hute-staging.concert-ebimpe.workers.dev`), lecture seule

Aucune écriture : seules des lectures et des `POST` refusés par les gardes du Worker, avant Turnstile et la base.

| ID | Requête | Attendu | Obtenu | Temps |
|---|---|---|---|---|
| S-01 | `GET /api/health` | 200, version | 200 `{"status":"ok","version":"15d61d7"}` | 0,56 s |
| S-02 | `GET /api/challenges` | 200, défis actifs | 200 ; vote `poll` n° 5 actif, `minSelections = maxSelections = 3`, `selectionMode: multiple` | 0,51 s |
| S-03 | `GET /api/stats` | 200 | 200 | 0,43 s |
| S-04 | `GET /api/catalog` | 200 | 200 (55,6 Ko) | 0,29 s |
| S-05 | `GET /api/challenges/5/stats` | résultats masqués sous 10 | `options: null`, totaux seuls | 0,66 s |
| S-06 | `GET /api/challenges/5/options` | options et règle | 4 titres, bornes 3-3 | 0,22 s |
| S-07 | `GET /api/challenges/3/options` (défi setlist) | 404 | 404 `not_found` | 0,45 s |
| S-08 | `GET /api/challenges/99999/stats` et `/0/stats` | 404 | 404 ×2 | 0,49 s |
| S-09 | `GET /api/nope` | 404 | 404 | 0,43 s |
| S-10 | `GET /api/challenges/5/responses` | 405 | 405 | |
| S-11 | `POST` vote sans `Origin` | 403 | 403 `forbidden_origin` | |
| S-12 | `POST` vote, `Origin: https://evil.example` | 403 | 403 `forbidden_origin` | |
| S-13 | `POST` vote en `text/plain` | 400 | 400 `validation` | |
| S-14 | `POST` vote, champ piège rempli | 403 | 403 `verification` | |
| S-15 | `POST` vote sans jeton Turnstile | 403 | 403 `verification` | |
| S-16 | `POST` vote, jeton Turnstile inventé | 403 | 403 `verification` | |
| S-17 | `POST` vote, JSON invalide | 400 | 400 `validation` | |
| S-18 | `POST` vote, corps de 5 Ko | 413 | 413 `payload_too_large` | |
| S-19 | `POST /api/submit`, pseudo `<script>…`, sans jeton | refus avant la base | 403 `verification` | |
| S-20 | En-têtes de `/` | CSP stricte, HSTS, DENY, nosniff | CSP `default-src 'self'` + Turnstile et Supabase de préproduction seulement, `frame-ancestors 'none'`, HSTS 1 an, `X-Frame-Options: DENY`, `nosniff`, COOP, `Permissions-Policy` | |
| S-21 | Bundle JS servi | aucune clé secrète | seule `sb_publishable_…` ; ni `sb_secret_`, ni `service_role` | |
| S-22 | `anon` : `select` sur 8 tables (`challenge_responses`, `challenge_response_items`, `challenge_vote_totals`, `challenge_option_stats`, `challenges`, `challenge_options`, `admin_actions`, `playlists`) | refus | `42501 permission denied` ×8 | |
| S-23 | `anon` : `admin_list_responses`, `admin_challenge_results`, `admin_challenge_timeline` | refus | `42501` ×3 | |
| S-24 | `anon` : `get_challenge_stats(5)` (lecture de secours) | autorisé, masqué sous 10 | autorisé, `options: null` | |
| S-25 | Temps de réponse | indicatif < 800 ms | 0,22 à 0,66 s par requête isolée depuis le poste local (non représentatif d'une charge) | |

Constat en passant : la migration `20261213000100` est bien appliquée en préproduction (type `poll`, colonnes `answerSource`, `minSelections`, `maxSelections` servies).

## 6. Non exécutés

| ID | Contrôle | Raison | Qui |
|---|---|---|---|
| N-01 | Parcours d'écriture réels en préproduction : vote à choix unique et multiple, revote, set-list, partage (fiche `recette-defis.md` V1 à V12) | écritures en base interdites aux outils (CLAUDE.md) | porteur |
| N-02 | Admin réel en préproduction : connexion MFA, créer, programmer, publier, annuler, exclure, exporter | idem, et identifiants admin | porteur |
| N-03 | k6 : 50 votes/s et lectures (`load-test.yml`, cible `votes`) | workflow GitHub, quota du Worker | porteur |
| N-04 | `explain analyze select private.refresh_stats();` en préproduction | accès SQL Supabase | porteur |
| N-05 | `090_safeupdate` en CI (7 assertions) et état du dernier job `supabase test db` | `gh` absent du poste, extension absente du banc | porteur |
| N-06 | Sauvegarde et restauration (`docs/procedures/restauration.md`, workflow `backup.yml`) | accès aux sauvegardes | porteur |
| N-07 | Vrais téléphones : Android Chrome, iPhone Safari, navigateurs intégrés WhatsApp et Instagram (partage natif du PNG) | matériel | porteur |
| N-08 | Tablette (aucun projet Playwright tablette) | non prévu dans la configuration | porteur, ou ajout d'un projet `iPad` |
| N-09 | Journaux Cloudflare, Sentry, page Usage (quota) pendant la recette | accès aux consoles | porteur |

La concurrence (votes simultanés, même clé, clôture pendant un vote) a été vérifiée au sprint 1 sur le banc local par un script hors dépôt (TASKS.md, MDQ-7) ; elle n'a pas été rejouée ici. L'analyse de code a fait apparaître ANO-01, non reproduite.

## 7. État général et conclusion

Le code de la branche est solide sur ce qui peut être vérifié hors préproduction : suites automatiques entièrement vertes, contrats tenus de bout en bout, protections du Worker et droits de la base effectifs en préproduction, budgets respectés, aucune régression du parcours historique de set-list.

Risques encore présents : capacité non mesurée (N-03, ANO-02, ANO-03), écriture réelle et admin non recettés en préproduction (N-01, N-02), restauration non vérifiée (N-06), concurrence vote/recalcul (ANO-01).

Corrections prioritaires, à décider par le porteur :

1. ANO-02 : passer Workers en offre payante ou allonger la relecture, avant le test de charge.
2. ANO-03 : corrigée (DEF-26, 300 votes par minute et par IP) ; à déployer avec le Worker.
3. ANO-01 : corrigée sur la branche ; à déployer en préproduction et à vérifier en CI (test 220 non sauté).
4. Exécuter N-01 à N-07.

**Conclusion : VALIDÉE SOUS RÉSERVES** pour la suite de la recette. La préproduction **n'est pas** validée pour la production : les conditions de la section 4 de [`CHECKLIST-PREPRODUCTION.md`](CHECKLIST-PREPRODUCTION.md) ne sont pas remplies.
