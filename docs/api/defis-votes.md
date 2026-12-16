# API des défis de vote

| | |
|---|---|
| Version | 1.1, sprint 1 du moteur configurable, 10/12/2026 (1.0 : sprint 0 des votes, 07/12/2026) |
| Décisions | ADR-013 (séries), ADR-014 (votes indépendants), ADR-015 (types), ADR-016 (votes répétés), ADR-017 (moteur configurable), ADR-018 (plusieurs choix), ADR-019 (résultats rapides) |
| Types normatifs | `shared/api-types.ts`, `shared/admin-contracts.ts`, `shared/challenges.ts`, `shared/schemas.ts` (`VoteSchema`) |

Les routes suivent les conventions du Worker : préfixe `/api/`, lectures publiques en cache mémoire (`x-cache: hit | miss | stale`), une seule forme d'erreur (`ApiErrorBody`, ADR-008), identifiant de défi validé par `^[1-9][0-9]{0,4}$` avant tout appel à la base.

## 1. Lectures publiques

| Route | Fonction SQL | Cache | Réponse |
|---|---|---|---|
| `GET /api/challenges` | `get_challenges()` | 30 s | `Challenges` : `current` et `next` ne désignent que des défis `setlist` ; `history` liste les défis terminés de tous types ; `active` et `upcoming` ajoutés ; `kind` et la règle de sélection (`answerSource`, `minSelections`, `maxSelections`, `selectionMode`, null pour `setlist`) dans chaque résumé ; `participations` d'un vote comptées dès le dépôt |
| `GET /api/challenges/:id/options` | `get_challenge_options(p_id)` | 30 s par défi | `ChallengeOptions` avec `title`, `description` et la règle de sélection, ou 404 (`not_found`) si le défi est inconnu, brouillon, annulé ou de type `setlist` |
| `GET /api/challenges/:id/stats` | `get_challenge_stats(p_id)` | **5 s** par défi (DEF-18) | `ChallengeStats` ; pour un vote, lu dans les compteurs à chaque appel : `kind`, règle de sélection, `totals.selections`, `options` (null sous 10 participations valides). `percent` : part des participations qui ont choisi l'option ; en choix multiple, la somme dépasse 100 |

`GET /api/challenges/:id` n'est pas créée : le résumé d'un défi est déjà dans `GET /api/challenges` (`active`, `upcoming`, `history`), et `GET /api/challenges/:id/options` porte la question et sa règle.

Compatibilité : un client d'avant les votes lit `current` et `next`, qui ne désignent que des défis `setlist`. Il peut voir un vote terminé dans `history` ; sa page de résultats affiche alors le total, sans classement (`top` et `ranking` valent null).

## 2. Participer à un vote

`POST /api/challenges/:id/responses`, corps `VoteRequest` :

```json
{
  "optionIds": [12, 15, 18],
  "idempotencyKey": "7b0e6a1e-3c1f-4c55-9a51-1f3d2e4b5c6d",
  "turnstileToken": "…",
  "website": ""
}
```

Le corps d'avant le moteur, `{ "optionId": 12, … }`, reste accepté et vaut `optionIds: [12]` (SPA restée en cache). Exactement l'un des deux.

Contrôles du Worker, dans l'ordre (comme `POST /api/submit`) : `Content-Type` JSON, origine autorisée, `VOTE_LIMITER` (300 par minute et par adresse IP, DEF-26), taille du corps, champ piège, Turnstile, `VoteSchema` (forme : 1 à 60 choix, sans doublon). Puis `submit_challenge_response_v2(p_challenge_id, p_option_ids, p_idempotency_key)` avec la clé secrète. La base vérifie dans une transaction le défi actif, les bornes `minSelections`/`maxSelections` et l'appartenance des options, enregistre la participation et ses choix, et met à jour les compteurs (DEF-25, ADR-018).

| Situation | Réponse |
|---|---|
| Participation enregistrée | 201 `{ "optionIds": [12, 15, 18], "optionId": 12 }` (choix dans l'ordre des options ; `optionId` = le premier, pour les anciens clients) |
| Même clé déjà reçue pour ce défi | 200, choix de la première requête, même après la clôture |
| Défi inconnu, brouillon, annulé, pas commencé, terminé ou de type `setlist` | 409 `challenge_closed` |
| Option inconnue, d'un autre défi ou en double | 400 `validation`, `fields.optionIds = "invalid"` (et `optionId`, lu par les anciens clients) |
| Nombre de choix hors des bornes du défi | 400 `validation`, `fields.optionIds = "count"` |
| Corps invalide | 400 `validation` |
| Turnstile refusé ou champ piège rempli | 403 `verification` |
| Débit dépassé | 429 `rate_limited` |

Une nouvelle clé est une nouvelle participation (ADR-016). Aucune adresse IP, aucun pseudo, aucun identifiant d'appareil n'est transmis à la base.

## 3. Administration (fonctions SQL, `authenticated` + `require_admin()`)

| Fonction | Rôle | Erreurs |
|---|---|---|
| `admin_list_challenges()` | Ajoute `kind`, `seriesKey`, `options` à chaque défi | `HUTE_FORBIDDEN` |
| `admin_save_challenge(…, p_focus, p_kind, p_series_key, p_answer_source, p_min_selections, p_max_selections)` | Crée ou modifie ; on ne crée plus que des `setlist` et des `poll` (DEF-19) ; sans `p_kind`, une modification garde la configuration ; changer le type ou la source d'un brouillon retire ses options ; type, série, source et bornes figés à la publication | `HUTE_CHALLENGE_INVALID` (`kind`, `answerSource`, `minSelections`, `maxSelections`), `HUTE_CHALLENGE_LOCKED`, `HUTE_CHALLENGE_OVERLAP` |
| `admin_set_challenge_options(p_id, p_options jsonb)` | Remplace les options d'un brouillon, dans l'ordre reçu (`[{ "guestId": 3 }, …]` ou `[{ "trackId": 8 }, …]`), 60 au plus | `HUTE_CHALLENGE_LOCKED`, `HUTE_CHALLENGE_OPTIONS_INVALID` |
| `admin_publish_challenge(p_id)` | Exige 2 à 60 options actives de la source (2 pour un duel) et au moins `maxSelections` options | `HUTE_CHALLENGE_OPTIONS_INVALID` (`options` ou `maxSelections`) en plus des erreurs actuelles |
| `admin_list_responses(p_id)` | Participations d'un vote (`AdminChallengeResponse[]`) avec leurs choix (`optionIds`), les plus récentes d'abord, sans clé d'idempotence ni donnée personnelle ; `HUTE_NOT_FOUND` pour un défi `setlist` | `HUTE_FORBIDDEN`, `HUTE_NOT_FOUND` |
| `admin_exclude_response(p_id, p_comment)` | Passe une participation en `excluded`, retire aussitôt ses choix des compteurs et la journalise (`response_exclude`, avec `optionIds`) | `HUTE_FORBIDDEN`, `HUTE_NOT_FOUND` |
| `admin_challenge_results(p_id)` | Résultats sans seuil (`AdminChallengeResults`) : participations valides et exclues, sélections, compteur et pourcentage par option | `HUTE_FORBIDDEN`, `HUTE_NOT_FOUND` |
| `admin_challenge_timeline(p_id)` | Participations valides par heure (`AdminChallengeTimeline`) | `HUTE_FORBIDDEN`, `HUTE_NOT_FOUND` |

Chaque écriture laisse une ligne dans `admin_actions`. L'export CSV des participations est produit dans le navigateur à partir de `admin_list_responses` (`id;option_id;option;statut;date`, cellules neutralisées ; plusieurs choix séparés par « | »).

Migrations : `supabase/migrations/20261211000100_votes.sql`, `20261212000100_votes_admin.sql`, `20261213000100_defis_configurables.sql`. Tests : `supabase/tests/180_votes.test.sql` (72 assertions), `190_votes_admin.test.sql` (8), `200_votes_stats.test.sql` (16), `210_defis_configurables.test.sql` (71), `tests/worker/vote.test.ts`.

## 4. Ordre de livraison

1. Migration (préproduction d'abord) : colonnes et contrainte par série, tables, fonctions. Le Worker et la SPA en place continuent de fonctionner.
2. Worker et SPA, ensemble.
3. Retour arrière : Worker précédent. Les tables restent, ignorées.
