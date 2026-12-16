# ADR-010 : Défis quotidiens, une table, un état stocké et un état calculé

| | |
|---|---|
| Statut | Accepté le 05/12/2026 (sprint 0 des défis). Point 3 remplacé par [ADR-013](013-defis-simultanes-series.md) le 07/12/2026 |
| Source | `docs/architecture/contrats-defis.md` |

## Contexte

Chaque jour, l'administrateur publie une consigne (« UN JOUR, UN DÉFI ») et les Ultras y répondent avec le compositeur existant. Il faut cinq états (brouillon, programmé, actif, terminé, annulé), jamais deux défis actifs en même temps, une ouverture et une clôture à l'heure dite sans intervention, et des résultats par défi sans calcul lourd à la lecture (ADR-004).

## Décision

1. **Table `challenges`** : titre, consigne, `starts_at`, `ends_at` en `timestamptz`, et un état stocké `state` limité à `draft`, `scheduled` ou `cancelled`.
2. **États actif et terminé calculés** par `private.challenge_status(c)` à partir de `now()` :
   - `scheduled` : publié, avant `starts_at` ;
   - `active` : publié, entre `starts_at` (inclus) et `ends_at` (exclu) ;
   - `completed` : publié, à partir de `ends_at`.

   Aucune tâche planifiée ne fait passer un défi d'un état à l'autre. Clôturer un défi avant l'heure revient à fixer `ends_at = now()`.
3. **Pas de chevauchement garanti par la base** : `exclude using gist (tstzrange(starts_at, ends_at) with &&) where (state = 'scheduled')`. Deux défis publiés ne peuvent pas couvrir le même instant, donc il n'y a jamais deux défis actifs.
4. **Fuseau `Africa/Abidjan`** : UTC+0 sans heure d'été. Les dates sont stockées en `timestamptz` ; l'écran admin saisit et affiche en `Africa/Abidjan` (`TIME_ZONE` de `src/lib/format.ts`).
5. **Rattachement** : `playlists.challenge_id smallint null references challenges (id) on delete restrict`. Les participations antérieures gardent `null`. La colonne rejoint la liste immuable de `playlists_guard_update` (RG-VAL-06).
6. **Participation sans défi actif** acceptée si la campagne est ouverte (décision du porteur du 05/12/2026) : `challenge_id` reste `null`, comme avant les défis.
7. **Résultats par défi** précalculés dans le même passage que `refresh_stats` : tables `challenge_track_stats` et `challenge_stats_snapshot`, même verrou consultatif (42), même recalcul complet après une exclusion. Le seuil de publication des classements est celui du global (`RESULTS_THRESHOLD`, 10 participations ; décision du porteur du 05/12/2026).
8. **Écritures admin** uniquement par des fonctions `admin_*_challenge` (`require_admin()`) ; l'admin peut lire la table (RLS `is_admin()`), sans droit d'écriture directe. Le journal `admin_actions` est tenu par le déclencheur `audit_row` posé sur la table : chaque création, modification, publication, clôture ou annulation y figure avec l'ancien et le nouvel état, qu'elle vienne de l'API ou de la console SQL, sans ligne en double.
9. **Lectures publiques** `get_challenges()` et `get_challenge_stats(p_id)`, servies par le cache mémoire du Worker (`/api/challenges`, `/api/challenges/:id/stats`), avec PostgREST en secours comme `get_catalog`. Les défis `draft` et `cancelled` ne sont jamais publics.

## Conséquences

- Un défi s'ouvre et se ferme à la seconde près côté base. Les lectures en cache peuvent afficher l'ancien état pendant au plus 30 s. La base reste seule juge à la soumission, comme pour `isOpen`.
- Annuler un défi qui a déjà reçu des participations est refusé (`HUTE_CHALLENGE_HAS_ENTRIES`) : on le clôture. Les participations et les résultats restent cohérents.
- Pas de classement individuel, pas de points, pas de compte : un défi n'agrège que des morceaux, comme les résultats globaux.
- Les résultats globaux (`get_stats`, contrat `Stats`) ne changent pas : ils comptent toutes les participations valides, avec ou sans défi.
- L'extension `btree_gist` n'est pas nécessaire : `tstzrange` a son opérateur `&&` en GiST natif.
