# ADR-016 : participations répétées et idempotence des votes

| | |
|---|---|
| Statut | Accepté le 07/12/2026 par le porteur (sprint 0 des votes) |
| Source | `docs/audit/evolution-defis.md` §7 et §8 (D5) ; CA-12, CA-13 |

## Contexte

Un fan peut voter plusieurs fois au même défi, et chaque vote volontaire compte. L'idempotence ne doit empêcher que le double envoi d'une même requête (réseau instable, double tape).

## Décision

1. **Clé** : `unique (challenge_id, idempotency_key)` sur `challenge_responses`. Le navigateur tire une nouvelle clé (UUID v4) à chaque vote confirmé et réutilise la même seulement pour renvoyer une requête restée sans réponse.
2. **Répétition** : une clé déjà connue pour ce défi renvoie la participation enregistrée (`created = false`), même si le défi est clos entre-temps, et même si l'option envoyée diffère. C'est la règle de CA-13.
3. **Aucune contrainte d'unicité** sur une personne, un navigateur ou une adresse IP.
4. **Freins contre les abus** : Turnstile à chaque vote ; limiteur Cloudflare `VOTE_LIMITER` de 30 votes par minute et par adresse IP, porté à 300 le 11/12/2026 (DEF-26, CGNAT au stade) (namespaces distincts en production et en préproduction), appliqué avant Turnstile ; champ piège ; exclusion par l'admin. L'adresse IP n'est ni journalisée ni transmise à la base.
5. **Libellés** : l'interface et les cartes parlent de « participations », jamais de « personnes » ni de « votants ».

## Conséquences

- Un script qui résout Turnstile peut encore peser sur un résultat, dans la limite du débit par IP. Ce risque découle de la règle des votes multiples et il est accepté.
- La réponse du Worker (`201` création, `200` répétition) suit `POST /api/submit`.
