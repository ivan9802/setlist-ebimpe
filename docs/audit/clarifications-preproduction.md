# Clarifications avant la production

Audit du 15/12/2026 sur `develop` (`f87a7ef`), demandé par le porteur (mission « Finalisation develop → main »). Il compare la demande au code, à la base, aux contrats et à la documentation, puis liste ce qu'il faut trancher avant d'écrire du code.

Méthode : lecture du dépôt (graphe graphify, migrations, Worker, pages), CI GitHub de `develop`, lectures publiques de la préproduction (`hute-staging`) et de la production (`tracklist`) sans aucune écriture. Rien n'a été modifié en base ni déployé.

## 1. État en une page

`develop` a 45 commits et 10 migrations d'avance sur `main` (défis, votes, duos, moteur configurable, carte casting, images rapatriées). La CI de `develop` passe : unitaires, pgTAP, E2E avec axe, budgets, secrets. La préproduction sert `f87a7ef` ; ses 92 images s'affichent. La production sert `cf4b23e`, contenu dans `main`.

Une bonne partie de la mission existe déjà. Les vrais manques sont quatre : la page de confirmation de set-list (aperçu PNG et résultats sur la page), les résultats et les autres défis sur la page de vote, des plafonds de composition au-delà de 20 titres et 5 guests, et les portraits de guests dans les défis. Le reste relève de l'exploitation : recette, tests de charge, sauvegarde, accord écrit.

## 2. Ce qui fonctionne déjà

| Demande de la mission | État | Où |
|---|---|---|
| Phase 2 : limites modifiables par l'admin | **En place, plafonnées à 20 titres et 5 guests.** L'admin règle 1 à 20 titres et 0 à 5 guests ; le catalogue renvoie `maxTracks` et `maxGuests` ; le compositeur, les compteurs et les messages suivent ; la base refuse au-delà (`HUTE_TRACKS_INVALID`, pgTAP 030). Une baisse ne touche pas les set-lists déjà déposées. | `campaign_settings`, `CampaignPage.tsx`, `limitsOf()`, `submit_playlist_v3` |
| Phase 3 : plusieurs défis actifs | **En place** : un défi actif par série, plusieurs séries en même temps (ADR-013). Votes indépendants, résultats par défi, cartes par défi. Admin : créer, programmer, publier, clôturer, annuler, résultats et chronologie, export CSV. | ADR-013, 017, 018 ; `admin_*_challenge` ; `ChallengeBuilder` |
| Phase 4 : après un vote | **En grande partie** : confirmation, rappel des choix, « Voter encore » (nouvelle participation, ADR-016), pseudo facultatif, aperçu du vrai PNG, partage natif, WhatsApp, téléchargement, copie du lien. | `VotePage.tsx`, `VoteShare.tsx` |
| Phase 4 : après une set-list | **En partie** : feuille de la set-list, code, partage (natif, WhatsApp, image, story, lien), « Recommencer une set-list », lien vers les résultats. | `ConfirmationPage.tsx`, `SetlistShare.tsx` |
| Phase 5 : cartes de défis | **En place** : carte, story et carré ; question, pseudo, choix (6 puis « + N autres »), mention « plusieurs réponses », appel « Vote aussi », lien ; carte collective avec pourcentages, nombre de participations, date de calcul, seuil (ADR-019, 020). | `VoteCard.tsx` |
| Phase 5 : photos de guests | **Dans le compositeur** (photo, sinon monogramme). **Pas dans les défis** : monogrammes dans les options de vote et sur toutes les cartes (DEF-9, ADR-020). | `GuestCard.tsx`, `VoteOptions.tsx` |
| Carte casting sans set-list | En place (`/casting`, DEF-28). | `CastingPage.tsx` |
| Sécurité de base | `npm audit` : 0 vulnérabilité. En-têtes de la préproduction : HSTS, CSP, nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP. Envoi vide, sans jeton Turnstile, refusé (403). Aucun `Access-Control-Allow-Origin` pour une origine étrangère. Admin protégée par TOTP et `is_admin()`, actions journalisées. | `worker/`, revue `docs/recette/revue-securite.md` |

## 3. Ce qui manque ou reste partiel

| # | Manque | Gravité | Charge |
|---|---|---|---|
| M1 | Confirmation de set-list : la carte montrée est la feuille HTML, pas le PNG qui sera partagé ; les résultats sont derrière un lien ; le bouton s'appelle « Recommencer une set-list » au lieu de « COMPOSER UNE NOUVELLE SET-LIST ». | Majeur (demande prioritaire) | Moyen |
| M2 | Page de vote : les résultats du défi ne sont pas sur la page (lien « Résultats ») ; l'ordre diffère de la demande ; un défi clos affiche une phrase sans proposer les autres défis actifs. | Majeur | Petit à moyen |
| M3 | Plafonds de 20 titres et 5 guests figés à huit endroits : contraintes `campaign_settings` et `playlists`, schémas Zod, brouillon local, export CSV (20 et 5 colonnes), mise en page de la carte (2 colonnes pour 20 titres) et de la story casting (5 lignes). | Selon décision D1 | Moyen à gros |
| M4 | Portraits de guests absents des défis (options, confirmation, cartes). | Selon décision D2 | Moyen |
| M5 | Pas de QR code sur les cartes (seulement l'adresse courte). | Selon décision D3 | Petit |
| M6 | Minimum de titres non réglable (`MIN_TRACKS = 1` en dur). | Mineur, aucune règle ne le demande | Petit |

## 4. Anomalies et incohérences relevées

- **Sauvegarde de production irrégulière** : programmée toutes les 6 heures, dernière réussite le 14/12 à 14 h 15. Plusieurs passages manquent. À comprendre avant la release, qui applique 10 migrations.
- **Recette des défis vide** : aucune des 27 lignes ni des 6 conditions « Avant la production » de `docs/procedures/recette-defis.md` n'est cochée.
- **Tests de charge jamais lancés** (k6, sprint 5 des votes et du moteur) : les objectifs p95 de 500 ms en lecture et 1 s en vote ne sont pas mesurés.
- **Catalogue de production incomplet** : 0 guest, 4 titres sans pochette (« Ça mousse », « Dohi Tala », « C'est pas un jeu », « BEDO ») ; `pochettes.sql` reste à exécuter après la release.
- **Préproduction** : 20 guests sur 57 sans portrait (monogramme, comportement prévu).
- **Tâches ouvertes de `TASKS.md`** : test 090 (pg-safeupdate) sauté sur le banc local, E2E WebKit absents, partage natif jamais vérifié sur de vrais téléphones, décision ANO-02 (quota du Worker) en attente, état des migrations de `hute-staging` non vérifiable par un outil.
- **Écart de vocabulaire** : la mission parle de « classement » ; le produit l'interdit pour les personnes (pas de classement individuel) mais l'admet pour les titres et guests (`/resultats`). Rien à corriger, à garder en tête dans les textes.

## 5. Décisions

**Tranchées par le porteur le 15/12/2026** : D1 → 30 titres et 10 guests, réglables dans l'admin (DEF-29) ; D2 → option A (DEF-30) ; D3 → option A (DEF-31) ; D4 → option A (DEF-32). Les options ci-dessous restent pour mémoire.

Chaque décision porte une recommandation. Aucune règle métier n'a été inventée : sans réponse, le comportement actuel reste.

### D1. Plafonds de composition

La limite est déjà réglable de 1 à 20 titres et de 0 à 5 guests. La mission demande de pouvoir dépasser 20.

- **Option A, garder les plafonds de 20 et 5 (recommandée).** Rien à migrer. La carte et la story restent lisibles. L'admin peut toujours baisser.
- **Option B, relever à 30 titres et 8 guests.** Migration « étendre » (contraintes assouplies, rien de cassé), Zod, brouillon, export CSV, carte qui affiche 20 titres puis « + N autres », story casting en 8 lignes plus serrées, pgTAP et E2E. Une set-list de 30 titres dépasse la durée réaliste d'un concert.
- **Option C, autres valeurs** à préciser, mêmes travaux que B.

### D2. Portraits de guests dans les défis

UC-14, DEF-9 et ADR-020 imposent les monogrammes sur les images partagées. L'application montre déjà des photos dans le compositeur.

- **Option A, portraits dans l'application seulement (recommandée).** Options de vote et confirmation avec la photo autorisée du catalogue, monogramme sinon ; les PNG partagés restent en monogrammes. Pas de changement de règle.
- **Option B, portraits aussi sur les cartes partagées.** Remplace DEF-9 (nouvel ADR). L'image circule hors du site : l'accord de chaque ayant droit doit couvrir cette diffusion, et un retrait (procédure `retrait.md`) ne rappelle pas les images déjà partagées. Rendu PNG plus lourd et plus lent sur Android d'entrée de gamme.
- **Option C, aucun portrait dans les défis** (état actuel).

### D3. QR code sur les cartes

- **Option A, pas de QR code (recommandée).** L'adresse courte est déjà sur la carte ; sur un téléphone, on ne scanne pas l'écran qu'on regarde.
- **Option B, QR code** vers le défi : une dépendance de génération (quelques Ko dans le module des cartes, hors chargement initial) et de la place prise sur la carte.

### D4. Ordre de la page après une set-list

La mission demande : carte PNG, actions de partage, résultats collectifs, puis « COMPOSER UNE NOUVELLE SET-LIST ». Une question reste : la feuille HTML actuelle (lisible, accessible au lecteur d'écran) disparaît-elle au profit du seul aperçu PNG ?

- **Option A, aperçu PNG en tête, feuille gardée en dessous et repliée (recommandée).** Le texte reste accessible ; l'image montrée est exactement celle partagée.
- **Option B, aperçu PNG seul**, avec un texte alternatif qui liste les titres.

### Points qui ne demandent pas de décision

- Plusieurs défis simultanés : déjà possible, une série par type (ADR-013). La mission demande de ne pas revenir à une exclusion globale : c'est le cas.
- « Voter encore » sur un défi clos : afficher que le défi est terminé et proposer les défis actifs. Simple ajout d'interface.
- Minimum de titres réglable (M6) : non traité sans règle métier.

## 6. Migrations éventuelles

Aucune pour M1, M2 et M4 (option A), ni pour D3. Une seule si D1 vaut B ou C : assouplissement des contraintes `campaign_settings.max_tracks`, `max_guests`, `playlists.track_ids` et `guest_ids` (étendre seulement ; les données existantes restent valides). Elle passerait d'abord par `hute-staging`.

## 7. Recommandations avant la production

1. Trancher D1 à D4, puis livrer M1 et M2 (et M3, M4 selon les réponses) par PR vers `develop`, testées en préproduction.
2. Comprendre l'arrêt des sauvegardes, lancer une sauvegarde manuelle et tester une restauration (`restauration.md`).
3. Jouer la recette en préproduction (`recette-defis.md`), dont les vrais téléphones et les navigateurs de WhatsApp et Instagram.
4. Lancer k6 contre la préproduction (`test-de-charge.md`) et consigner les mesures.
5. Ouvrir la PR `develop` → `main` avec migrations, tests, risques et retour arrière ; la production attend l'accord écrit du porteur.
6. Après la release : `pochettes.sql`, import des guests, les 4 pochettes manquantes.
