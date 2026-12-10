# ADR-014 : votes indépendants des set-lists

| | |
|---|---|
| Statut | Accepté le 07/12/2026 par le porteur (sprint 0 des votes). §2 prolongé par ADR-018, §4 et §7 remplacés par ADR-019 (10/12/2026) |
| Source | `docs/audit/evolution-defis.md` §6 ; ADR-004, ADR-005, ADR-010 |

## Contexte

Un duel de guests ou une chanson d'entrée recueille un choix unique parmi des options. Ces votes ne doivent ni créer de set-list, ni modifier les statistiques des set-lists, des guests ou des duos.

## Décision

1. **Options** : table `challenge_options (id, challenge_id, guest_id, track_id, position, created_at)`. Une option vise exactement une cible (`num_nonnulls(guest_id, track_id) = 1`), dans le catalogue existant (`guests`, `tracks`, `on delete restrict`). `unique (challenge_id, position)`, `unique (challenge_id, guest_id)`, `unique (challenge_id, track_id)`.
2. **Participations** : table `challenge_responses (id bigint, challenge_id, option_id, status, idempotency_key uuid, counted boolean, created_at)`. `status` vaut `valid` ou `excluded`. Une clé étrangère composite `(option_id, challenge_id)` garantit que l'option appartient au défi. Aucune adresse IP, aucun pseudo, aucun identifiant d'appareil n'est stocké.
3. **Écriture** : `POST /api/challenges/:id/responses` → Worker (gardes, Turnstile, limiteur, Zod) → `public.submit_challenge_response(p_challenge_id, p_option_id, p_idempotency_key)`, réservée à `service_role` (ADR-005). Ordre : idempotence (ADR-016), défi `guest_duel` ou `entrance_song` actif lu `for share` (sinon `HUTE_CHALLENGE_CLOSED`), option du défi (sinon `HUTE_OPTION_INVALID`), insertion.
4. **Statistiques** : table `challenge_option_stats (challenge_id, option_id, responses)`, tenue par `private.refresh_stats` (passage incrémental sur `counted = false`) et `refresh_stats_full`, sous le verrou 42. L'instantané reste `challenge_stats_snapshot` : sa charge utile gagne `options` et `totals.responses`. Seuil de publication : 10 participations valides (DEF-3). Sous le seuil, seul le total est public.
5. **Lecture publique** : `get_challenge_options(p_id)` et `get_challenge_stats(p_id)`, servies par le cache mémoire du Worker (30 s), comme aujourd'hui. Aucune lecture publique ne compte les lignes de `challenge_responses`.
6. **Modération** : `admin_exclude_response(p_id, p_reason)` (`require_admin()`, journal `admin_actions`) passe une participation en `excluded` ; le recalcul complet corrige les compteurs. Le total exclu n'apparaît que dans l'admin.
7. **Fraîcheur** (DEF-14) : calcul chaque minute, cache de 30 s, relecture du navigateur toutes les 30 s (en pause si l'onglet est masqué). Jusqu'à 90 s de retard affiché ; `computedAt` est toujours visible.

## Conséquences

- `playlists`, `track_stats`, `guest_stats`, `duo_stats`, `stats_snapshot` et `get_stats` ne sont jamais touchés par un vote. Un test pgTAP le vérifie.
- `refresh_stats` gagne une étape : sa durée est mesurée en préproduction avec 5 000 votes en attente.
- RLS : lecture admin seulement (`is_admin()`), aucun droit pour `anon`, aucune écriture directe pour `authenticated`. Tests 010, 080 et 090 étendus.
