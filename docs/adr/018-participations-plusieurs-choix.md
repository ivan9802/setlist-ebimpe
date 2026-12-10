# ADR-018 : participations à plusieurs choix

| | |
|---|---|
| Statut | Accepté le 10/12/2026 par le porteur (sprint 0 du moteur, D8) |
| Source | `docs/audit/evolution-moteur-defis.md` §5.3, §5.4 et §6.2 ; prolonge ADR-014 et ADR-016 |

## Contexte

`challenge_responses.option_id` ne porte qu'un choix. Une question à choix multiple en demande de 1 à 60, sans doublon, toutes du même défi.

## Décision

1. **Sélections** : table `challenge_response_items (response_id, challenge_id, option_id)`, clé primaire `(response_id, option_id)` (pas deux fois la même option). Deux clés étrangères composites, vers `challenge_responses (id, challenge_id)` et `challenge_options (id, challenge_id)`, garantissent en base qu'une sélection ne mélange jamais deux défis. Lignes immuables (déclencheur), lecture admin seulement.
2. **Étendre** : `challenge_responses.option_id` devient facultatif ; il n'est rempli que pour un choix unique, pour les lecteurs d'avant le moteur. Les participations existantes reçoivent une sélection chacune dans la migration. Le retrait de la colonne attendra une contraction.
3. **Écriture** : `submit_challenge_response_v2(p_challenge_id, p_option_ids integer[], p_idempotency_key)`, réservée à `service_role`. Ordre : idempotence (ADR-016 inchangé), défi de vote actif lu `for share`, doublons (`HUTE_OPTION_INVALID`), bornes (`HUTE_SELECTION_COUNT`), appartenance des options (`HUTE_OPTION_INVALID`), insertion de la participation, des sélections et des compteurs (ADR-019), dans la même transaction.
4. **Contrat historique** : `submit_challenge_response(integer, integer, uuid)` appelle la v2 avec un tableau d'un élément et garde sa réponse `{ optionId, created }`. `POST /api/challenges/:id/responses` accepte `optionIds` ou l'ancien `optionId` seul, et répond `{ optionIds, optionId }`.
5. **Répartition des contrôles** (DEF-25) : le Worker vérifie la forme (1 à 60 identifiants sans doublon, Zod) ; seule la base vérifie les bornes du défi et l'appartenance des options. La copie en cache du Worker pourrait être périmée et la base refait le contrôle de toute façon.

## Conséquences

- Mesuré sur le banc local : 40 connexions qui envoient chacune 25 participations à trois choix ne provoquent ni erreur ni interblocage ; la même clé envoyée 40 fois en parallèle ne crée qu'une participation.
- Aucune adresse IP, aucun pseudo, aucun identifiant d'appareil : inchangé (ADR-014).
