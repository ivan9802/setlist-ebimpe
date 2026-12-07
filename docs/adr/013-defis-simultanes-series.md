# ADR-013 : défis simultanés, un seul actif par série

| | |
|---|---|
| Statut | Accepté le 07/12/2026 par le porteur (sprint 0 des votes) |
| Source | `docs/audit/evolution-defis.md` §5 et §8 (D4) ; remplace le point 3 d'ADR-010 |

## Contexte

ADR-010 interdit tout chevauchement entre défis publiés (`challenges_no_overlap`), donc un seul défi actif. Les duels de guests et les chansons d'entrée doivent pouvoir tourner en même temps qu'un défi de set-list. Trois éléments supposent aujourd'hui un défi actif unique : la contrainte d'exclusion, `get_challenges().current` (sous-requête scalaire : deux lignes provoquent une erreur) et le rattachement implicite de `submit_playlist_v3`.

## Décision

1. **Type** : colonne `challenges.kind text not null default 'setlist'`, limitée à `setlist`, `guest_duel` et `entrance_song` (ADR-015). Les défis existants deviennent `setlist`.
2. **Série** : colonne `challenges.series_key text not null`, au format `^[a-z0-9_-]{1,40}$`. Par défaut, elle vaut le type. Un défi `setlist` est toujours dans la série `setlist`. L'admin peut ouvrir une autre série pour un type de vote (par exemple `duel-soir`).
3. **Exclusion par série** : `exclude using gist (series_key with =, tstzrange(starts_at, ends_at) with &&) where (state = 'scheduled')`. Elle demande l'extension `btree_gist` pour l'égalité sur `text`. La nouvelle contrainte est créée avant la suppression de `challenges_no_overlap`, dans la même migration. Les données existantes la respectent : elle est plus permissive que l'ancienne.
4. **Lecture publique** : `get_challenges()` ajoute `active: ChallengeSummary[]` (tous les défis actifs, triés par début puis identifiant) et `kind` dans chaque résumé. `current` ne renvoie plus que le défi `setlist` actif. `next` reste le prochain défi `setlist`, et `upcoming: ChallengeSummary[]` liste les 10 prochains, tous types confondus.
5. **Rattachement implicite** (`submit_playlist_v3` sans `challengeId`) : limité au défi `setlist` actif. Un `challengeId` qui désigne un défi de vote est refusé (`HUTE_CHALLENGE_CLOSED`).

## Conséquences

- Les anciens clients lisent `current`, `next` et `history` comme avant. Ils ne voient pas les défis de vote.
- Le compositeur ne peut jamais rattacher une set-list à un vote.
- `HUTE_CHALLENGE_OVERLAP` ne signale plus qu'un chevauchement dans la même série.
- Retour arrière : la contrainte par série et les colonnes restent. Un Worker précédent n'affiche que `current`.
