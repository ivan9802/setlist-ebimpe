# API des défis de vote

| | |
|---|---|
| Version | 1.0, sprint 0 des votes, 07/12/2026 |
| Décisions | ADR-013 (séries), ADR-014 (votes indépendants), ADR-015 (types), ADR-016 (votes répétés) |
| Types normatifs | `shared/api-types.ts`, `shared/admin-contracts.ts`, `shared/challenges.ts`, `shared/schemas.ts` (`VoteSchema`) |

Les routes suivent les conventions du Worker : préfixe `/api/`, lectures publiques en cache mémoire (`x-cache: hit | miss | stale`), une seule forme d'erreur (`ApiErrorBody`, ADR-008), identifiant de défi validé par `^[1-9][0-9]{0,4}$` avant tout appel à la base.

## 1. Lectures publiques

| Route | Fonction SQL | Cache | Réponse |
|---|---|---|---|
| `GET /api/challenges` | `get_challenges()` | 30 s | `Challenges` : `current` et `next` ne désignent que des défis `setlist` ; `history` liste les défis terminés de tous types ; `active` et `upcoming` ajoutés ; `kind` dans chaque résumé |
| `GET /api/challenges/:id/options` | `get_challenge_options(p_id)` | 30 s par défi | `ChallengeOptions`, ou 404 (`not_found`) si le défi est inconnu, brouillon, annulé ou de type `setlist` |
| `GET /api/challenges/:id/stats` | `get_challenge_stats(p_id)` | 30 s par défi | `ChallengeStats` ; pour un vote, `kind` et `options` (null sous 10 participations valides) |

`GET /api/challenges/:id` n'est pas créée : le résumé d'un défi est déjà dans `GET /api/challenges` (`active`, `upcoming`, `history`), et les options ont leur propre route.

Compatibilité : un client d'avant les votes lit `current` et `next`, qui ne désignent que des défis `setlist`. Il peut voir un vote terminé dans `history` ; sa page de résultats affiche alors le total, sans classement (`top` et `ranking` valent null).

## 2. Participer à un vote

`POST /api/challenges/:id/responses`, corps `VoteRequest` :

```json
{
  "optionId": 12,
  "idempotencyKey": "7b0e6a1e-3c1f-4c55-9a51-1f3d2e4b5c6d",
  "turnstileToken": "…",
  "website": ""
}
```

Contrôles du Worker, dans l'ordre (comme `POST /api/submit`) : `Content-Type` JSON, origine autorisée, `VOTE_LIMITER` (30 par minute et par adresse IP), taille du corps, champ piège, Turnstile, `VoteSchema`. Puis `submit_challenge_response(p_challenge_id, p_option_id, p_idempotency_key)` avec la clé secrète.

| Situation | Réponse |
|---|---|
| Vote enregistré | 201 `{ "optionId": 12 }` |
| Même clé déjà reçue pour ce défi | 200 `{ "optionId": <option de la première requête> }`, même après la clôture |
| Défi inconnu, brouillon, annulé, pas commencé, terminé ou de type `setlist` | 409 `challenge_closed` |
| Option qui n'appartient pas au défi | 400 `validation`, `fields.optionId = "invalid"` |
| Corps invalide | 400 `validation` |
| Turnstile refusé ou champ piège rempli | 403 `verification` |
| Débit dépassé | 429 `rate_limited` |

Une nouvelle clé est une nouvelle participation (ADR-016). Aucune adresse IP, aucun pseudo, aucun identifiant d'appareil n'est transmis à la base.

## 3. Administration (fonctions SQL, `authenticated` + `require_admin()`)

| Fonction | Rôle | Erreurs |
|---|---|---|
| `admin_list_challenges()` | Ajoute `kind`, `seriesKey`, `options` à chaque défi | `HUTE_FORBIDDEN` |
| `admin_save_challenge(…, p_focus, p_kind, p_series_key)` | Crée ou modifie ; sans `p_kind`, une modification garde le type ; changer le type d'un brouillon retire ses options ; `kind` et `series_key` figés à la publication | `HUTE_CHALLENGE_INVALID`, `HUTE_CHALLENGE_LOCKED`, `HUTE_CHALLENGE_OVERLAP` |
| `admin_set_challenge_options(p_id, p_options jsonb)` | Remplace les options d'un brouillon (`[{ "guestId": 3 }, …]` ou `[{ "trackId": 8 }, …]`) | `HUTE_CHALLENGE_LOCKED`, `HUTE_CHALLENGE_OPTIONS_INVALID` |
| `admin_publish_challenge(p_id)` | Exige les options du type (ADR-015) | `HUTE_CHALLENGE_OPTIONS_INVALID` en plus des erreurs actuelles |
| `admin_list_responses(p_id)` | Participations d'un vote (`AdminChallengeResponse[]`), les plus récentes d'abord, sans clé d'idempotence ni donnée personnelle ; `HUTE_NOT_FOUND` pour un défi `setlist` | `HUTE_FORBIDDEN`, `HUTE_NOT_FOUND` |
| `admin_exclude_response(p_id, p_comment)` | Passe une participation en `excluded`, la retire aussitôt des compteurs (verrou 42) et la journalise (`response_exclude`) | `HUTE_FORBIDDEN`, `HUTE_NOT_FOUND` |

Chaque écriture laisse une ligne dans `admin_actions`. L'export CSV des participations est produit dans le navigateur à partir de `admin_list_responses` (`id;option_id;option;statut;date`, cellules neutralisées).

Migrations : `supabase/migrations/20261211000100_votes.sql`, `20261212000100_votes_admin.sql`. Tests : `supabase/tests/180_votes.test.sql` (72 assertions), `190_votes_admin.test.sql` (8), `tests/worker/vote.test.ts`.

## 4. Ordre de livraison

1. Migration (préproduction d'abord) : colonnes et contrainte par série, tables, fonctions. Le Worker et la SPA en place continuent de fonctionner.
2. Worker et SPA, ensemble.
3. Retour arrière : Worker précédent. Les tables restent, ignorées.
