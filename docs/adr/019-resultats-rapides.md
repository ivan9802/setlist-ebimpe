# ADR-019 : résultats des votes actualisés rapidement

| | |
|---|---|
| Statut | Accepté le 10/12/2026 par le porteur (sprint 0 du moteur, D2, D6) ; remplace ADR-014 §4 et §7 et DEF-14 |
| Source | `docs/audit/evolution-moteur-defis.md` §8 |

## Contexte

Les compteurs des votes étaient tenus par `refresh_stats` (pg_cron, chaque minute), l'instantané servi avec 30 s de cache et relu toutes les 30 s par le navigateur : jusqu'à 90 s de retard. Le total des participations se déduisait de la somme des options, ce qui devient faux dès qu'une participation porte plusieurs choix.

## Décision

1. **Compteurs dans la transaction du vote** : `submit_challenge_response_v2` incrémente `challenge_option_stats` (une ligne par option) puis `challenge_vote_totals` (`participations`, `excluded`, `selections`, `updated_at`). Les verrous sont pris dans le même ordre (options par identifiant, puis total) par le vote et par l'exclusion. Une participation est comptée dès son dépôt (`counted = true`).
2. **Lecture directe des compteurs** : pour un vote, `get_challenge_stats` assemble la réponse depuis ces deux tables (60 lignes au plus), sans instantané. Aucune lecture publique ne compte `challenge_responses`. `computedAt` est l'heure de lecture.
3. **Pourcentages** (DEF-18) : part des participations valides qui ont choisi l'option, arrondie au dixième. En choix multiple, la somme dépasse 100 et l'interface le dit. Seuil de 10 participations valides inchangé (DEF-3).
4. **Cache** : 5 s dans la mémoire du Worker pour `/api/challenges/:id/stats` (`CHALLENGE_STATS_TTL_MS`). La relecture du navigateur passe à 10 s au sprint 4, en pause si l'onglet est masqué. Retard affiché au plus : 15 s. On n'annonce pas de « direct ».
5. **Exclusion** : `admin_exclude_response` retire les choix des compteurs dans sa transaction. `refresh_stats_full` recompte tout depuis les sélections (`private.recount_votes`) : c'est le recours en cas de doute.

## Conséquences

- La ligne de total d'un défi est un point chaud : chaque vote la verrouille quelques millisecondes. Banc local : environ 290 participations par seconde sur un seul défi. À mesurer en préproduction (k6, objectif 50 votes/s avec vote p95 < 1 s). Si la contention apparaît : comptage par lot toutes les 5 s (pg_cron en secondes, à vérifier sur Supabase).
- Le passage incrémental de `refresh_stats` ne trouve plus de vote en attente ; son étape de votes sera retirée lors d'une contraction.
- Un compteur décrémenté à 0 reste en ligne ; le recalcul complet l'omet. Les lectures valent 0 dans les deux cas.
- Supabase Realtime n'est pas retenu : connexions permanentes, quotas, code client. À réétudier seulement si 15 s ne suffisent pas.
