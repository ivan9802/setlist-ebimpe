# Refonte UX : deux participations indépendantes (set-list, guests)

Branche `feat/refonte-ux-deux-parcours`, 16/12/2026. Audit fait sur la préproduction (lecture seule, aucune écriture), modifications vérifiées sur la version de test (`build:mock`).

## 1. Ce que le backend permet réellement

| Participation | Enregistrée ? | Règle |
|---|---|---|
| Set-list sans guest | oui | `trackIds` de 1 à `maxTracks` ; l'étape Guests se passe (DEF-6) |
| Guests sans set-list (`/casting`) | **non** | DEF-28 : la carte se fait sur le téléphone, rien n'est envoyé ni compté |
| Vote d'un défi | oui | ADR-014 à 019 |

Le contrat d'écriture (`shared/schemas.ts`) exige au moins un titre (`MIN_TRACKS = 1`). Un « casting enregistré » demanderait une nouvelle migration, une fonction SQL, une route Worker (avec Turnstile, limitation de débit, idempotence, termes interdits) et une décision qui remplace DEF-28. **Rien de cela n'a été fait** : c'est une décision du porteur. En attendant, les textes ne disent jamais « enregistré » pour le casting.

Les limites affichées viennent du catalogue : en préproduction `maxTracks = 30`, `maxGuests = 10` (la mission parlait de 20 titres : c'est la valeur par défaut, pas celle de la campagne).

## 2. Audit avant refonte (préproduction)

Captures et mesures : 6 pages × 8 tailles (320 × 640 à 1 440 × 900).

- Aucun défilement horizontal (0 sur 48 mesures), aucune cible tactile sous 44 px.
- Accueil : la set-list est le bouton principal ; les guests sont un bouton secondaire, puis une section en bas de page.
- `/casting` : pas de recherche ; 57 cartes à faire défiler avant le pseudo et le bouton ; pas de récapitulatif ; la confirmation ne montre pas la carte.
- Confirmation de set-list : aucune invitation vers les guests.
- Les cartes de guests vides sur les captures pleine page viennent du chargement différé des images, pas d'images manquantes (voir § 6).

## 3. Textes avant / après

| Endroit | Avant | Après |
|---|---|---|
| Titre d'accueil | EBIMPÉ SE PRÉPARE. | EBIMPÉ VA TREMBLER. |
| Sous-titre | LES ULTRA DÉCIDENT. | CE SOIR-LÀ, C'EST AUSSI TON SHOW. |
| Accroche (campagne ouverte) | Le 26 décembre, Ebimpé chante… | retirée : les deux blocs d'action la remplacent |
| Actions d'accueil | Composer ma set-list / Choisir juste mes guests | Je compose ma set-list (« Jusqu'à N titres. Dans ton ordre. ») / Je choisis mes guests (« Qui veux-tu voir monter sur scène ? ») |
| Rappel | À TOI DE COMPOSER. | À TOI DE JOUER. (deux boutons) |
| `/casting`, titre | Ma carte casting | QUI VEUX-TU VOIR SUR SCÈNE ? (surtitre « Ton casting rêvé ») |
| `/casting`, récapitulatif | — | TON CASTING EST PRÊT ? |
| `/casting`, bouton | Créer ma carte | Créer ma carte casting |
| `/casting`, carte | Ta carte est prête | TON CASTING EST PRÊT. |
| Confirmation set-list sans guest | — | Et tes guests ? · Choisir mes guests |
| Confirmation de vote | Vote enregistré | Ton choix est fait (+ « Composer ma set-list », « Choisir mes guests ») |

Gardés : « Ta set-list est sur scène. » (plus fort que « Ta set-list est prête »), « CHOISIS TES TITRES » (titre d'étape, il dit l'action), « La tribune ».

## 4. Ce qui a changé

- **Accueil** : deux blocs côte à côte, même taille, même poids (rouge pour la set-list, crème pour les guests), entièrement visibles sans défiler à 320 × 640 et 360 × 640. Ordre des sections : défi du jour, tribune, autres défis, ta set-list à partager, principe, casting, rappel. Titre ramené à 20,5vw pour que « TREMBLER. » tienne dès 320 px.
- **`/casting`** :
  1. choix : recherche sans accents (« beta » trouve « Bêta »), barre fixée en bas avec le compte, « Encore N choix » et « Voir mon casting » ;
  2. récapitulatif dans l'ordre de choix, avec portrait autorisé ou monogramme, bouton pour retirer, « Modifier mes choix », pseudo ;
  3. carte : aperçu du PNG 1 080 × 1 920, WhatsApp, partage natif, téléchargement, « Modifier mon casting », puis « Composer ma set-list » (facultatif) et « Retour à l'accueil ».
  Les guests choisis sont gardés sur le téléphone (`localStorage`) : aller composer sa set-list puis revenir ne les perd pas. Le pseudo n'est gardé nulle part.
- **Confirmation de set-list** : si la set-list n'a pas de guest, l'encadré « Et tes guests ? » propose `/casting`.
- **Confirmation de vote** : liens « Composer ma set-list » et « Choisir mes guests » (ce dernier seulement s'il y a des guests).
- Cartes : aucun nouveau moteur ; `CardPreview` accepte le format story. La story casting reste sans portrait (DEF-9, DEF-34).

## 5. Tests

| Commande | Résultat |
|---|---|
| `npm run ci` (lint, format, types, unitaires, build, budgets, secrets) | OK : 682 tests unitaires, JS initial 102,2 Ko / 110, aucun secret |
| `npm run build:mock && npm run test:e2e` (mobile et ordinateur, axe) | OK : 249 passés, 0 échec |
| `npm run db:test` (pgTAP) | OK : 25 fichiers, aucun échec (aucun changement SQL) |

Scénarios couverts en E2E :

1. set-list seule, sans guest : dépôt, confirmation (`casting.spec.ts`, `compose.spec.ts`) ;
2. guests seuls : accueil → `/casting`, recherche, récapitulatif, story PNG 1 080 × 1 920, aucune écriture (`casting.spec.ts`) ;
3. set-list puis guests : une seule écriture (la set-list), carte casting sans aucun titre (`casting.spec.ts`) ;
4. défi : vote, confirmation, carte, revote (`votes.spec.ts`).

## 6. Portraits des guests (préproduction)

57 guests : 37 portraits, 20 monogrammes. Les 37 chargent (`200`, WebP, 400 × 400 au moins, 42,4 Ko au plus). 0 portrait validé pour les images partagées (DEF-34). La liste nominative et les sources à renseigner sont dans `docs/catalogue/audit-artistes-et-covers.md` et `inventaire-artistes.csv`, toujours exacts. Aucune photo ajoutée : aucune source autorisée n'a été trouvée, et aucune image n'est inventée.

## 7. Reste à faire

- Décider si le casting seul doit être compté (§ 1).
- Sources des 37 portraits et portraits des 20 guests en monogramme, à valider dans l'admin.
- Recette manuelle sur téléphone (clavier, safe areas, partage natif réel).
- CA-NF-08 reste intermittent en local (page `/composer/morceaux` bloquée sur « Chargement… »), vert sur GitHub.
