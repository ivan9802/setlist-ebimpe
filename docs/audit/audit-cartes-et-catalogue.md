# Audit des cartes partageables et du catalogue visuel

Date : 15/12/2026. Branche : `feat/cartes-catalogue`, construite à partir de `develop` (`85d1110`, après la PR #65).
Données lues : catalogues publics de la préproduction et de la production (`GET /api/catalog`, comme un visiteur) et images du dépôt. Rien n'a été écrit.

## 1. Moteur des cartes

| Élément | Fichier | Rôle |
|---|---|---|
| Carte de set-list 1080 × 1350, story 1080 × 1920 | `src/features/share/ShareCard.tsx` | 100 % typographique ; 1 colonne jusqu'à 10 titres, 2 colonnes au-delà |
| Story « Mon casting » | idem (`CastingStoryCard`) | Monogrammes, 10 guests au plus |
| Cartes de vote : personnelle ou collective, en carte, story et carré 1080 × 1080 | `src/features/votes/VoteCard.tsx` | Modèle générique (ADR-020) pour les trois types de vote |
| Export PNG | `src/features/share/renderPng.ts` | `html-to-image` dans le navigateur, chargé à la demande |
| Partage et téléchargement | `src/features/share/useImageShare.ts` | Partage natif avec le fichier PNG, téléchargement en secours, aperçu (`CardPreview`) |

Ce qui fonctionne : rendu dans le navigateur à la taille réelle, sans serveur ; polices auto-hébergées ; trois formats pour les votes ; aperçu identique au PNG partagé ; aucune donnée privée sur les images (pseudo public et lien court seulement).

## 2. Troncatures relevées

| # | Carte | Troncature | Conséquence |
|---|---|---|---|
| T1 | Set-list | Au-delà de 20 titres : « + N autres titres » (DEF-29) | **Des titres choisis manquent** sur l'image |
| T2 | Set-list | Titre et « feat. » sur une ligne (`truncate`) | Un titre long ou un featuring long est coupé par « … » |
| T3 | Set-list | Guests sur 2 ou 3 lignes au plus (`line-clamp`) | 10 noms longs peuvent être coupés |
| T4 | Set-list | Titre du défi sur une ligne | Coupé s'il est long |
| T5 | Vote, carte personnelle | 6 choix au plus, puis « et N autres » | Un vote à choix multiples peut perdre des réponses |
| T6 | Vote | Question sur une ligne (`truncate`), et seulement pour une question des Ultras | La consigne d'un duel ou d'une chanson d'entrée n'apparaît pas |
| T7 | Vote, duel | Seulement « contre X » sous le choix | Les deux options ne sont pas présentées à égalité ; pas de « VS » |
| T8 | Vote | Pas de nom de campagne distinct, pas de période du défi | Contexte incomplet pour qui ne voit que l'image |

Formats : la set-list n'a **pas** de version carrée ; seuls les votes en ont une. Avec 30 titres, un carré de 1080 px rendrait les titres illisibles. Je propose de garder la carte et la story pour la set-list.

## 3. Types de défis réellement disponibles

`guest_duel` (2 guests), `entrance_song` (jusqu'à 20 titres, 1 choix) et `poll` (2 à 60 options, guests ou titres, 1 à 60 choix). Il n'existe ni réponse libre ni classement ordonné dans le moteur. Ces variantes de cartes n'ont donc aucune donnée à afficher, et je ne les invente pas.

## 4. Catalogue (préproduction et production)

| | Préproduction | Production |
|---|---|---|
| Projets | 9 (aucun n'a de `cover_url`) | 9 (aucun n'a de `cover_url`) |
| Titres | 189 | **202** (13 titres absents de la préproduction) |
| Titres sans cover | 0 | **4** : « Ça mousse », « Dohi Tala », « C'est pas un jeu », « BEDO » |
| Covers distinctes | — | 64 ; une cover d'album sert tous ses titres (25 au plus) |
| Guests | 57, dont **20 sans portrait** | **0** (pas encore importés) |
| Doublons (titre ou guest) | 0 | 0 |
| Métadonnées | Type et année renseignés partout | Identiques à la préproduction pour les titres communs |
| Images inaccessibles | 0 sur 156 adresses testées (200, `image/*`) | |
| Fichiers du dépôt | 101 WebP carrés : guests de 400 px au moins, covers de 600 px au moins, 98 Ko au plus | |

Titres présents en production seulement : Assaut, Birdman & Weezy, GNAGAMI, DÉCALÉ TRAP, Legend, FO, WAWA, Ça mousse, ANYTHING, Dohi Tala, Coupé Décalé, C'est pas un jeu, BEDO.

Artistes en featuring : 87 noms distincts en production, saisis en texte libre (`featured_artists`). **Il n'existe pas de table d'artistes** : pas d'identifiant ni de photo possible sans nouvelle migration. HIMRA n'a pas non plus de portrait dans le catalogue.

Gestion des visuels : l'admin saisit une URL de portrait (*Admin › Guests*) ou de cover (*Admin › Catalogue*). Il n'existe ni aperçu, ni téléversement, ni statut de validation, ni source enregistrée. UC-14 demande un « visuel autorisé », mais rien n'en garde la trace.

## 5. Décisions à prendre (aucune règle inventée)

1. **Portraits sur les PNG des défis.** DEF-9, ADR-015 et ADR-020 l'interdisent pour l'instant, et DEF-30 (15/12) l'a confirmé. La mission le demande.
2. **Plafond de 40 titres.** Il est aujourd'hui de 30 (DEF-29). La carte peut être conçue pour 40 sans changer ce plafond.
3. **Photos des artistes en featuring.** Elles demandent une table `artists`, une correspondance avec les titres et une gestion dans l'admin.
4. **Nouvelles sorties de HIMRA.** Une recherche en ligne peut proposer des titres ; leur import en production reste une écriture de données soumise à l'accord du porteur.

## Résultat (15/12/2026)

| Troncature | Correction |
|---|---|
| T1 à T3 | tous les titres et tous les guests sont écrits ; le texte passe à la ligne et se resserre (16 px au moins) ; au-delà de 30 titres, carte 1080 × 1920 (DEF-33) |
| T4 | titre du défi ajusté à la largeur, jamais coupé |
| T5 | jusqu'à 6 options, toutes présentées et « Mon choix » marqué ; au-delà, tous les choix de l'Ultra, avec « parmi N propositions » |
| T6 | question complète, pour tous les types de défis |
| T7 | duel : les deux guests face à face, « VS », mon choix encadré et badgé ; portrait seulement s'il est validé (DEF-34), monogramme sinon |
| T8 | campagne, type de défi et période en tête de carte ; appel « Et toi, tu choisis qui ? » ou « quoi ? » |

Les résultats collectifs gardent leur propre carte, sans pseudo ni badge.

### Exemples PNG

Les exemples ne sont pas versionnés (environ 8 Mo). Pour les régénérer :

```bash
npm run build:mock
CARTES_OUT=/chemin/vers/exemples ~/.local/bin/hute-e2e tests/e2e/cartes.spec.ts
```

On obtient 13 cartes : set-lists de 10, 20, 21, 30 (carte et story) et 40 titres ; duel en carte, story et carré ; duel sans portrait ; chanson d'entrée ; question à plusieurs guests ; question longue à 20 propositions. Elles sont aussi visibles une par une sur `/__cartes?carte=<id>` dans le build de démonstration (absent du build de production).

### Partage

Le téléchargement et le partage natif sont couverts par les tests E2E (`share.spec.ts`, `votes.spec.ts`). L'envoi réel vers WhatsApp, Facebook, Instagram et X dépend du téléphone et du compte : il fait partie de la recette manuelle en préproduction (`docs/procedures/`).
