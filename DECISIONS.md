# Décisions

Index des décisions du projet. Le détail de chaque décision d'architecture est dans `docs/adr/` (format contexte, décision, conséquences). Une décision remplacée n'est pas supprimée.

## Décisions d'architecture

Voir [`docs/adr/README.md`](docs/adr/README.md) pour ADR-001 à ADR-009 (socle de la plateforme).

| ADR | Décision | Date |
|---|---|---|
| [010](docs/adr/010-defis-quotidiens.md) | Défis quotidiens : table `challenges`, état stocké (`draft`, `scheduled`, `cancelled`) et état calculé (`active`, `completed`), chevauchement interdit par une contrainte d'exclusion | 05/12/2026 |
| [011](docs/adr/011-soumission-v2-defi.md) | `submit_playlist_v2` et `challengeId` optionnel ; `submit_playlist` garde son contrat | 05/12/2026 |
| [012](docs/adr/012-duo-reve.md) | Duo rêvé : un titre par guest choisi, `submit_playlist_v3`, `duo_stats` (interface retirée le 07/12/2026, DEF-10) | 06/12/2026 |

## Décisions du porteur

| Réf. | Décision | Date |
|---|---|---|
| DEF-1 | Plan technique des défis quotidiens validé ; travail depuis `origin/main` | 05/12/2026 |
| DEF-2 | Sans défi actif, une participation reste acceptée si la campagne est ouverte (`challenge_id` null) | 05/12/2026 |
| DEF-3 | Seuil de publication des classements d'un défi identique au global : 10 participations | 05/12/2026 |
| DEF-4 | Six maquettes basse fidélité (19 à 24) avant le développement de l'interface | 05/12/2026 |
| DEF-5 | Migrations et recette en préproduction (`hute-staging`) ; production (`tracklist`) seulement après revue, sauvegarde vérifiée et accord explicite du porteur | 05/12/2026 |
| DEF-6 | Étape Guests : « Passer cette étape » n'est proposé que sans guest choisi et n'efface plus rien ; avec un casting, seul « Continuer » reste. Précise UC-05 (3a), qui vidait le casting sans prévenir | 06/12/2026 |
| DEF-7 | Après un choix de guest, la carte montre « N % des Ultras le veulent aussi », lu dans `get_stats` (seuil de 10 set-lists), sans nouvelle donnée ni nouvel appel. Formulation de souhait (RG-GST-05) | 06/12/2026 |
| DEF-8 | Étape Guests : ordre des cartes mélangé une fois par session (graine dans `sessionStorage`), stable pendant la composition, pour que la place dans la grille ne pèse plus sur le classement. L'ordre de l'admin (`display_order`) reste celui de l'accueil et de l'admin. **Appliqué par défaut, en attente de confirmation du porteur** ; retour en arrière : `SHUFFLE_GUESTS = false` dans `src/features/guests/order.ts` | 06/12/2026 |
| DEF-9 | Story « Mon casting » : monogrammes typographiques seulement, aucun portrait d'artiste sur une image qui circule hors du site (UC-14, RG-GST-05 rappelé sur l'image) | 06/12/2026 |
| DEF-10 | Duo rêvé retiré de l'interface (récapitulatif, cartes, page publique, résultats). Base et Worker gardés : aucune migration, l'API accepte toujours une requête sans duo. La suppression des objets SQL attendra une migration de contraction dédiée | 07/12/2026 |
