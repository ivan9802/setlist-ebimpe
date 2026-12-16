# ADR-012 : le « duo rêvé », un titre par guest choisi

| | |
|---|---|
| Statut | Accepté le 06/12/2026 par le porteur (sprint G5). **Interface retirée le 07/12/2026** (DEF-10) ; base et Worker conservés |
| Source | `TASKS.md`, sprint G5 ; ADR-004, ADR-005, ADR-011 |

## Contexte

Le featuring est au cœur du rap ivoirien. Le fan choisit déjà jusqu'à 5 guests et jusqu'à 20 titres. Le sprint G5 lui permet de dire, pour chaque guest, sur quel titre de sa set-list il le veut : « Kadja sur *Tribune Nord* ». Les cartes deviennent plus personnelles, et un nouveau classement apparaît : les duos les plus demandés.

Contraintes : le contrat de `submit_playlist_v2` est publié (§5.7.3), les set-lists sont immuables (RG-VAL-06), les statistiques sont précalculées (ADR-004), et toute écriture publique passe par le Worker (ADR-005).

## Décision

1. **Stockage** : colonne `playlists.duo_track_ids smallint[]`, alignée sur `guest_ids` (même longueur ; l'élément *i* est le titre du guest *i*, ou `null`). `null` pour toute la colonne quand le fan n'a choisi aucun duo, et pour toutes les set-lists d'avant. Pas de table de liaison : la set-list reste une ligne (ADR-003), immuable, et l'exclusion d'une set-list retire ses duos sans rien de plus.
2. **Règles** (vérifiées par la base, revérifiées par le schéma partagé) : un titre au plus par guest choisi ; le titre fait partie de la set-list ; deux guests peuvent viser le même titre. Le choix est facultatif.
3. **`submit_playlist_v3`** = v2 + `p_duo_track_ids`. La v2 devient une enveloppe de la v3 (sans duo), la v1 reste l'enveloppe de la v2 : les anciens clients déposent toujours. Erreur d'un duo : `HUTE_GUESTS_INVALID` (champ `guestIds`), déjà traduite par le Worker. Turnstile, débit, champ piège et idempotence ne changent pas.
4. **API** : `POST /api/submit` accepte `duos?: { guestId, trackId }[]` (facultatif). Le Worker le convertit en tableau aligné. Un client qui ne l'envoie pas obtient exactement le comportement de la v2.
5. **Statistiques** : table `duo_stats (guest_id, track_id, selections)` tenue par les passages incrémental et complet, sous le verrou 42. `get_stats` gagne `duos` : les 10 duos les plus demandés, `null` sous 10 participations, comme `guests`.
6. **Lecture publique** : `get_public_playlist` ajoute `duoTrackTitle` aux seuls guests qui ont un duo ; sans duo, la clé est absente et la réponse reste celle d'avant le sprint.

## Conséquences

- Ordre de déploiement : migration, puis Worker et SPA ensemble. Retour arrière : Worker et SPA précédents (la v2 reste en place) ; la colonne et la table restent, vides ou ignorées.
- Les guests restent des souhaits de fans (RG-GST-05) : un duo ne dit rien de la programmation réelle.
- `contrats-defis.md` n'est pas touché ; `shared/api-types.ts` porte les nouveaux champs, tous facultatifs.
