# Recette avant la mise en production (develop → main)

|                   |                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Date**          | 15/12/2026                                                                                                              |
| **Version**       | `feat/audit-preproduction`, construite à partir de `develop` (`f87a7ef`) avec 6 commits : DEF-29, DEF-32, votes, DEF-30, sécurité, performance |
| **Données**       | Fictives (`npm run build:mock`) pour les tests de bout en bout ; base locale jetable pour pgTAP                           |
| **Règle**         | Seuls les tests réellement lancés sont cochés. Les cases vides restent à faire par le porteur.                          |

## 1. Tests automatisés lancés le 15/12

| Suite                                                    | Commande                                                 | Résultat                                                                                   |
| -------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Lint, format, types, unitaires, build, budgets, secrets | `npm run ci`                                             | ☑ 677 tests unitaires verts ; JS initial 101,1 Ko / 110 ; aucun secret dans `dist/`        |
| Base de données                                          | `~/.local/bin/hute-db-test "$PWD"`                       | ☑ 24 fichiers, 622 assertions vertes (dont `230_plafonds_composition`, 9)                  |
| Bout en bout (Pixel 7 et ordinateur)                     | `npm run build:mock && ~/.local/bin/hute-e2e`            | ☑ 227 verts, 0 échec ; 27 ignorés par conception (test réservé à un seul des deux profils) |
| Accessibilité                                            | axe dans les specs E2E (accueil, composition, votes, admin…) | ☑ aucune violation sérieuse ni critique                                                 |
| Performance                                              | `tests/e2e/performance.spec.ts`, ×3, local et préproduction | ☑ poids sous 210 Ko partout ; LCP au-dessus de 2,5 s sur 3 pages en préproduction (voir `docs/audit/performance-preproduction.md`) |
| Sécurité                                                 | analyse statique, `npm audit`, contrôles non intrusifs de la préproduction | ☑ aucune faille bloquante (voir `docs/audit/revue-securite-preproduction.md`) |

## 2. Évolutions de cette mission : ce qui est couvert

| Réf.   | Évolution                                                                 | Tests automatisés                                                                 |
| ------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| DEF-29 | Plafonds de 30 titres et 10 guests, réglables dans *Admin › Campagne*     | pgTAP 230 ; Worker `submit.test.ts` (corps maximal < 4 Ko) ; E2E `plafonds.spec.ts` (PNG 1080 × 1350 et 1080 × 1920) |
| DEF-32 | Après une set-list : aperçu de la carte, partage, résultats, « COMPOSER UNE NOUVELLE SET-LIST » | `confirmation.test.tsx` ; E2E `share.spec.ts`                                     |
| 4B     | Après un vote : carte, pseudo facultatif, partage, résultats, « VOTER ENCORE » ; autres défis si le vote est clos | `vote-page.test.tsx` (ordre des blocs, défi clos) ; E2E `votes.spec.ts`          |
| DEF-30 | Portraits autorisés dans les options de vote et la confirmation, monogramme en secours, rien sur les PNG | `vote-page.test.tsx` (image absente, image en erreur, PNG sans image)             |

## 3. Recette manuelle en préproduction (après fusion dans `develop`)

À faire sur `hute-staging`, avec un vrai téléphone Android en 4G et un ordinateur (Chromium et Firefox ou Safari).

| #  | Vérification                                                                                                     | Fait |
| -- | ---------------------------------------------------------------------------------------------------------------- | ---- |
| R1 | *Admin › Campagne* : passer à 30 titres et 10 guests, enregistrer, voir la ligne dans le journal                 | ☐    |
| R2 | Composer 30 titres et 10 guests, envoyer, télécharger la carte et la story : tout est lisible                   | ☐    |
| R3 | Confirmation : l'aperçu correspond au PNG partagé ; partage WhatsApp ; « COMPOSER UNE NOUVELLE SET-LIST » repart d'une composition vide | ☐ |
| R4 | Vote : la carte apparaît tout de suite ; le pseudo la met à jour ; les résultats se rafraîchissent ; « VOTER ENCORE » crée une deuxième participation (*Admin › Participations*) | ☐ |
| R5 | Vote terminé pendant la visite : le message de fin et les autres défis en cours s'affichent                     | ☐    |
| R6 | Duel de guests : portrait pour les guests qui en ont un, monogramme pour les autres ; la carte partagée n'a que des monogrammes | ☐ |
| R7 | Remettre les plafonds à leur valeur de lancement, décidée par le porteur                                         | ☐    |
| R8 | Lignes de `docs/procedures/recette-defis.md` (27, aucune cochée à ce jour)                                       | ☐    |
| R9 | Répétition du retour arrière (`docs/procedures/rollback.md`, §4)                                                 | ☐    |
| R10 | Test de restauration d'une sauvegarde (`docs/procedures/restauration.md`)                                       | ☐    |

## 4. Non fait dans cette mission

- Test de charge k6 : il demande l'accord du porteur et doit viser la préproduction seulement.
- Mesure de l'INP et tests sur de vrais appareils.
- Aucun contrôle ni aucune écriture en production.
