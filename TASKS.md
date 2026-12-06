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
