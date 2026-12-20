# Décisions

Index des décisions du projet. Le détail de chaque décision d'architecture est dans `docs/adr/` (format contexte, décision, conséquences). Une décision remplacée n'est pas supprimée.

## Décisions d'architecture

Voir [`docs/adr/README.md`](docs/adr/README.md) pour ADR-001 à ADR-009 (socle de la plateforme).

| ADR | Décision | Date |
|---|---|---|
| [010](docs/adr/010-defis-quotidiens.md) | Défis quotidiens : table `challenges`, état stocké (`draft`, `scheduled`, `cancelled`) et état calculé (`active`, `completed`), chevauchement interdit par une contrainte d'exclusion | 05/12/2026 |
| [011](docs/adr/011-soumission-v2-defi.md) | `submit_playlist_v2` et `challengeId` optionnel ; `submit_playlist` garde son contrat | 05/12/2026 |
| [012](docs/adr/012-duo-reve.md) | Duo rêvé : un titre par guest choisi, `submit_playlist_v3`, `duo_stats` (interface retirée le 07/12/2026, DEF-10) | 06/12/2026 |
| [013](docs/adr/013-defis-simultanes-series.md) | Défis simultanés : un seul actif par série (`kind`, `series_key`, exclusion par série avec `btree_gist`) ; `get_challenges` gagne `active` | 07/12/2026 |
| [014](docs/adr/014-votes-independants.md) | Votes indépendants des set-lists : `challenge_options`, `challenge_responses`, compteurs dans `refresh_stats`, seuil de 10 | 07/12/2026 |
| [015](docs/adr/015-types-defis-cartes.md) | Types `setlist`, `guest_duel`, `entrance_song` ; options verrouillées à la publication ; quatre modèles de carte | 07/12/2026 |
| [016](docs/adr/016-participations-repetees.md) | Votes répétés : idempotence par défi, aucune unicité par personne, Turnstile et `VOTE_LIMITER` | 07/12/2026 |
| [017](docs/adr/017-moteur-defis-configurables.md) | Moteur de défis configurables : type `poll`, source (`tracks`, `guests`), minimum et maximum de choix ; remplace ADR-015 §1 et §2 | 10/12/2026 |
| [018](docs/adr/018-participations-plusieurs-choix.md) | Participations à plusieurs choix : `challenge_response_items`, `submit_challenge_response_v2`, ancien contrat gardé | 10/12/2026 |
| [019](docs/adr/019-resultats-rapides.md) | Résultats des votes : compteurs tenus dans la transaction du vote, cache de 5 s ; remplace DEF-14 | 10/12/2026 |
| [020](docs/adr/020-cartes-defis-generiques.md) | Cartes génériques des défis, format carré ; remplace ADR-015 §4 et DEF-13 | 10/12/2026 |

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
| DEF-11 | Évolution des défis sur `feat/defis-votes`, empilée sur `feat/retrait-duo-aller-a` (PR distincte vers `develop`) ; `develop` local avancé sur `origin/develop` | 07/12/2026 |
| DEF-12 | Une série par type de défi par défaut, modifiable par l'admin pour les votes ; la série `setlist` est unique (ADR-013) | 07/12/2026 |
| DEF-13 | Pas de format carré 1080 × 1080 : carte 1080 × 1350 et story 1080 × 1920 seulement | 07/12/2026 |
| DEF-14 | Résultats des votes : jusqu'à 90 s de retard affiché (calcul chaque minute, cache 30 s), `computedAt` visible | 07/12/2026 |
| DEF-15 | Votes : Turnstile à chaque participation, `VOTE_LIMITER` à 30 par minute et par adresse IP (ADR-016) | 07/12/2026 |
| DEF-16 | Maquettes basse fidélité des écrans de vote et du constructeur admin avant le sprint 2 des votes | 07/12/2026 |
| DEF-17 | Moteur de défis configurables : type `poll` (ADR-017), qui remplace « pas de moteur générique » (ADR-015). Audit `docs/audit/evolution-moteur-defis.md`, décision D1 | 10/12/2026 |
| DEF-18 | Résultats des votes (ADR-019) : 15 s de retard au plus (compteurs tenus à chaque vote, cache de 5 s, relecture de 10 s), remplace DEF-14 ; pourcentage = part des participations qui ont choisi l'option, la somme dépasse 100 en choix multiple (D2, D6) | 10/12/2026 |
| DEF-19 | `guest_duel` et `entrance_song` restent lus mais ne se créent plus ; un duel devient une question guests à choix unique (D3) | 10/12/2026 |
| DEF-20 | Format carré 1 080 × 1 080 ajouté aux cartes (ADR-020), remplace DEF-13 (D4) | 10/12/2026 |
| DEF-21 | Jusqu'à 60 options par question (57 guests au catalogue) (D5) | 10/12/2026 |
| DEF-22 | Pas de visuel propre à un défi en V1 (UC-14) (D7) | 10/12/2026 |
| DEF-23 | Travail sur `feat/moteur-defis`, créée depuis `origin/develop` (D9) | 10/12/2026 |
| DEF-24 | Maquettes courtes du constructeur et du choix multiple avant le sprint 2 du moteur (D10) | 10/12/2026 |
| DEF-25 | Bornes de sélection vérifiées par la base seulement ; le Worker vérifie la forme et les doublons (ADR-018, D8) | 10/12/2026 |
| DEF-27 | Pseudo facultatif sur la carte personnelle d'un vote, saisi après la confirmation, gardé dans la page seulement : ni envoyé, ni enregistré, ni relié à une participation (ADR-020 §6) | 11/12/2026 |
| DEF-26 | `VOTE_LIMITER` porté de 30 à 300 par minute et par adresse IP (ANO-03, CGNAT au stade) ; remplace la limite de DEF-15 | 11/12/2026 |
| DEF-28 | Page `/casting` : guests et pseudo sans set-list, pour la story « Mon casting ». Tout reste sur le téléphone (rien d'envoyé ni compté) ; pseudo vérifié sur son format seulement, les termes interdits restant réservés à la base (ADR-006). Complète DEF-27, qui demande une question des Ultras ouverte | 14/12/2026 |
| DEF-29 | Plafonds de composition relevés à 30 titres et 10 guests ; l'admin règle la limite de la campagne entre 1 et 30 titres, 0 et 10 guests, sans toucher au code. Les set-lists déjà déposées restent valides (D1 de `docs/audit/clarifications-preproduction.md`) | 15/12/2026 |
| DEF-30 | Portraits autorisés des guests affichés dans les défis, dans l'application seulement (options de vote, confirmation) ; les images partagées gardent les monogrammes (DEF-9, ADR-020 inchangés) (D2) | 15/12/2026 |
| DEF-31 | Pas de QR code sur les cartes : l'adresse courte suffit (D3) | 15/12/2026 |
| DEF-32 | Confirmation d'une set-list : aperçu du PNG partagé en tête, feuille de la set-list gardée en dessous, repliée (D4) | 15/12/2026 |
| DEF-33 | Cartes partagées : tous les titres choisis apparaissent, sans « + N autres » ni titre coupé ; la carte se resserre selon le nombre de titres, et reste conçue pour 40 titres alors que le plafond reste à 30 (DEF-29) | 15/12/2026 |
| DEF-34 | Portraits des guests sur les PNG des défis, seulement s'ils sont validés par l'admin (source et date de validation enregistrées) ; sinon le monogramme. Révise DEF-9, DEF-30, ADR-015 et ADR-020 sur ce point. La story « Mon casting » reste sans portrait | 15/12/2026 |
| DEF-35 | Artistes en featuring et HIMRA : inventaire et statut « photo absente » seulement, sans table d'artistes | 15/12/2026 |
| DEF-36 | Casting sans set-list (`/casting`) compté : table `castings` à part (guests dans l'ordre, clé d'idempotence, aucun pseudo ni donnée personnelle), écriture par le Worker (`POST /api/casting`, Turnstile action « casting », limite des set-lists) puis `submit_casting`. Le top guests additionne set-lists et castings, pourcentage sur set-lists + castings, visible dès 10 participations ; titres, ouvertures, duos et compteur de set-lists inchangés. Remplace DEF-28 sur le comptage | 16/12/2026 |
| DEF-36 | Nouvelles sorties de HIMRA : recherche sur des sources officielles, puis proposition d'un CSV au format d'import, marqué « à confirmer ». L'import reste fait par le porteur | 15/12/2026 |
| DEF-37 | Offre gratuite conservée (Workers et Supabase). Résultats d'un vote relus toutes les 30 s au lieu de 10 s (ANO-02) : 35 s de retard au plus, au lieu de 15 s (DEF-18). Surveillance des quotas par GitHub Actions, alertes en issues GitHub ; tests de charge refusés pendant les périodes de pic (`docs/finops/`) | 17/12/2026 |
