# ADR-011 : `submit_playlist_v2` et `challengeId` optionnel dans `POST /api/submit`

| | |
|---|---|
| Statut | Accepté le 05/12/2026 (sprint 0 des défis) |
| Source | `docs/architecture/contrats-defis.md`, architecture §5.7.3 |

## Contexte

Une participation doit être rattachée au défi actif, et la base doit refuser un défi terminé ou inexistant. `submit_playlist` a un contrat publié (6 arguments, retour `{ code, created }`) que §5.7.3 interdit de modifier de façon incompatible.

Cas délicat : un Ultra ouvre le défi du jour J, compose, puis valide après minuit, alors que le défi J+1 est actif. Un rattachement implicite le mettrait dans le défi J+1, sur une consigne qu'il n'a pas lue.

## Décision

1. **Nouvelle fonction** `submit_playlist_v2(p_nickname, p_track_ids, p_guest_ids, p_notice_version, p_idempotency_key, p_compose_duration_s, p_challenge_id smallint)`, réservée à `service_role`. Elle renvoie le même `{ code, created }`.
2. **`submit_playlist` reste en place**, avec la même signature et le même retour : c'est une enveloppe qui appelle la v2 avec `p_challenge_id = null`. Elle sera retirée après un déploiement complet du frontend (expand/contract).
3. **Ordre des contrôles** dans la v2 :
   1. Idempotence d'abord : une clé connue renvoie le code déjà attribué, quel que soit le défi (CA-13 inchangé).
   2. Campagne ouverte (`HUTE_CLOSED`), lue sous verrou partagé comme aujourd'hui.
   3. Défi :
      - `p_challenge_id` fourni : il doit exister et être actif à cet instant, sinon `HUTE_CHALLENGE_CLOSED`. Le défi est lu `for share`.
      - `p_challenge_id` absent : rattachement au défi actif s'il y en a un, sinon `null`.
   4. Puis pseudo, morceaux, guests, notice : les règles actuelles, inchangées.
4. **Corps de `POST /api/submit`** : champ optionnel `challengeId?: number | null`, ajouté à `SubmitRequest` et à `SubmissionSchema` en même temps que le branchement du Worker sur la v2 (sprint 2), pour qu'aucune version ne puisse accepter le champ sans le transmettre.
5. **Nouveau code d'erreur** `challenge_closed` (HTTP 409, `HUTE_CHALLENGE_CLOSED`), avec un message qui propose une action (ADR-008).

## Conséquences

- Les anciens clients et les tests existants de `submit_playlist` continuent de passer sans changement.
- Le Worker et la SPA sont livrés ensemble (§5.7.3) : dès le sprint 2, le compositeur envoie le `challengeId` qu'il affiche.
- Turnstile, `SUBMIT_LIMITER`, champ piège et validation Zod ne changent pas.
- Une répétition idempotente après la clôture d'un défi renvoie toujours le code, comme une répétition après la fermeture de la campagne.
