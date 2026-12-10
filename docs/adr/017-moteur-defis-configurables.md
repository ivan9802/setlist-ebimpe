# ADR-017 : moteur de défis configurables

| | |
|---|---|
| Statut | Accepté le 10/12/2026 par le porteur (sprint 0 du moteur, D1, D3, D5) |
| Source | `docs/audit/evolution-moteur-defis.md` §5 et §10 ; remplace ADR-015 §1 et §2 |

## Contexte

ADR-015 fixait deux types de vote figés (`guest_duel` : 2 guests ; `entrance_song` : 2 à 20 titres, choix unique) et écartait un moteur générique. L'admin doit maintenant composer librement une question : catalogue (titres ou guests), choix unique ou multiple, minimum et maximum de choix.

## Décision

1. **Type `poll`** : `challenges.kind` accepte `poll`. Un `poll` porte `answer_source` (`tracks` ou `guests`), `min_selections` et `max_selections` (`1 ≤ min ≤ max ≤ 60`). Un défi `setlist` les laisse à null (contrainte `challenges_selection_check`).
2. **Pas de colonne `selection_mode`** : le mode se déduit (`single` si `max_selections = 1`) et sort calculé dans les contrats (`selectionMode`). Une colonne de plus pourrait contredire les bornes.
3. **Types d'avant le moteur** (DEF-19) : `guest_duel` et `entrance_song` restent lus, reçoivent leur configuration (guests ou titres, 1/1) et leurs brouillons restent modifiables, mais `admin_save_challenge` n'en crée plus. Leur retrait se fera par une migration de contraction.
4. **Options** : de 2 à 60 par question (DEF-21 ; 2 pour un duel), toutes actives et de la source du défi, et au moins `max_selections` options à la publication. L'ordre envoyé par l'admin donne `position`. Pas de copie du catalogue : une option référence `tracks` ou `guests`.
5. **Verrouillage** : type, série, source et bornes sont figés à la publication par le déclencheur `challenges_guard_kind`, même en SQL direct ; les options par `challenge_options_guard`.
6. **Pas de visuel** propre à un défi en V1 (DEF-22, UC-14).

## Conséquences

- `admin_save_challenge` gagne `p_answer_source`, `p_min_selections` et `p_max_selections`, avec des valeurs par défaut : un admin d'avant le moteur garde la configuration d'un défi existant. L'ancienne signature est remplacée et non surchargée (un appel PostgREST serait ambigu).
- Ajouter une source (par exemple les albums) demande une migration, ses règles et ses tests : pas de catalogue libre.
