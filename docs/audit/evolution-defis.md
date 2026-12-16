# Audit avant évolution des défis (duel de guests, chanson d'entrée)

| | |
|---|---|
| Date | 07/12/2026 |
| Sprint | 0 (audit et cadrage), aucune fonctionnalité développée |
| Branche auditée | `feat/guests-engagement` (HEAD `e5b7d93`, local) |
| Statut | **Validé par le porteur le 07/12/2026** : duo rêvé retiré (DEF-10), recommandations D2 à D8 acceptées (DEF-11 à DEF-16, ADR-013 à 016) |

## 1. État des branches (vérifié le 07/12/2026 après `git fetch`)

| Branche | Commit | Contenu |
|---|---|---|
| `origin/main` = `main` local | `b32c264` | Socle v1 : compositeur, guests, résultats, partage, admin. **Ni défis ni sprints guests** |
| `origin/develop` | `1c5a1d5` | `main` + PR #56 (`feat/defis-quotidiens`, sprints 0 à 4) + PR #57 (`feat/guests-engagement`, sprints G1 à G5 avec le duo rêvé) |
| `develop` local | `181005b` | **En retard de 18 commits** sur `origin/develop` |
| `origin/feat/guests-engagement` | `e73d066` | Fusionnée dans `origin/develop` par la PR #57 |
| `feat/guests-engagement` local | `e5b7d93` | `origin/...` + 2 commits **non poussés** : `4219bc0` (retrait du sélecteur « Aller à ») et `e5b7d93` (retrait du duo rêvé côté client) |

**Le constat du rapport du 07/12 a changé** : les défis quotidiens et les évolutions guests **sont intégrés dans `develop`** (PR #56 et #57), mais **pas dans `main`**. Rien n'indique dans le dépôt qu'ils soient déployés en production ; TASKS.md laisse ouvertes l'application des migrations en préproduction et la mise en production. L'état réel des bases de préproduction et de production n'a pas été vérifié : CLAUDE.md interdit à un outil d'accéder aux données Supabase.

Aucune fusion, aucun rebase, aucun push n'a été fait.

## 2. Contrôles exécutés sur `e5b7d93`

| Contrôle | Résultat |
|---|---|
| `npm run ci` (lint, format, types, unitaires, build, budgets, secrets) | Vert. 44 fichiers, 534 tests ; JS initial 98,2 Ko / 110 Ko |
| `hute-db-test` (pgTAP, sans Docker) | Vert. 18 fichiers (000 à 170), dont 120 défis (41), 130 soumission (24), 140 résultats (27), 150 défis guests (24), 170 duos (23) |
| `hute-e2e` (Playwright, 204 tests) | 184 passés, 19 sautés, **1 échec intermittent** : `recette.spec.ts` CA-05. Une série de 3 répétitions sur la branche : 2 échecs sur 36 (CA-05, CA-NF-10). Avant les 2 commits locaux : 36 sur 36. Les deux tests dépendent du temps (CA-NF-10 attend 100 ms) ; la cause n'est pas établie |
| Test 090 (pg-safeupdate) | Sauté sur le banc local, exécuté par la CI seulement |

## 3. Inventaire des fonctionnalités existantes

| Fonctionnalité | Code | Tests | Dans `develop` | Dans `main` |
|---|---|---|---|---|
| Compositeur (1 à 20 titres, 0 à 5 guests, ordre) | `src/pages/compose/`, `src/features/draft/` | unitaires, E2E, pgTAP 030 | oui | oui |
| Défis quotidiens « set-list » (un actif à la fois, états calculés) | migrations `20261206*` à `20261208*`, `src/features/challenges/`, `src/pages/challenges/`, `src/pages/admin/ChallengesPage.tsx` | pgTAP 120, 130, 140 ; `defis.spec.ts` ; `admin-challenges.test.ts` | oui | non |
| Défis sur les guests (`focus = 'guests'`) | migration `20261209000100` | pgTAP 150 | oui | non |
| Duo rêvé (ADR-012) | migration `20261210000100`, Worker `submit_playlist_v3` | pgTAP 170 ; unitaires et E2E **retirés localement** par `e5b7d93` | oui (complet) | non |
| Résultats par défi (instantané, seuil 10) | `challenge_track_stats`, `challenge_stats_snapshot`, `/api/challenges/:id/stats` | pgTAP 140 | oui | non |
| Partage PNG (carte 1080 × 1350, story 1080 × 1920, « Mon casting ») | `src/features/share/` | `share.test.tsx`, E2E | oui | carte et story seulement |
| Admin (catalogue, guests, modération, exclusion, journal, export) | `src/pages/admin/`, `src/features/admin/` | unitaires, pgTAP 050 à 070 | oui | oui |

## 4. Composants réutilisables

**Base**
- `challenges` : titre, consigne, dates, état stocké et calculé (`private.challenge_status`), journal par `audit_row`, RLS admin. À étendre plutôt qu'à dupliquer.
- `challenge_stats_snapshot (challenge_id, payload jsonb, computed_at)` : la charge utile est libre, elle peut porter la répartition d'un vote.
- `private.refresh_stats` / `refresh_stats_full` : passage chaque minute (`pg_cron`) sous le verrou 42, avec un drapeau « compté ». C'est là que les compteurs de votes doivent être tenus.
- `private.require_admin()`, `public.is_admin()`, `audit_row`, `admin_actions`, codes `HUTE_*` traduits par le Worker (ADR-008).
- `tracks` et `guests` : catalogue unique, référencé par clé étrangère. Aucun second catalogue n'est nécessaire.

**Worker**
- `worker/routes/public-read.ts` : cache mémoire (30 s, copie périmée servie jusqu'à 15 min, 200 entrées au plus par défi). À réutiliser pour les options et les résultats.
- `worker/routes/submit.ts` : enchaînement type → origine → débit → corps → champ piège → Turnstile → Zod → RPC. Modèle direct de `POST /api/challenges/:id/responses`.
- `worker/rate-limit.ts`, `worker/turnstile.ts`, `worker/guards.ts`, `worker/errors.ts`.

**Client**
- `useChallenges`, `challengeStatusAt` (bascule à l'heure sans relecture), `usePolling` (pause si l'onglet est masqué).
- `ShareCard`, `StoryCard`, `renderPng`, `useShare` (partage natif, téléchargement en secours), `guestMonogram` (monogrammes, DEF-9).
- `ChallengesPage` admin (saisie en heure d'Abidjan, publier, clôturer, annuler), `Chip`, `Tab`, `Dialog`, `BottomSheet`, `StatTile`.

## 5. Ce qui empêche aujourd'hui plusieurs défis actifs

Ces points ne sont pas des défauts : ils découlent de la règle « un seul défi actif » (ADR-010). Ils doivent évoluer ensemble.

1. **`challenges_no_overlap`** interdit tout chevauchement entre défis publiés, quel que soit leur type.
2. **`get_challenges().current`** est une sous-requête scalaire : avec deux défis actifs, PostgreSQL lève « more than one row returned by a subquery ». `/api/challenges` tomberait en erreur.
3. **Rattachement implicite** dans `submit_playlist_v3` (`challengeId` absent) : avec deux défis actifs, `select … into` prend une ligne au hasard.
4. **Contrat `Challenges`** (`current`, `next`, `history`) : l'accueil, le bandeau du compositeur et le récapitulatif lisent `current`.
5. **`playlists.idempotency_key` est unique sur toute la table** : sans conséquence pour les votes s'ils ont leur propre table.

## 6. Migrations et contrats à faire évoluer

Toutes les évolutions sont **additives** : aucune migration appliquée n'est modifiée (« étendre puis contracter »).

| Objet | Évolution proposée | Compatibilité |
|---|---|---|
| `challenges` | `kind text not null default 'setlist'` (`setlist`, `guest_duel`, `entrance_song`) ; `series_key text` | Les lignes existantes deviennent `setlist`. `focus` reste, réservé à `setlist` |
| `challenges_no_overlap` | Remplacée (nouvelle migration) par une exclusion sur `(series_key with =, tstzrange with &&)`, la série des set-lists gardant un seul actif | Exige l'extension `btree_gist` (contrairement à ADR-010 §Conséquences) |
| `challenge_options` (nouvelle) | `challenge_id`, `guest_id` ou `track_id` (exactement un), `position` ; type et cible vérifiés par déclencheur ; verrouillée après publication | Nouvelle table |
| `challenge_responses` (nouvelle) | `challenge_id`, `option_id`, `status`, `idempotency_key`, `counted`, `created_at` ; `unique (challenge_id, idempotency_key)` | Nouvelle table, jamais de ligne dans `playlists` |
| `challenge_option_stats` (nouvelle) | Compteurs tenus par `refresh_stats` sous le verrou 42 | Comme `challenge_track_stats` |
| `submit_challenge_response(...)` (nouvelle) | `service_role` seulement ; idempotence d'abord, puis défi actif, puis option du défi | Nouvelle fonction |
| `get_challenges()` | Ajouter `active: ChallengeSummary[]` et `kind` ; `current` ne renvoie plus que le défi `setlist` actif | Anciens clients inchangés |
| `get_challenge_options(id)`, `get_challenge_stats(id)` | Options publiques ; résultats d'un vote dans le même instantané | `ChallengeStats` gagne des champs facultatifs |
| Rattachement implicite (`submit_playlist_v3`) | Limité aux défis `kind = 'setlist'` | Même contrat |
| `shared/api-types.ts`, `admin-contracts.ts`, `challenges.ts`, `schemas.ts` | `ChallengeKind`, `ChallengeOption`, `VoteRequest`, `VoteResponse`, résultats de vote ; règles de publication | Champs facultatifs côté lecture |
| Admin | `admin_save_challenge` + `p_kind`, `p_series_key` ; `admin_set_challenge_options` ; `admin_exclude_response` ; export | Nouvelle signature, l'ancienne reste un temps |

## 7. Risques de régression

| Risque | Gravité | Parade |
|---|---|---|
| Deux défis actifs cassent `get_challenges` (§5.2) avant la mise à jour de la fonction | Haute | Même migration : nouvelle exclusion et nouveau `get_challenges`. pgTAP « deux défis actifs de séries différentes » |
| Compositeur rattaché à un défi de vote | Haute | Rattachement filtré sur `kind = 'setlist'` ; pgTAP dédié ; E2E 10 (compositeur inchangé) |
| Votes répétés sans plafond par personne : un script peut gonfler un résultat | Moyenne | Turnstile à chaque vote, limiteur dédié par IP, exclusion admin, mention « participations, pas personnes ». Le risque reste accepté par la règle 5.2 |
| `refresh_stats` plus long (un passage par minute) | Moyenne | Compteurs incrémentaux, mesure en préproduction (5 000 votes en attente) |
| Budget du premier chargement (98,2 Ko / 110 Ko JS) | Moyenne | Pages de vote et cartes dans des chunks à part, comme `/defis` |
| Portraits d'artistes sur les cartes de duel (UC-14) | Moyenne | Monogrammes seulement (DEF-9), formulation de souhait (RG-GST-05) |
| Branche de travail déjà fusionnée (#57) et `develop` local en retard | Faible | Nouvelle branche depuis `origin/develop` (décision D2) |
| E2E CA-05 et CA-NF-10 intermittents | Faible | Les stabiliser avant le sprint 1, pour ne pas masquer une vraie régression |

## 8. Décisions du porteur (validées le 07/12/2026)

| Réf. | Question | Recommandation |
|---|---|---|
| D1 | **Duo rêvé** : le cahier des charges le garde dans le type A, mais le commit local `e5b7d93` le retire de l'interface (à votre demande). Garder ce retrait ou l'abandonner ? | À trancher avant tout le reste : cela change le périmètre du type A |
| D2 | Branche de travail | Créer `feat/defis-votes` depuis `origin/develop` ; avancer `develop` local par fast-forward |
| D3 | Les 2 commits locaux (`4219bc0`, `e5b7d93`) | Les porter sur une branche dédiée et une PR vers `develop`, séparée des votes |
| D4 | Série et chevauchement : `series_key` avec `btree_gist` | Accepter ; une série par type par défaut (`setlist`, `guest_duel`, `entrance_song`), modifiable par l'admin |
| D5 | Anti-abus des votes répétés : Turnstile à chaque vote et limiteur `VOTE_LIMITER` | 30 votes par minute et par IP (CGNAT des opérateurs mobiles) |
| D6 | Format carré 1080 × 1080 : nouveau, absent des formats actuels | Le livrer seulement s'il est demandé ; sinon carte 1350 et story 1920 |
| D7 | Fraîcheur des résultats : calcul chaque minute, cache de 30 s, relecture client 15 à 30 s | Accepter jusqu'à 90 s de retard affiché, avec `computedAt` |
| D8 | Maquettes des écrans de vote et du constructeur admin avant le sprint 2 (comme DEF-4) | Oui, basse fidélité |

## 9. Plan de développement ajusté

Sprint 0 : ce document et les ADR-013 à 016.

### Sprint 1 : base de données et API de participation
- **Objectif** : voter par SQL et par `POST /api/challenges/:id/responses`, sans interface.
- **BACK** : migration `kind`, `series_key`, `btree_gist`, nouvelle exclusion ; `challenge_options` et son déclencheur de verrouillage ; `challenge_responses` ; `submit_challenge_response` ; compteurs dans `refresh_stats` ; `get_challenges` (`active`) ; `get_challenge_options` ; rattachement limité à `setlist`.
- **Worker** : route de vote (gardes, Turnstile, `VOTE_LIMITER`, Zod), lecture des options en cache.
- **Tests** : pgTAP 180 (types, publication valide et invalide, séries, chevauchements, options verrouillées, option d'un autre défi, vote après clôture, clés différentes et identiques, exclusion, seuil 9 et 10, isolation de `playlists` et de `get_stats`, droits `anon`, `authenticated`, `service_role`) ; tests 010, 080, 090 ; tests Worker ; `sql-contracts.test.ts`.
- **Dépendances** : D1 à D5.
- **Fini quand** : pgTAP, CI et tests Worker verts ; `get_stats` identique avant et après sur le même jeu de données.

### Sprint 2 : interface publique et parcours de vote
- **Objectif** : un fan vote en deux gestes.
- **FRONT** : accueil à plusieurs défis actifs (`active`), pages `/defis/:id/voter`, confirmation avec « tu peux revoter », mention « participations ».
- **Tests** : unitaires des composants de vote et des états ; E2E 1, 2, 3, 8, 9, 10 (axe, 320 px).
- **Dépendances** : sprint 1, D8.

### Sprint 3 : administration multi-types
- **Objectif** : créer, publier et clôturer un duel ou une chanson d'entrée.
- **BACK** : `admin_save_challenge` (type, série), `admin_set_challenge_options`, `admin_exclude_response`, export.
- **FRONT** : choix du type, sélection de 2 guests ou de plusieurs titres dans le catalogue, options verrouillées affichées, erreurs claires.
- **Tests** : pgTAP admin ; `admin-challenges.test.ts` ; E2E 6, 7.

### Sprint 4 : statistiques, cartes PNG et partage
- **Objectif** : résultats publics au seuil et cartes personnelles et collectives.
- **FRONT** : quatre modèles de carte (1350 et 1920, plus 1080 selon D6), résultats masqués sous le seuil, actualisation avec pause quand l'onglet est masqué.
- **Tests** : rendu des cartes, calcul des pourcentages, règles de visibilité ; E2E 4, 5.

### Sprint 5 : intégration, performance et préproduction
- **OPS** : migrations sur `hute-staging` avant le Worker ; recette ; test de charge k6 (lecture p95 < 500 ms, vote p95 < 1 s) ; durée de `refresh_stats` ; procédure de rollback (Worker précédent, tables conservées).
- **Production** : uniquement après revue, sauvegarde vérifiée et accord écrit du porteur.

## 10. Documents à créer après validation

`docs/adr/013` à `016`, `docs/api/defis-votes.md`, mise à jour de `docs/architecture/contrats-defis.md`, `TASKS.md`, `DECISIONS.md`, `CHANGELOG.md`, `docs/procedures/defis.md` et une fiche de recette dans `docs/recette/`.
