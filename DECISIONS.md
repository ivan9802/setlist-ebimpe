# Décisions

Index des décisions du projet. Le détail de chaque décision d'architecture est dans `docs/adr/` (format contexte, décision, conséquences). Une décision remplacée n'est pas supprimée.

## Décisions d'architecture

Voir [`docs/adr/README.md`](docs/adr/README.md) pour ADR-001 à ADR-009 (socle de la plateforme).

| ADR | Décision | Date |
|---|---|---|
| [010](docs/adr/010-defis-quotidiens.md) | Défis quotidiens : table `challenges`, état stocké (`draft`, `scheduled`, `cancelled`) et état calculé (`active`, `completed`), chevauchement interdit par une contrainte d'exclusion | 05/12/2026 |
| [011](docs/adr/011-soumission-v2-defi.md) | `submit_playlist_v2` et `challengeId` optionnel ; `submit_playlist` garde son contrat | 05/12/2026 |

## Décisions du porteur

| Réf. | Décision | Date |
|---|---|---|
| DEF-1 | Plan technique des défis quotidiens validé ; travail depuis `origin/main` | 05/12/2026 |
| DEF-2 | Sans défi actif, une participation reste acceptée si la campagne est ouverte (`challenge_id` null) | 05/12/2026 |
| DEF-3 | Seuil de publication des classements d'un défi identique au global : 10 participations | 05/12/2026 |
| DEF-4 | Six maquettes basse fidélité (19 à 24) avant le développement de l'interface | 05/12/2026 |
| DEF-5 | Migrations et recette en préproduction (`hute-staging`) ; production (`tracklist`) seulement après revue, sauvegarde vérifiée et accord explicite du porteur | 05/12/2026 |
