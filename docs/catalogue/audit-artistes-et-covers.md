# Audit des artistes, des titres et des pochettes

Date : 15/12/2026. Lecture seule : catalogues publics (`GET /api/catalog`) de la préproduction et de la production, comme un visiteur, et page artiste Apple Music. Aucune donnée n'a été écrite, ni en préproduction ni en production.

Fichiers joints :

- `inventaire-artistes.csv` : un artiste par ligne (guests de préproduction, artistes en featuring, HIMRA), avec photo, URL, statut de validation et source.
- `inventaire-titres.csv` : les 202 titres de production, avec projet, pochette, nombre de titres qui partagent la pochette, présence en préproduction.
- `titres-a-confirmer.csv` : propositions au format d'import de l'admin (`docs/modele-import-catalogue.csv`), toutes inactives (`actif = non`). Le porteur vérifie puis importe lui-même (DEF-36).

## 1. Données vérifiées

### Artistes

| | Nombre | Détail |
|---|---|---|
| Guests (préproduction) | 57 | 37 avec portrait, 20 en monogramme |
| Guests (production) | 0 | la table est vide : à remplir avant le 26/12 |
| Portraits validés pour les images partagées | 0 | colonne créée par DEF-34 ; chaque portrait est à valider dans *Admin › Guests*, avec sa source |
| Artistes en featuring sans fiche guest | 39 | inventaire seulement, statut « photo absente » (DEF-35) |
| HIMRA | 1 | aucun portrait, et aucun n'est prévu (UC-14) |

Les 37 portraits sont des fichiers WebP du dépôt (`public/images/guests/`), carrés, de 400 px au moins. Les 156 URL d'images du catalogue répondent toutes `200 image/*`.

Guests sans portrait (monogramme sur les cartes) : SLAI, AsapJo, Suspect 95, 3xdavs & JR, Izi Life, OZAKI & Blitza, DMC SOUTH, LEVELSANTANA, Ninho (avec No Pain No Gain), Kodes, Liim's, Dehmo & Hache-P, døpelym, Saamou, Jeune Morty, KAGE & Lamoula$, Booskap, Zlatan & BabyDaiz, Kwaku DMC, Reggie, O'Kenneth & Beeztrap KOTM, Joe Young.

La **source** de chaque portrait (qui l'a fourni, avec quelle autorisation) n'est consignée nulle part dans le dépôt : la colonne `source` de l'inventaire reste « à renseigner ». Sans source, l'admin refuse la validation : c'est voulu.

### Titres et pochettes (production)

| | Production | Préproduction |
|---|---|---|
| Projets | 9 (aucun n'a de pochette propre) | 9 |
| Titres | 202 | 189 |
| Titres sans pochette | 4 | 0 |
| Pochettes distinctes | 64 | — |
| Doublons de titre | 0 | 0 |
| Type ou année manquants | 0 | 0 |

Titres sans pochette : « Ça mousse », « Dohi Tala », « C'est pas un jeu », « BEDO ».

Titres présents en production et absents de la préproduction (13) : Assaut, Birdman & Weezy, GNAGAMI, DÉCALÉ TRAP, Legend, FO, WAWA, Ça mousse, ANYTHING, Dohi Tala, Coupé Décalé, C'est pas un jeu, BEDO. Pour les titres communs, les métadonnées sont identiques.

Une pochette d'album est partagée par tous les titres de l'album, jusqu'à 25 fois. Ce n'est pas une erreur.

### Confrontation avec Apple Music

Source : [page artiste Himra sur Apple Music](https://music.apple.com/ci/artist/himra/1197313464), consultée le 15/12/2026.

Déjà au catalogue de production, titre et année concordants : C'EST PAS UN JEU (single du 4/12/2026), Youporn, Armageddon, WAWA, Kehou Drill #1, FREESTYLE DRILL IVOIRE #7, les titres de SORRY I'M BAD (2026) et NOSTALGIE (2025).

## 2. Données à confirmer

Aucune de ces lignes n'a été modifiée. Chacune demande une vérification par le porteur, de préférence auprès de l'équipe de l'artiste.

| Sujet | Constat | Proposition |
|---|---|---|
| « Tranchées » | single 2026 sur Apple Music, absent du catalogue | ligne inactive dans `titres-a-confirmer.csv` ; type, featuring, durée et pochette à confirmer |
| « C'est pas un jeu » | featuring « mauvais djo » en production ; Apple Music n'affiche aucun featuring dans le titre du single | confirmer le featuring |
| « Legend » (2026, feat. La Fouine) | Apple Music montre un clip « Légendes » daté de 2025 | vérifier s'il s'agit du même titre |
| « Ça mousse », « Dohi Tala », « BEDO » | absents de la page Apple Music de HIMRA, sans pochette | confirmer l'existence, l'intitulé exact et la pochette (participation sur le projet d'un autre artiste ?) |
| « Birdman & Weezy » | Apple Music l'affiche comme « BIRDMAN & WEEZY (feat. Himra) », sur NOUCHI TRAP VOL 1 (2026) : HIMRA y est invité | confirmer qu'il a sa place dans le catalogue des titres de HIMRA |
| Noms de projets | Apple Music : « DACHIBA KOUMGBA TCHAIBA : DALSHIM », « JEUNE & RICHE (DELUXE) » | garder les noms courts ou les aligner |
| Omega (2018), Brutal (2019) | absents de la section « Albums » d'Apple Music | aucune action : la page peut ne pas tout lister |

Les dates de certification de « NUMBER ONE » (single d'or SNEP) diffèrent selon les articles de presse. Le catalogue ne les utilise pas.

## 3. Visuels à fournir

1. **Portraits de guests** : les 20 guests en monogramme listés plus haut, puis une source pour chacun des 37 portraits existants, afin de pouvoir les valider (DEF-34).
2. **Pochettes** : « Ça mousse », « Dohi Tala », « C'est pas un jeu », « BEDO », et « Tranchées » s'il est ajouté.
3. **Guests de production** : la table est vide. L'import de la préproduction vers la production suit la procédure de mise en production (sauvegarde, revue, accord écrit).

Format attendu : WebP carré, 400 px au moins pour un portrait et 600 px au moins pour une pochette, 100 Ko au plus. Aucune image n'est inventée ni générée : tant qu'un visuel manque, la carte affiche un monogramme et l'application la pochette par défaut.

## 4. Rien n'a été fait sur

- les données de production (aucune écriture) ;
- les portraits d'artistes en featuring et de HIMRA (DEF-35, UC-14) ;
- l'import des propositions : c'est au porteur de le lancer après vérification.
