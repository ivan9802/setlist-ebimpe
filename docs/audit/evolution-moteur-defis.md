# Audit avant évolution : moteur de défis configurables

| | |
|---|---|
| Date | 10/12/2026 |
| Sprint | 0 (audit et architecture). Aucune fonctionnalité développée, aucune donnée distante modifiée |
| Branche auditée | `feat/defis-votes` (HEAD `e553745`, identique à `origin/feat/defis-votes`) |
| Statut | **Validé par le porteur le 10/12/2026** : D1 à D10 acceptées (DEF-17 à DEF-25, ADR-017 à 020) |
| Précédent | [`evolution-defis.md`](evolution-defis.md) (07/12/2026) et ADR-013 à 016 |

## 1. Constat principal

La demande du 10/12 décrit un moteur de questions configurable. **Une grande partie existe déjà** : les sprints 0 à 5 des votes (ADR-013 à 016) ont livré deux types de vote figés, `guest_duel` (2 guests) et `entrance_song` (2 à 20 titres), avec un choix unique par participation, des tables d'options et de participations, l'idempotence par défi, les votes répétés, l'exclusion, l'export, les résultats au seuil de 10 et quatre cartes PNG.

L'évolution ne reconstruit donc rien. Elle **généralise** ce qui existe sur quatre axes :

1. le type figé devient une configuration (source, minimum, maximum) ;
2. une participation peut porter **plusieurs** options ;
3. les résultats passent d'un retard de 90 s au plus (DEF-14) à **15 s au plus** ;
4. les cartes deviennent génériques (plusieurs choix, format carré).

Plusieurs points de la demande **contredisent des décisions déjà validées**. Ils sont listés au §10 et doivent être tranchés avant le sprint 1.

## 2. État des branches et des environnements

| Élément | État vérifié le 10/12/2026 |
|---|---|
| `feat/defis-votes` | À jour avec `origin`. **Déjà fusionnée dans `origin/develop`** par la PR #59 (`6f5313b`) |
| `develop` local | En retard sur `origin/develop` (PR #56, #57, #59) |
| `main` | `b32c264` : ni défis ni votes. **La production n'a aucun des objets décrits ici**, sauf déploiement hors dépôt |
| Préproduction | La fusion dans `develop` déclenche le workflow *Deploy* (migrations puis Worker `hute-staging`). **Non vérifié** : `gh` n'est pas installé, l'URL de préproduction n'est pas dans le dépôt (variable GitHub `STAGING_URL`), et CLAUDE.md interdit tout accès d'un outil à Supabase. À confirmer par le porteur : succès du job *staging* pour `6f5313b`, `supabase migration list` sur `hute-staging` |
| Copie de travail | `package.json` modifié hors de cette tâche (`allowScripts` pour esbuild et workerd), non commité. Laissé tel quel |

Conséquence : les migrations `20261211000100_votes.sql` et `20261212000100_votes_admin.sql` sont **probablement appliquées en préproduction**. Elles ne se modifient plus ; tout passe par de nouvelles migrations.

## 3. Ce qui existe et se réutilise

| Besoin de la demande | Existant | Écart |
|---|---|---|
| Défis datés, états, fuseau Abidjan | `challenges`, `challenge_status`, `challengeStatusAt`, saisie admin en heure d'Abidjan | Aucun |
| Plusieurs défis actifs | ADR-013 : exclusion **par série** (`btree_gist`), `get_challenges().active` | La demande croit le chevauchement interdit : c'est déjà réglé. Pas d'ADR-017 nécessaire |
| Options issues du catalogue | `challenge_options` (référence `guest_id` ou `track_id`, pas de copie), verrouillage par déclencheur, publication contrôlée en SQL | Cible fixée par `kind` ; **20 options au plus**, alors que le catalogue compte 57 guests |
| Participation via le Worker | `POST /api/challenges/:id/responses` : gardes, `VOTE_LIMITER` (30/min/IP), Turnstile (action `vote`), Zod, `submit_challenge_response` (`service_role`) | **Un seul** `optionId` |
| Idempotence et votes répétés | `unique (challenge_id, idempotency_key)`, 201 ou 200, nouvelle clé par vote (ADR-016) | Aucun |
| Isolation des set-lists | Aucune écriture dans `playlists` ; test pgTAP | Aucun |
| Statistiques | `challenge_option_stats` tenue par `refresh_stats` (pg_cron chaque minute), instantané `challenge_stats_snapshot`, seuil 10 | Retard jusqu'à 90 s ; total calculé comme **somme des options**, faux dès qu'une participation porte plusieurs choix |
| Exclusion, journal, export | `admin_exclude_response`, `admin_list_responses`, `admin_actions`, export CSV admin | Export d'une seule option par ligne |
| Parcours fan | `/defis`, `/defis/:id/voter` (`VotePage`), confirmation, revote, résultats relus toutes les 30 s, pause onglet masqué (`usePolling`) | Choix unique seulement ; pas de compteur |
| Cartes | `VoteCard` (4 modèles, 1 080 × 1 350 et 1 080 × 1 920), `renderPng`, `useImageShare` (partage natif, téléchargement en secours), monogrammes | Une seule sélection affichée ; pas de carré (DEF-13) |
| Admin | `ChallengesPage` (992 lignes) : type, série, options, publier, clôturer, annuler, participations, exclusion | Pas de min/max, pas de réordonnancement, pas de prévisualisation, pas de vue résultats/évolution |
| Tests | pgTAP 120 à 200 (dont 180 votes, 72 assertions), `vote.test.ts`, `votes.spec.ts`, `admin.spec.ts`, k6 | À étendre, pas à réécrire |

## 4. Fonctionnalités manquantes

1. Configuration **source** (`tracks`, `guests`) et **bornes** (`min_selections`, `max_selections`) d'un défi.
2. Participation à **plusieurs options** (choix multiple fixe ou borné), refus des doublons.
3. Compteurs **mis à jour dans la transaction du vote** et total de participations distinct du total de sélections.
4. Constructeur admin en étapes : bornes, réordonnancement, prévisualisation mobile, vue résultats (exclues, évolution), export des résultats.
5. Parcours fan à cases à cocher : compteur « encore N choix », bouton désactivé hors bornes.
6. Cartes génériques `challenge-response-personal` et `challenge-results-collective`, format carré.

## 5. Modèle de données cible (additif)

Une seule migration principale, `20261213000100_defis_configurables.sql`, plus une migration admin si besoin. Aucune migration existante n'est modifiée.

### 5.1 `challenges`

| Colonne | Définition | Reprise des lignes existantes |
|---|---|---|
| `kind` | Contrainte élargie à `poll` (nouvelle contrainte créée, ancienne supprimée dans la même migration) | Inchangé |
| `answer_source` | `text`, `tracks` ou `guests`, null pour `setlist` | `guest_duel` → `guests`, `entrance_song` → `tracks` |
| `min_selections`, `max_selections` | `smallint`, `1 ≤ min ≤ max ≤ 60`, null pour `setlist` | 1 et 1 |

- **Pas de colonne `selection_mode`** : elle se déduit (`single` si `max_selections = 1`). Le contrat public expose `selectionMode` calculé. Une colonne de plus pourrait contredire les bornes.
- Contrainte : `(kind = 'setlist') = (answer_source is null)` ; un choix unique impose `min = max = 1` par construction.
- Publication (`admin_publish_challenge`) : options toutes actives, de la bonne source, au moins 2, et **`max_selections` ≤ nombre d'options** (`HUTE_CHALLENGE_OPTIONS_INVALID`).
- `focus` reste (défis `setlist`). `guest_duel` et `entrance_song` restent lisibles ; l'admin ne crée plus que des `poll` (décision D3). Leur suppression attendra une migration de contraction.
- Série : inchangée (ADR-013). Par défaut, la série vaut le type (`poll`) ; l'admin choisit une autre série pour faire tourner deux questions en même temps.

### 5.2 `challenge_options`

- Le déclencheur de garde vérifie la cible d'après `answer_source` au lieu de `kind`.
- Limite de `position` portée de 20 à **60** (nouvelle contrainte), pour proposer toute la liste des guests (décision D5).
- Ordre = `position`, déjà stocké ; le réordonnancement ne demande que l'interface.

### 5.3 `challenge_responses`

- `option_id` devient **nullable** (étendre) : les anciennes lignes la gardent, les nouvelles ne la remplissent plus. Suppression lors d'une contraction ultérieure.
- Ajout de `unique (id, challenge_id)`, cible des clés étrangères des sélections.
- Le déclencheur d'immuabilité et l'idempotence ne changent pas.

### 5.4 `challenge_response_items` (nouvelle)

```sql
create table public.challenge_response_items (
  response_id  bigint   not null,
  challenge_id smallint not null,
  option_id    integer  not null,
  primary key (response_id, option_id),              -- pas deux fois la même option
  foreign key (response_id, challenge_id) references public.challenge_responses (id, challenge_id),
  foreign key (option_id, challenge_id)   references public.challenge_options (id, challenge_id)
);
```

Les deux clés composites garantissent en base qu'une option n'est jamais rattachée à une participation d'un autre défi. Reprise : une ligne par participation existante (`option_id` actuel). Lignes immuables (aucune mise à jour ni suppression, déclencheur et droits). RLS : lecture admin seulement.

### 5.5 Compteurs

| Table | Rôle | Tenue |
|---|---|---|
| `challenge_option_stats` (existante) | Sélections valides par option | **Incrément dans la transaction du vote** ; décrément à l'exclusion |
| `challenge_vote_totals` (nouvelle) | `challenge_id`, `participations`, `excluded`, `selections`, `updated_at` | Même transaction |

`refresh_stats_full` reconstruit les deux tables depuis `challenge_response_items` (source de vérité, bouton « Recalculer » existant). Le passage incrémental de `refresh_stats` ignore les nouvelles lignes, déjà comptées (`counted = true` à l'insertion).

## 6. Contrats API proposés

Tous rétrocompatibles : champs ajoutés facultatifs à la lecture, ancien corps accepté à l'écriture.

### 6.1 Lecture

| Route | Évolution |
|---|---|
| `GET /api/challenges` | `ChallengeSummary` gagne `answerSource`, `minSelections`, `maxSelections`, `selectionMode` |
| `GET /api/challenges/:id/options` | Gagne `title`, `description` (consigne), `answerSource`, `minSelections`, `maxSelections`, `selectionMode`. **Tient lieu de `GET /api/challenges/:id`** : la page de participation a tout en un appel. Pas de nouvelle route |
| `GET /api/challenges/:id/stats` | Pour un vote : `totals.participations` (participations valides), `totals.selections`, `options[].selections`, `options[].percent`, `computedAt` = dernière mise à jour des compteurs. Sous le seuil : `options = null`, total seul |

### 6.2 Participation : `POST /api/challenges/:id/responses`

```json
{ "optionIds": [12, 15, 18], "idempotencyKey": "uuid", "turnstileToken": "…", "website": "" }
```

- L'ancien corps `{ "optionId": 12, … }` reste accepté (copie de la SPA en cache du service worker) et vaut `optionIds: [12]`.
- Réponse : `201` créée, `200` répétition ; `{ "optionIds": [12, 15, 18], "optionId": 12 }` (`optionId` conservé pour les anciens clients).
- **Répartition des contrôles.** Worker : gardes, `VOTE_LIMITER`, Turnstile, Zod (1 à 60 entiers, **sans doublon**). Base, dans une seule transaction, `submit_challenge_response_v2(p_challenge_id, p_option_ids integer[], p_idempotency_key)` : idempotence, défi `for share` actif et de type vote, options du défi, bornes `min`/`max`, insertion de la participation et des sélections, incrément des compteurs.
- Écart assumé avec la demande (§8, points 3 à 8) : le Worker ne relit pas la configuration du défi pour vérifier les bornes. Sa copie en cache pourrait être périmée, et la base refait le contrôle de toute façon. Un double contrôle n'apporte ici aucune sécurité.
- Nouveau code `HUTE_SELECTION_COUNT` → `validation`, `fields.optionIds = 'count'`. `HUTE_OPTION_INVALID` couvre l'option inconnue ou d'un autre défi.
- `submit_challenge_response(integer, integer, uuid)` reste et appelle la v2 avec un tableau d'un élément.

### 6.3 Administration (RPC, `require_admin()`, journal `admin_actions`)

| Fonction | Évolution |
|---|---|
| `admin_save_challenge` | Nouvelle signature : `p_answer_source`, `p_min_selections`, `p_max_selections`. L'ancienne reste le temps de la transition |
| `admin_set_challenge_options` | Inchangée ; l'ordre du tableau donne `position` |
| `admin_challenge_results(p_id)` (nouvelle) | Participations valides et exclues, sélections et pourcentages par option, `updated_at` |
| `admin_challenge_timeline(p_id)` (nouvelle) | Participations valides par heure, comptées directement (admin seulement, volume faible) |
| `admin_list_responses` | Gagne `optionIds` par participation ; l'export CSV liste les choix séparés par « | » |
| `admin_exclude_response` | Décrémente les compteurs dans sa transaction ; journal inchangé |

Les clés d'idempotence et les dates de comptage ne sortent jamais des fonctions publiques.

## 7. Constructeur de défis (admin)

`ChallengesPage.tsx` dépasse déjà 990 lignes : le constructeur est découpé en composants sous `src/pages/admin/challenge-builder/`, la page garde la liste et les actions.

| Étape | Contenu | Réutilisé |
|---|---|---|
| 1. Informations | Titre, question, description, début et fin (Abidjan), brouillon ou programmé | Champs et validation actuels (`challenge_check_input`) |
| 2. Catalogue | Source morceaux ou guests ; recherche, filtre par projet ou catégorie, actifs seulement ; sélection, retrait ; **monter et descendre** (boutons accessibles au clavier) | `SearchField`, `Chip`, `ProjectFilter`, `activeIdsOf` |
| 3. Règle | Choix unique ou multiple ; min et max avec validation immédiate (`shared/challenges.ts`, mêmes règles qu'en SQL) | `optionsIssue` étendu |
| 4. Prévisualisation | Le formulaire de vote du fan rendu dans un cadre de 360 px, sans envoi | Composant de formulaire extrait de `VotePage` |
| 5. Publication | Enregistrer, programmer, publier maintenant (début = maintenant), clôturer, résultats, évolution, export | `admin_publish_challenge`, `admin_close_challenge` |

Après publication, les options, la source et les bornes sont verrouillées en SQL (déclencheur et `challenges_guard_kind` étendu). Un défi n'est jamais supprimé ; l'annulation reste refusée s'il a des participations.

**Visuel facultatif** : non retenu en V1 (décision D7). Le Storage existe, mais un visuel libre ouvre la porte aux portraits non autorisés (UC-14).

## 8. Résultats actualisés rapidement

### 8.1 Solution retenue pour la V1

1. **Compteurs transactionnels** : `submit_challenge_response_v2` incrémente `challenge_option_stats` et `challenge_vote_totals` avant de rendre la main (`insert … on conflict do update set n = n + 1`).
2. **Lecture directe des compteurs** : pour un vote, `get_challenge_stats` assemble la réponse depuis ces deux tables (20 lignes au plus par défi), au lieu de l'instantané reconstruit chaque minute. Aucune lecture publique ne compte `challenge_responses`. `computedAt` = `challenge_vote_totals.updated_at`.
3. **Cache Worker de 5 s** pour les résultats et les options des votes (30 s aujourd'hui). Une copie périmée reste servie si la base ne répond pas.
4. **Relecture navigateur toutes les 10 s**, en pause onglet masqué (`usePolling`). En cas d'erreur réseau, les derniers résultats restent affichés avec leur `computedAt`.

Retard maximal affiché : 5 s (cache) + 10 s (relecture) = **15 s**, environ 7 s en moyenne. L'interface dit « mis à jour il y a N s », jamais « en direct ».

### 8.2 Coût et risque

- Charge base en lecture : au plus une requête par défi toutes les 5 s **par isolat** du Worker. Négligeable.
- **Contention** : la ligne `challenge_vote_totals` d'un défi est verrouillée le temps de chaque transaction de vote (quelques millisecondes). Plusieurs centaines de votes par seconde restent possibles sur un même défi. À mesurer avec k6 en préproduction (objectif : vote p95 < 1 s à 50 votes/s). Si la contention apparaît, on revient au comptage par lot avec une tâche `pg_cron` toutes les 5 s (syntaxe en secondes de pg_cron 1.5+, à vérifier sur Supabase).
- `refresh_stats` ne change pas pour les set-lists, les guests et les duos.

### 8.3 Évolution possible (non retenue)

Supabase Realtime : connexion permanente par lecteur, quotas de connexions du plan, code client supplémentaire dans le budget de 500 Ko. À n'étudier que si les mesures montrent que 15 s ne suffisent pas.

## 9. Cartes de partage

- `VoteCard` devient générique : `variant: 'personal'` avec `selections: string[]`, `variant: 'results'` inchangé. Modèles nommés `challenge-response-personal` et `challenge-results-collective`. Les anciens types restent rendus par le même composant.
- **Personnelle** : identité HUTE, titre, question, choix du fan (6 au plus, puis « + N autres »), lien court, invitation. Pas de pseudo : le parcours de vote n'en collecte pas (ADR-014).
- **Collective** : titre, question, classement (6 premiers), participations, pourcentages, `computedAt`, lien. Elle n'existe pas sous le seuil.
- Formats : 1 080 × 1 350, 1 080 × 1 920, et **1 080 × 1 080** si le porteur lève DEF-13 (D4). Le carré ne demande qu'une hauteur et une mise en page resserrée.
- Moteur inchangé : `renderPng`, `useImageShare` (partage natif, téléchargement en secours). Guests en monogrammes (UC-14, RG-GST-05).
- Chunks séparés du premier chargement, comme aujourd'hui.

## 10. Décisions attendues du porteur (bloquantes pour le sprint 1)

| Réf. | Question | Recommandation |
|---|---|---|
| D1 | ADR-015 dit « pas de moteur générique ». Le remplacer par un type `poll` configurable (source, min, max) ? | Oui : ADR-017 remplace ADR-015 §1 et §2 |
| D2 | **Pourcentage en choix multiple** : part des participations qui ont choisi l'option (la somme dépasse 100 %), ou part des sélections (somme = 100 %) ? | Part des participations (« 62 % des participations ont choisi X »), avec la mention que le total dépasse 100 % |
| D3 | `guest_duel` et `entrance_song` : garder en lecture seule et ne plus en créer, ou garder leur création ? | Lecture seule ; un duel = `poll` guests 1/1 à 2 options |
| D4 | Format carré 1 080 × 1 080 (DEF-13 l'avait écarté) | Le livrer, coût faible |
| D5 | Plafond d'options par défi : 20 aujourd'hui, 57 guests au catalogue | 60 |
| D6 | Fraîcheur : 15 s au plus (compteurs transactionnels, cache 5 s, relecture 10 s), remplace DEF-14 | Accepter |
| D7 | Visuel facultatif du défi | Pas en V1 (UC-14) |
| D8 | Bornes vérifiées par la base seulement, le Worker ne vérifiant que la forme et les doublons (§6.2) | Accepter |
| D9 | Branche : `feat/moteur-defis` depuis `origin/develop` (la branche actuelle est déjà fusionnée) | Oui |
| D10 | Maquettes basse fidélité du constructeur et du choix multiple avant le sprint 2 (comme DEF-16) | Oui, courtes |

Numérotation : ADR-013 à 016 existent déjà. Les nouvelles décisions prennent les numéros **017** (moteur configurable), **018** (participations à plusieurs choix), **019** (résultats en 15 s) et **020** (cartes génériques). Les règles de simultanéité restent dans ADR-013, sans nouvel ADR.

## 11. Risques de régression

| Risque | Gravité | Parade |
|---|---|---|
| Total des participations faux en choix multiple (somme des options) | Haute | `challenge_vote_totals` ; pgTAP « 3 choix = 1 participation » |
| Ancien client qui envoie `optionId` | Haute | Corps historique accepté ; test Worker dédié |
| Migration non idempotente sur une préproduction peut-être déjà à `20261212000100` | Haute | Reprise des données dans la migration ; test sur un banc reconstruit depuis les migrations |
| Contention sur le compteur d'un défi très suivi | Moyenne | k6 à 50 votes/s ; repli `pg_cron` 5 s (§8.2) |
| Écart entre compteurs et sélections après exclusion | Moyenne | Décrément transactionnel ; pgTAP compteurs = recalcul complet |
| Charge de lecture si le cache de 5 s est contourné | Faible | Clé de cache sur l'identifiant seulement, réponse sans paramètre libre |
| Budget du premier chargement | Faible | Constructeur dans le chunk admin ; vote et cartes en chunks séparés |
| E2E intermittents de recette (TASKS, sprint 0 des votes) | Faible | Suivis en CI, sans lien avec ce chantier |

## 12. Fichiers concernés

**Créés** : `supabase/migrations/20261213000100_defis_configurables.sql` ; `supabase/tests/210_defis_configurables.test.sql`, `220_resultats_rapides.test.sql` ; `src/pages/admin/challenge-builder/*` ; `docs/adr/017` à `020` ; `docs/api/defis-configurables.md` ; fiche de recette dans `docs/recette/`.

**Modifiés** : `shared/api-types.ts`, `admin-contracts.ts`, `challenges.ts`, `schemas.ts`, `errors.ts`, `constants.ts` ; `worker/routes/vote.ts`, `public-read.ts` ; `src/pages/admin/ChallengesPage.tsx`, `src/features/admin/challenges.ts` ; `src/pages/challenges/VotePage.tsx`, `ChallengeResultsPage.tsx` ; `src/features/votes/*` ; `src/features/challenges/useChallenges.ts` ; `scripts/mock-api.ts`, `tests/fixtures/*` ; tests unitaires, Worker et E2E des votes ; `TASKS.md`, `DECISIONS.md`, `CHANGELOG.md`, `docs/architecture/contrats-defis.md`, `docs/procedures/defis.md`.

**Inchangés** : `POST /api/submit`, `submit_playlist*`, `get_stats`, tables et statistiques des set-lists, des guests et des duos.

## 13. Backlog des sprints

### Sprint 1 : modèle de données et Backend (MDQ-1 à MDQ-8)
- **MDQ-1 BACK** : migration (§5) avec reprise des données existantes.
- **MDQ-2 BACK** : `submit_challenge_response_v2`, ancienne fonction en enveloppe.
- **MDQ-3 BACK** : compteurs transactionnels, exclusion, `refresh_stats_full`.
- **MDQ-4 BACK** : `get_challenges`, `get_challenge_options`, `get_challenge_stats` étendus.
- **MDQ-5 BACK** : `admin_save_challenge`, publication, `admin_challenge_results`, `admin_challenge_timeline`, `admin_list_responses`.
- **MDQ-6 Worker** : schéma `optionIds` + corps historique, cache de 5 s, `HUTE_SELECTION_COUNT`.
- **MDQ-7 QA** : pgTAP 210 et 220 (chaque configuration, bornes, option d'un autre défi, défi clos, clés identiques et différentes, concurrence par deux sessions, exclusion et recalcul, verrouillage, droits, isolation de `playlists` et `get_stats`) ; tests 010, 080 et 180 mis à jour ; `vote.test.ts` ; `sql-contracts.test.ts`.
- Dépend de D1, D2, D3, D5, D6 et D8. **Fini quand** pgTAP, CI et tests Worker sont verts et que `get_stats` reste identique avant et après.

### Sprint 2 : constructeur admin (MDQ-9 à MDQ-13)
- **MDQ-9** : maquettes (D10). **MDQ-10** : étapes 1 à 3. **MDQ-11** : prévisualisation (formulaire extrait de `VotePage`). **MDQ-12** : vue résultats, évolution et export. **MDQ-13 QA** : `admin-challenges.test.ts`, E2E admin 1, 9 et 11.

### Sprint 3 : parcours public (MDQ-14 à MDQ-17)
- **MDQ-14** : cartes de défis (catégorie, participations, état, résultats disponibles). **MDQ-15** : choix multiple, compteur, bouton désactivé hors bornes. **MDQ-16** : confirmation avec les choix enregistrés, revote avec une nouvelle clé, renvoi avec la même clé. **MDQ-17 QA** : E2E 3, 4, 10, 12 à 16 ; axe ; 320 px.

### Sprint 4 : résultats rapides et cartes (MDQ-18 à MDQ-21)
- **MDQ-18** : relecture 10 s, `computedAt`, derniers résultats gardés en cas d'erreur. **MDQ-19** : cartes génériques et carré (D4). **MDQ-20** : partage, téléchargement de secours. **MDQ-21 QA** : `vote-card.test.tsx`, calcul des pourcentages, E2E 5 à 8.

### Sprint 5 : recette, sécurité, performance, préproduction (MDQ-22 à MDQ-26)
- **MDQ-22** : k6 (50 votes/s, lectures p95 < 500 ms, vote p95 < 1 s). **MDQ-23** : revue de sécurité (écritures directes, fuites de clés). **MDQ-24** : PR vers `develop`, migrations puis Worker sur `hute-staging`, recette. **MDQ-25** : vrais téléphones et navigateurs intégrés (WhatsApp, Instagram). **MDQ-26** : retour arrière (Worker précédent ; tables et colonnes conservées). Production **seulement** avec l'accord écrit du porteur et une sauvegarde vérifiée.

## 14. Contrôles exécutés pendant l'audit

| Contrôle (sur `e553745`) | Résultat |
|---|---|
| `npm run ci` | Vert : 49 fichiers, 603 tests ; JS initial 99,8 Ko / 110 Ko ; aucun secret dans `dist/` |
| `hute-db-test` (pgTAP, sans Docker) | Vert : fichiers 000 à 200, dont 180 votes (72), 190 (8), 200 (16) |
| E2E Playwright | Non relancés pendant l'audit (aucun code modifié) |

Aucune commande n'a écrit dans une base distante.
