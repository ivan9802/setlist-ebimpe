# Finalisation avant la mise en production (develop → main, 15/12/2026)

Références : [clarifications](docs/audit/clarifications-preproduction.md), [sécurité](docs/audit/revue-securite-preproduction.md), [performance](docs/audit/performance-preproduction.md), [recette](docs/recette/recette-preproduction-2026-12-15.md), [retour arrière](docs/procedures/rollback.md), [description de la PR](docs/audit/pr-develop-vers-main.md), DEF-29 à DEF-32.

- [x] Audit et décisions D1 à D4 (DEF-29 à DEF-32)
- [x] DEF-29 : plafonds de 30 titres et 10 guests, réglables dans l'admin (migration `20261215000100`)
- [x] DEF-32 : après une set-list, aperçu de la carte, résultats, « COMPOSER UNE NOUVELLE SET-LIST »
- [x] Après un vote : carte, pseudo, partage, résultats, « VOTER ENCORE » ; autres défis si le vote est clos
- [x] DEF-30 : portraits autorisés dans les votes, monogrammes sur les PNG
- [x] Revue de sécurité (aucune faille bloquante ; S1 et S2 mineurs)
- [x] Mesures de performance reproductibles (`tests/e2e/performance.spec.ts`)
- [ ] OPS : recette manuelle R1 à R10 en préproduction
- [ ] OPS : expliquer l'écart de sauvegarde (14/12 à 14:15) et tester une restauration
- [ ] OPS : répéter le retour arrière en préproduction
- [ ] OPS : k6 contre la préproduction (accord du porteur)
- [ ] FRONT : LCP au-dessus de 2,5 s sur `/`, `/defis` et `/resultats` (4G lente, processeur ×4)
- [ ] Accord écrit du porteur, puis PR `develop` → `main`

# Tâches : moteur de défis configurables

Références : [audit](docs/audit/evolution-moteur-defis.md), [ADR-017](docs/adr/017-moteur-defis-configurables.md) à [ADR-020](docs/adr/020-cartes-defis-generiques.md), [`DECISIONS.md`](DECISIONS.md) (DEF-17 à DEF-25).
Branche : `feat/moteur-defis`, depuis `origin/develop` (DEF-23).

## Sprint 0 : audit et architecture

- [x] Audit `docs/audit/evolution-moteur-defis.md` ; décisions D1 à D10 validées le 10/12/2026 (DEF-17 à DEF-25)
- [ ] OPS : confirmer le job *staging* de `6f5313b` (PR #59) et `supabase migration list` sur `hute-staging` (non vérifiable par un outil)

## Sprint 1 : modèle de données et Backend

- [x] MDQ-1 BACK : migration `20261213000100_defis_configurables.sql` (type `poll`, source, bornes, 60 options, `challenge_response_items`, `challenge_vote_totals`, reprise des votes existants)
- [x] MDQ-2 BACK : `submit_challenge_response_v2` ; `submit_challenge_response` devenue une enveloppe
- [x] MDQ-3 BACK : compteurs dans la transaction du vote, exclusion, `private.recount_votes` dans `refresh_stats_full`
- [x] MDQ-4 BACK : `get_challenges`, `get_challenge_options`, `get_challenge_stats` étendus (règle de sélection, lecture directe des compteurs)
- [x] MDQ-5 BACK : `admin_save_challenge` (source, bornes, plus de création de duel ni de chanson d'entrée), publication, `admin_challenge_results`, `admin_challenge_timeline`, `admin_list_responses` (`optionIds`)
- [x] MDQ-6 Worker : `optionIds` + corps historique, `HUTE_SELECTION_COUNT`, cache de 5 s des résultats ; contrats partagés, faux serveur, export CSV à plusieurs choix
- [x] MDQ-7 QA : pgTAP `210_defis_configurables.test.sql` (71) ; 080, 180, 190, 200 mis à jour ; `vote.test.ts`, `sql-contracts.test.ts`, `shared-votes.test.ts` ; reprise des données et concurrence vérifiées sur le banc local (script hors dépôt)
- [ ] OPS : test 090 (pg-safeupdate) en CI pour `refresh_stats_full` (sauté sur le banc local)

## Sprint 2 : constructeur admin

- [x] MDQ-9 : maquettes courtes (DEF-24), `docs/maquettes/moteur-defis-basse-fidelite.md`, à valider par le porteur
- [x] MDQ-10 : étapes informations, catalogue (recherche, filtre, réordonnancement), règle
- [x] MDQ-11 : prévisualisation (formulaire de vote du fan, 360 px) : `VoteOptions` partagé avec la page de vote
- [x] MDQ-12 : résultats, évolution, export
- [x] MDQ-13 QA : `admin-challenges.test.ts`, `challenge-builder.test.tsx`, E2E admin 1, 6, 7, 9, 11

## Sprint 3 : parcours public

- [x] MDQ-14 à MDQ-17 : cartes de défis (type et consigne), choix multiple avec compteur, confirmation de tous les choix, revote ; E2E 12 à 16 (`votes.spec.ts`), 3, 4 et 10 inchangés et verts
- [x] Carte personnelle et carte de résultats d'une question : livrées au sprint 4

## Sprint 4 : résultats rapides et cartes

- [x] MDQ-18 : relecture 10 s (`VOTE_STATS_POLL_INTERVAL_MS`, `staleTime`), `computedAt`, derniers résultats gardés en cas d'erreur
- [x] MDQ-19 à MDQ-21 : cartes génériques et carré (ADR-020), partage ; tests (`vote-card`, `vote-page`, E2E 4, 5 et 17)

## Sprint 5 : recette, sécurité, performance, préproduction

- [x] Campagne de tests du 11/12/2026 (`docs/tests/`) ; ANO-01 corrigée : migration `20261214000100_vote_recount_lock.sql`, pgTAP `220_verrou_votes.test.sql` (7)
- [x] ANO-03 corrigée : `VOTE_LIMITER` à 300 par minute et par IP (DEF-26)
- [x] ANO-02 (quota du Worker) : offre gratuite gardée, relecture des votes à 30 s, surveillance des quotas (DEF-37, `docs/finops/`) ; reste à créer le jeton et l'environnement GitHub `finops` (`docs/finops/runbook.md` §1)
- [x] Carte de vote au pseudo (DEF-27, ADR-020 §6) : `VotePage`, `VoteShare`, `VoteCard`, `useImageShare` (aperçu, rendu périmé ignoré) ; unitaires `vote-page`, `vote-card` ; E2E 4, 17, 18
- [ ] Recette V13 (carte au pseudo) sur de vrais téléphones
- [ ] MDQ-22 à MDQ-26 : k6 à 50 votes/s, revue de sécurité, `hute-staging` (migration puis Worker), vrais téléphones, retour arrière ; production seulement avec accord écrit

---

# Tâches : défis de vote (duel de guests, chanson d'entrée)

Références : [audit](docs/audit/evolution-defis.md), [ADR-013](docs/adr/013-defis-simultanes-series.md) à [ADR-016](docs/adr/016-participations-repetees.md), [`DECISIONS.md`](DECISIONS.md) (DEF-10 à DEF-16).
Branche : `feat/defis-votes`, empilée sur `feat/retrait-duo-aller-a` (DEF-11).

## Sprint 0 : audit, cadrage, architecture

- [x] Audit du dépôt et des branches, contrôles exécutés (`docs/audit/evolution-defis.md`)
- [x] Décisions du porteur D1 à D8 (DEF-10 à DEF-16)
- [x] ADR-013 (séries), ADR-014 (votes indépendants), ADR-015 (types et cartes), ADR-016 (votes répétés)
- [x] Retrait du duo rêvé et de « Aller à » sur `feat/retrait-duo-aller-a` (poussée, PR à ouvrir)
- [x] Contrats TypeScript (`api-types.ts`, `admin-contracts.ts`, `challenges.ts`, `schemas.ts`, `errors.ts`, `constants.ts`), tests `shared-votes.test.ts`, et `docs/api/defis-votes.md`
- [~] E2E intermittents CA-05 et CA-NF-10 (`recette.spec.ts`) : les deux tests attendent désormais le titre de la page d'arrivée. Sur 4 répétitions : aucun échec définitif, mais 5 tests de recette ne passent qu'à la seconde tentative quand la machine est chargée. À revoir en CI

## Sprint 1 : base de données et API de participation

- [x] BACK : migration `20261211000100_votes.sql` : `kind`, `series_key`, `btree_gist`, exclusion par série ; `get_challenges` (`active`, `upcoming`, `kind`) ; rattachement limité à `setlist`
- [x] BACK : `challenge_options` (verrouillage par déclencheur), `challenge_responses`, `challenge_option_stats`, `submit_challenge_response`, `get_challenge_options`, `refresh_stats` et `refresh_stats_full` étendus
- [x] BACK : admin : `admin_save_challenge` (type, série), `admin_set_challenge_options`, publication et annulation étendues, `admin_exclude_response`
- [x] BACK : Worker `POST /api/challenges/:id/responses` (`VOTE_LIMITER`, Turnstile action `vote`, Zod), `GET /api/challenges/:id/options` en cache
- [x] BACK : pgTAP `180_votes.test.sql` (72 assertions) ; tests 010 et 080 mis à jour ; `tests/worker/vote.test.ts` ; `sql-contracts.test.ts`
- [ ] BACK : test 090 (pg-safeupdate) pour `refresh_stats_full` étendu : sauté sur le banc local, à vérifier en CI
- [ ] OPS : `btree_gist` et migration sur `hute-staging` (sprint 5), avant le Worker

## Sprint 2 : interface publique et parcours de vote

- [x] FRONT : maquettes basse fidélité (DEF-16, `docs/maquettes/votes-basse-fidelite.md`), écrites avec l'implémentation : **à valider par le porteur**
- [x] FRONT : accueil à plusieurs défis (« Votes en cours ») ; `/defis` liste les votes ; page `/defis/:id/voter` (duel en monogrammes, chanson d'entrée) ; confirmation et revote ; résultats d'un vote au seuil, relus toutes les 30 s
- [x] FRONT : API simulée (`scripts/mock-api.ts`, `tests/fixtures/challenges-public.ts`, `mockVote`)
- [x] Tests : unitaires `votes.test.ts`, `vote-page.test.tsx` ; E2E `votes.spec.ts` (scénarios 1, 2, 3, 8, 9, 10 ; axe, 320 px)

## Sprint 3 : administration multi-types

- [x] BACK : migration additive `20261212000100_votes_admin.sql` (`admin_list_responses`) ; pgTAP `190_votes_admin.test.sql` (8) ; 080 mis à jour
- [x] FRONT : type et série, options tirées du catalogue (2 guests, 2 à 20 titres), verrouillage après publication, participations d'un vote (exclusion avec motif, export CSV), journal lisible
- [x] Tests : faux Supabase étendu (`tests/fixtures/challenges.ts`) ; `admin-challenges.test.ts` ; E2E `admin.spec.ts` (scénarios 6, 6 bis, 7)

## Sprint 4 : statistiques, cartes PNG et partage

- [x] BACK : vérification des agrégations, du seuil et des instantanés : pgTAP `200_votes_stats.test.sql` (16), sans nouvelle migration
- [x] FRONT : résultats classés par participations (la base renvoie l'ordre de l'admin), masqués sous le seuil, relus toutes les 30 s
- [x] FRONT : quatre modèles de carte (`VoteCard` : duel ou chanson d'entrée, personnelle ou collective) en 1 080 × 1 350 et 1 080 × 1 920 ; partage par le moteur commun `useImageShare` (partage natif du PNG sur mobile, téléchargement, WhatsApp, lien)
- [x] Tests : `vote-card.test.tsx`, `vote-page.test.tsx` ; E2E 4 (vrais PNG, partage natif simulé) et 5 (seuil)
- [ ] OPS : partage natif à vérifier sur de vrais téléphones (Android Chrome, iPhone Safari, navigateurs intégrés WhatsApp et Instagram) en recette, sprint 5

## Sprint 5 : intégration, performance et préproduction

- [x] OPS : k6 étendu aux votes (`submit_challenge_response`, lectures `/api/challenges`, options et résultats ; vote p95 < 1 s, lectures p95 < 500 ms), entrée `vote_rate` et cible `votes` du workflow ; vérifié contre un faux serveur local, pas encore en préproduction
- [x] BACK : durée de `refresh_stats` mesurée sur le banc local (0,8 s pour 1 800 votes en attente, 2 à 3 s pour un lot de 5 000, 1,4 s pour un recalcul complet de 118 800) : `docs/procedures/defis.md`
- [x] OPS : retour arrière rejoué sur le banc local (suite pgTAP de `develop` sur le schéma des votes : tout passe sauf les inventaires de droits 010 et 080, attendus) ; procédure et effets visibles dans `docs/procedures/defis.md`
- [x] Fiche de recette des votes V1 à V12 (`docs/procedures/recette-defis.md`), dont le partage sur de vrais téléphones
- [ ] OPS : PR `feat/retrait-duo-aller-a` puis `feat/defis-votes` vers `develop` ; la fusion applique les migrations sur `hute-staging` et déploie le Worker (workflow *Deploy*)
- [ ] OPS : en préproduction : recette V1 à V12, k6 votes, `explain analyze select private.refresh_stats();`, test 090 en CI
- [ ] OPS : production **après accord écrit du porteur** et sauvegarde vérifiée

---

# Tâches : défis quotidiens

« UN JOUR, UN DÉFI. LES ULTRAS DÉCIDENT. »

Références : [`docs/architecture/contrats-defis.md`](docs/architecture/contrats-defis.md), [ADR-010](docs/adr/010-defis-quotidiens.md), [ADR-011](docs/adr/011-soumission-v2-defi.md), [`DECISIONS.md`](DECISIONS.md).
Branche : `feat/defis-quotidiens` (depuis `origin/main`). Rôles : **BACK** (PostgreSQL, Worker), **FRONT** (interface, admin, partage), **OPS** (CI, préproduction, déploiement).

Légende : `[x]` fait, `[ ]` à faire, `[~]` en cours.

---

## Sprint 0 : validation technique et contrats

- [x] Plan technique validé par le porteur (DEF-1 à DEF-4)
- [x] OPS : dépôt local à jour (`main` et `develop` avancés sans fusion sur `origin`), branche créée depuis `origin/main`
- [x] BACK : ADR-010 (modèle des défis) et ADR-011 (soumission v2)
- [x] BACK : contrats publics dans `shared/api-types.ts` (`Challenges`, `ChallengeSummary`, `ChallengeStats`)
- [x] BACK : contrats admin dans `shared/admin-contracts.ts` (`AdminChallenge`, `ChallengeInput`, `CHALLENGE_SQL_ERRORS`)
- [x] BACK : code d'erreur `challenge_closed` (409, `HUTE_CHALLENGE_CLOSED`) et son message
- [x] FRONT/BACK : règles partagées `shared/challenges.ts` (état à l'heure, validation de saisie) et leurs tests
- [x] Documentation des contrats, des migrations, du déploiement et du rollback
- [~] FRONT : maquettes 19 à 24 (Figma, basse fidélité). En attente de la connexion Figma
- [ ] OPS : préproduction `hute-staging` alignée sur `origin/main` (migrations jusqu'à `20261202000100`), sauvegarde de production vérifiée

**Critères d'acceptation**
- `npm run typecheck`, `npm run lint` et `npm test` passent sur la branche.
- Chaque champ des contrats a un type et une source SQL désignée.
- Le porteur a validé les maquettes.

## Sprint 1 : base de données et gestion administrative

- [x] BACK : migration `20261206000100_challenges.sql` (table, contraintes, exclusion GiST, `challenge_id`, index, RLS, `audit_row`, immuabilité)
- [x] BACK : `private.challenge_status`, `private.active_challenge_id`
- [x] BACK : migration `20261206000200_challenges_admin.sql` : `admin_list_challenges`, `admin_save_challenge`, `admin_publish_challenge`, `admin_close_challenge`, `admin_cancel_challenge` (journal par `audit_row`)
- [x] BACK : pgTAP `120_defis.test.sql` (41 assertions), test 080 mis à jour ; concordance des longueurs et des codes dans `sql-contracts.test.ts`
- [x] FRONT : section « Défis » de l'admin (liste, panneau de saisie en heure d'Abidjan, publier, clôturer, annuler) ; filtre « Défis » du journal
- [x] FRONT : faux Supabase étendu (`tests/fixtures/challenges.ts`), tests unitaires `admin-challenges.test.ts`, E2E admin « défis quotidiens »
- [x] Fiche `docs/procedures/defis.md`
- [ ] OPS : migrations appliquées en préproduction (`hute-staging`), `supabase test db` vert en CI
- [ ] FRONT : maquettes 21 et 22 à valider (Figma connecté, fichier à produire)

**Critères d'acceptation**
- Deux défis publiés qui se chevauchent sont refusés par la base (`HUTE_CHALLENGE_OVERLAP`), même par SQL direct.
- Un compte authentifié non admin ne peut ni lire ni écrire un défi (`HUTE_FORBIDDEN`, RLS).
- Chaque création, modification, publication, clôture et annulation laisse une ligne dans `admin_actions`.
- Un défi publié passe seul d'« à venir » à « actif » puis à « terminé » à l'heure prévue.

## Sprint 2 : affichage public et participation

- [x] BACK : migration `20261207000100_submit_v2.sql` : `submit_playlist_v2`, `submit_playlist` en enveloppe, `get_challenges` (ouverte à `anon`)
- [x] BACK : `challengeId?` dans `SubmitRequest` et `SubmissionSchema` ; Worker branché sur la v2 ; route `GET /api/challenges` dans `public-read.ts` (mémoire de 30 s)
- [x] BACK : pgTAP `130_soumission_defi.test.sql` (24 assertions), tests 010 et 080 mis à jour ; tests Worker (v2, `challenge_closed`, `/api/challenges`)
- [x] FRONT : bloc « DÉFI DU JOUR » de l'accueil (aucun, à venir, actif, terminé ; bouton « RELEVER LE DÉFI » masqué si la campagne est close) ; bascule à l'heure sans relecture
- [x] FRONT : rappel du défi dans le compositeur (bandeau aux étapes 1 et 2, ligne au récapitulatif), envoi de `challengeId`, `challenge_closed` : bannière, relecture des défis, renvoi avec la même clé pour le défi suivant ou sans défi
- [x] OPS : E2E `defis.spec.ts` (mobile 360 px et ordinateur, Chromium) ; budgets vérifiés (JS initial 97,4 Ko / 110 Ko)
- [ ] OPS : E2E sous WebKit (projet Playwright absent du dépôt)
- [ ] OPS : migration appliquée en préproduction (`hute-staging`) **avant** le Worker, `supabase test db` vert en CI
- [ ] FRONT : maquettes 19 et 20 à valider

Note : `CA-NF-01` (CLS de `/composer/morceaux` sur mobile, 0,75) échoue aussi sur le commit du sprint 1 avec le banc local : ce n'est pas lié aux défis. À vérifier en CI.

**Critères d'acceptation**
- Une participation pendant le défi lui est rattachée ; après la clôture, elle est refusée (`challenge_closed`) ; campagne fermée → `closed`.
- Une répétition idempotente renvoie le même code avant et après la clôture.
- Les anciennes set-lists restent consultables (`/t/:code`) et inchangées ; `challenge_id` ne peut pas être modifié.
- Le premier chargement reste sous 500 Ko.

## Sprint 3 : résultats et partage contextualisé

- [x] BACK : migration `20261208000100_challenge_stats.sql` : `challenge_track_stats`, `challenge_stats_snapshot` (RLS admin), `refresh_stats` et `refresh_stats_full` étendus sous le même verrou ; premier instantané des défis déjà publiés
- [x] BACK : `get_challenge_stats` ; `ChallengeSummary.participations` lu dans l'instantané (plus de comptage à la lecture) ; `get_public_playlist` + `challenge`
- [x] BACK : route `GET /api/challenges/:id/stats` (mémoire de 30 s par défi, 200 défis au plus par instance, 404 si null) ; Open Graph de `/t/:code` avec le défi
- [x] BACK : pgTAP `140_resultats_defi.test.sql` (27 assertions) ; tests 010, 040, 080 et 130 mis à jour ; tests Worker
- [x] FRONT : `/defis/:id` (chiffres, top 5, suite du classement, actualisation 60 s, seuil de 10) et `/defis` (en cours, à venir, terminés) ; liens depuis le bloc d'accueil ; chunk à part (2,4 Ko, budget de 15 Ko)
- [x] FRONT : `challengeTitle` sur `ShareCard` et `StoryCard` (carte, story, page publique, confirmation) ; quatre canaux de partage inchangés
- [x] OPS : E2E `defis.spec.ts` étendu (résultats, carte, page publique) ; budgets vérifiés (JS initial 97,8 Ko / 110 Ko)
- [ ] OPS : test de charge k6 sur `/api/challenges` et `/api/challenges/:id/stats` ; durée de `refresh_stats` mesurée en préproduction avec 5 000 participations en attente
- [ ] FRONT : résultats d'un défi dans l'écran admin (`get_challenge_stats`) ; maquettes 22 à 24 à valider

**Critères d'acceptation**
- Les résultats d'un défi égalent un calcul direct sur ses participations valides ; une exclusion les corrige au recalcul.
- `get_stats` donne le même résultat qu'avant les défis sur un même jeu de données.
- Les deux formats d'image (1080 × 1350, 1080 × 1920) portent le titre du défi ; les quatre canaux de partage fonctionnent.

## Sprint 4 : tests, stabilisation et livraison

- [x] FRONT : accessibilité et largeur : axe (aucune violation sérieuse), un seul h1 et aucun débordement à 320 px pour 8 états des défis, mobile et ordinateur (`defis.spec.ts`)
- [x] FRONT : correctif CA-NF-01 : la place des filtres et de « Aller à » est réservée pendant le chargement de l'étape Titres (décalage de 0,75, présent depuis #51)
- [x] FRONT : *Admin › Défis* : lien « Résultats » de chaque défi publié ; cartes sous 1 024 px comme les autres écrans (le tableau débordait sur téléphone)
- [x] BACK : test 090 étendu aux fonctions des défis avec pg-safeupdate (exécuté par la CI, sauté sur le banc local) ; test 080 à jour depuis le sprint 3
- [x] OPS : `npm audit` à 0 vulnérabilité ; fiche [`recette-defis.md`](docs/procedures/recette-defis.md) (14 vérifications, requêtes de contrôle, conditions de mise en production)
- [ ] FRONT : navigateurs intégrés de WhatsApp et d'Instagram (à la main, ligne 12 de la recette)
- [ ] OPS : recette complète en préproduction (`hute-staging`), procédure de déploiement et de rollback rejouée
- [ ] OPS : mise en production **après accord explicite du porteur** et sauvegarde vérifiée

**Critères d'acceptation**
- Les 14 vérifications du §8 du cahier des défis sont cochées en préproduction.
- `npm audit` à 0 vulnérabilité haute ; CI verte.
- Le porteur a donné son accord écrit pour la mise en production.

---

# Tâches : engagement autour des guests

Objectif : rendre l'étape Guests plus vivante sans comptes, sans points ni classement individuel, en présentant toujours les guests comme des souhaits (RG-GST-05). Écritures publiques uniquement par le Worker et des fonctions SQL contrôlées.
Branche du sprint G1 : `feat/guests-engagement` (depuis `feat/defis-quotidiens`, à fusionner après elle).

**Mesurer avant les gros sprints** (préproduction, puis production en lecture seule) :

```sql
-- Part des set-lists avec au moins un guest, et nombre moyen de guests
select round(100.0 * count(*) filter (where cardinality(guest_ids) > 0) / nullif(count(*), 0), 1) as pct_avec_guest,
       round(avg(cardinality(guest_ids)), 2) as guests_moyens
from public.playlists where status = 'valid';
```

Si beaucoup de fans passent l'étape, les sprints G2 et G4 passent avant G5 ; s'ils remplissent déjà leur casting, G3 et G5 rapporteront davantage.

## Sprint G1 : ne rien perdre, voir l'avis des Ultras (points 1 et 4)

- [x] FRONT : « Passer cette étape » seulement sans guest choisi ; il n'efface plus le casting (DEF-6)
- [x] FRONT : carte choisie : « N % des Ultras le veulent aussi », depuis `get_stats` déjà lu par l'étape Titres (DEF-7) ; rien sous le seuil ; réponse mal formée ignorée
- [x] FRONT : la carte s'allonge si son texte passe à la ligne, les cartes d'une rangée restent égales (débordement de 9 px à 320 px corrigé au passage)
- [x] Tests : unitaires `guests-step.test.tsx` (règle de « Passer », pourcentage, seuil, `crowdPercents`) ; E2E CA-07 adapté
- [ ] OPS : vérification en préproduction après fusion des défis

**Critères d'acceptation**
- Un fan qui a choisi des guests ne peut plus les perdre par « Passer ».
- Au-dessus de 10 set-lists, chaque guest choisi affiche sa part ; en dessous, rien.
- Aucun débordement à 320 px, aucune requête de plus que l'étape Titres.

## Sprint G2 : découvrir les guests et un classement plus juste (points 2, 3 et 8)

- [x] FRONT : catégorie sous le nom sur la carte (déjà dans `get_catalog`)
- [x] FRONT : bouton « i » (zone de 44 px, seulement si une description existe) et fiche : catégorie, description, rappel du souhait (RG-GST-05), « Ajouter à mon casting » ou « Retirer » ; casting complet : la limite est expliquée. `Dialog` gagne une variante `sheet` (panneau en bas d'écran sous 1 024 px)
- [x] FRONT : ordre des cartes mélangé une fois par session, stable pendant la composition (DEF-8, en attente de confirmation du porteur ; interrupteur `SHUFFLE_GUESTS`)
- [x] Point 8 : **déjà en place** avant ce sprint : la tribune de l'accueil montre le top 3 des guests et leur part dès le seuil. Rien à ajouter
- [x] Admin : rappel sur l'écran *Guests* ; mention « Sans description » sous chaque guest concerné
- [x] Tests : unitaires `guest-order.test.ts` (graine, mélange, secours sans `sessionStorage`) et `guests-step.test.tsx` (catégorie, fiche, limite, ordre stable) ; E2E `guests.spec.ts` (axe, 320 px, focus rendu, ordre après rechargement)
- [ ] Porteur : confirmer DEF-8 ; remplir catégorie et description des guests réels
- [ ] OPS : vérification en préproduction après fusion

**Critères d'acceptation** : un guest inconnu est identifiable sans quitter l'étape ; deux sessions ne voient pas le même ordre ; budget JS inchangé à 1 Ko près.

## Sprint G3 : des défis sur les guests (point 6)

- [x] BACK : migration `20261209000100_guests_in_challenges.sql` : `challenges.focus` (`tracks` ou `guests`), `admin_save_challenge` à six arguments (`p_focus` facultatif, figé une fois le défi ouvert), `guests` dans les résultats d'un défi (seuil de 10), instantanés recalculés
- [x] BACK : guests comptés directement sur les set-lists comptées du défi : pas de table de compteurs, `refresh_stats` et `refresh_stats_full` inchangés
- [x] BACK : pgTAP `150_defis_guests` (24 vérifications : égalité avec le calcul direct, tri, seuil, exclusion, lecture publique, admin, droits)
- [x] BACK : contrats `ChallengeFocus`, `ChallengeSummary.focus`, `ChallengeStats.guests`, `AdminChallenge.focus` ; `contrats-defis.md` et `procedures/defis.md` (déploiement, retour arrière)
- [x] FRONT : admin : choix « Le défi porte sur » (titres ou guests), mention « Sur les guests » dans la liste
- [x] FRONT : `/defis/:id` : bloc « Les guests du défi », en premier pour un défi sur les guests (dans l'ordre du DOM, pas seulement à l'écran)
- [x] FRONT : « RELEVER LE DÉFI » ouvre l'étape Guests pour un défi sur les guests ; le bandeau de l'étape Titres renvoie vers elle
- [x] Contenu : trois défis types dans `procedures/defis.md`
- [x] Tests : unitaires (`challenge-guests`, `challenge-results`, `admin-challenges`), E2E `guests.spec.ts` (parcours, axe, 320 px)
- [ ] OPS : migration en préproduction d'abord (DEF-5), puis recette

**Critères d'acceptation** : résultats guests d'un défi égaux au calcul direct ; rien sous 10 set-lists ; un client à cinq arguments crée toujours un défi.

## Sprint G4 : la story « Mon casting » (point 7)

- [x] FRONT : `CastingStoryCard` 1 080 × 1 920 : campagne, titre du défi s'il y en a un, « Le casting de {pseudo} », 5 guests au plus en monogrammes (le premier en rouge), rappel « Des souhaits de fans, pas une annonce de programmation. », lien, mention d'indépendance. Texte utile hors des 285 px du haut et du bas (en-tête et barre de réponse des stories)
- [x] Juridique : **monogrammes seulement, aucun portrait** (DEF-9) : l'image circule sans contrôle, et rien ne sort sans autorisation (UC-14) ; pas d'image d'un autre domaine à charger au moment de l'export
- [x] FRONT : bouton « Story de mon casting » (nom accessible « Télécharger la story de mon casting », qui contient le libellé visible) sous la barre de partage, à la confirmation et sur `/t/:code` pour l'auteur, seulement si la set-list a au moins un guest ; comptée « download » (canaux de `share_counters` inchangés)
- [x] Tests : unitaires `share.test.tsx` (contenu, 5 au plus, aucune image) et `confirmation.test.tsx` (bouton, nom du fichier, absent sans guest) ; E2E `share.spec.ts` (PNG réel de 1 080 × 1 920)
- [ ] Porteur : valider le rendu (capture dans le compte rendu du sprint)
- [ ] OPS : vérification en préproduction, dont le navigateur intégré de WhatsApp

**Critères d'acceptation** : image lisible en vignette WhatsApp ; aucune image d'artiste non autorisée.

## Liste des guests du 06/12/2026

- [x] DATA : fiche `docs/procedures/guests-liste.md` : 57 artistes, zone en catégorie, ordre de la liste ; les autres guests sont désactivés, jamais supprimés (RG-CAT-04) ; une seule instruction, rejouable sans effet
- [x] Tests : pgTAP 160 (vérifier sans écrire, liste exacte, set-list intacte, nom reconnu malgré casse et espaces, guest remis, journal, deuxième passage sans effet)
- [ ] OPS : jouer « Vérifier » sur `hute-staging`, traiter les doublons d'orthographe, puis « Agir » et « Contrôler »
- [ ] Porteur : descriptions des nouveaux guests dans *Admin › Guests* (« Sans description ») ; images seulement si autorisées (UC-14)
- [ ] OPS : `hute-prod` après sauvegarde vérifiée et accord écrit du porteur

## Sprint G5 : le duo rêvé (point 5)

- [x] Maquettes : remplacées par les captures du compte rendu (récapitulatif, carte 10 et 20 titres, story) ; ADR-012 validé par le porteur le 06/12/2026
- [x] BACK : ADR-012 (proposé) : `playlists.duo_track_ids`, aligné sur `guest_ids`, un titre par guest au plus, pris dans la set-list ; immuable (RG-VAL-06)
- [x] BACK : `submit_playlist_v3` (Turnstile, débit, idempotence inchangés) ; v2 et v1 deviennent des enveloppes ; Worker branché sur la v3, `duos` facultatif dans `POST /api/submit`
- [x] BACK : `duo_stats` tenue par les passages incrémental et complet (verrou 42) ; `get_stats.duos` (10 au plus, null sous 10 participations) ; `duoTrackTitle` dans `get_public_playlist`, seulement quand il y a un duo
- [x] FRONT : « Tes duos rêvés » au récapitulatif (une liste native par guest, facultative) ; brouillon `duos` compatible avec les anciens ; feuille, carte (un guest par ligne quand il y a un duo), story « Mon casting » (titre sous le nom), page publique, « Les duos les plus demandés » sous l'onglet Guests de `/resultats`
- [x] Modération : les duos d'une set-list exclue sortent au recalcul complet (pgTAP 170)
- [x] Tests : pgTAP 170 (23) et 080 mis à jour ; Worker (v3, alignement, duos incohérents) ; unitaires (règles, brouillon, requête, récapitulatif, confirmation, carte, story, résultats, page publique) ; E2E `duos.spec.ts` (axe, 320 px, PNG)
- [ ] OPS : préproduction (migration `20261210000100`, `supabase test db`, puis Worker et SPA ensemble), k6, puis production avec accord écrit

**Critères d'acceptation** : un ancien client (v2) dépose toujours ; résultats des duos égaux au calcul direct ; budget de 500 Ko respecté.

## Plus tard : « Propose un guest »

- [ ] À cadrer : formulaire modéré (Worker, Turnstile, limite de débit), file dans l'admin, vérification par le porteur avant tout ajout (RG-GST-04). Charge de modération à estimer avant de lancer.
