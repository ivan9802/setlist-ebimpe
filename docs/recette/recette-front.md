# Cahier de recette du front (parcours fan)

| | |
|---|---|
| **Date** | 28 novembre 2026, mis à jour le 29 novembre 2026 (intégration du back) |
| **Périmètre** | Interface publique : accueil, composition (Morceaux, Guests, Récap), confirmation et carte, page partagée, résultats, pages légales, 404 |
| **Données** | Fictives (`npm run build:mock`). Depuis le 29/11, le Worker (`/api/submit`, `/t/:code`) et les fonctions SQL sont dans `develop`, mais ne tournent pas encore avec une vraie base : la préproduction n'est pas déployée |
| **Référence** | Critères d'acceptation du cadrage (§11.1 et §11.2) |
| **Auteur** | Adomon Roch N'CHO (front), avec Claude Code |

## 1. Synthèse

- **Automatisé :** 245 tests unitaires et 115 tests de bout en bout (Chromium, profils Pixel 7 et ordinateur), lancés en CI sur chaque PR.
- **Critères du parcours fan :** tous ceux qui relèvent du front sont vérifiés automatiquement, sauf ceux qui demandent un vrai téléphone ou le vrai serveur (voir §4).
- **Performance (Lighthouse mobile) :** 96 à 99 ; LCP de 2,0 à 2,5 s ; CLS de 0 à 0,06 ; 171 à 180 Ko transférés.
- **Accessibilité :** 100 sur Lighthouse et aucune violation axe sérieuse sur tous les écrans du fan ; parcours complet au clavier seul vérifié.
- **Sécurité :** 0 secret dans le bundle, 0 vulnérabilité dans les dépendances de production.
- **Intégration du back (29/11) :** `develop` réunit le front et le back (PR #9 à #12). Sur cette version : `npm run ci` vert (296 tests unitaires, dont ceux du Worker et la cohérence entre SQL et `shared/`) et 115 tests de bout en bout verts sur le build servi par le Worker. Le contrat est conforme : mêmes règles de validation, mêmes codes d'erreur, `featuredArtists` renvoyé.
- **Bloquants avant l'ouverture :** une préproduction déployée avec une vraie base, pour rejouer la recette avec le vrai serveur ; côté porteur, l'identité de l'éditeur et le catalogue ; les tests sur appareils réels (§5 et §6). Détail au §7.

## 2. Critères fonctionnels (cadrage §11.1)

Légende : **Auto** = vérifié par un test automatique ; **Manuel** = à vérifier sur appareil ; **Back** = relève du Worker ou de la base, testé par l'équipe back (tests SQL pgTAP dans `supabase/tests/`, tests du Worker dans `tests/worker/`) et à rejouer en préproduction ; **Admin** = interface d'administration (v1.1).

| Critère | Statut | Preuve |
|---|---|---|
| CA-01 Accueil visible sans défiler à 360 px | Auto | `tests/e2e/home.spec.ts` |
| CA-02 « eclate » trouve « Éclaté » | Auto | `tests/e2e/tracks.spec.ts`, `tests/unit/catalog-search.test.ts` |
| CA-03 21e titre refusé, raison écrite | Auto | `tests/e2e/tracks.spec.ts`, `tests/unit/tracks-step.test.tsx` |
| CA-04 Impossible de continuer avec une set-list vide | Auto | `tests/e2e/tracks.spec.ts`, `tests/unit/recap-step.test.tsx` |
| CA-05 Ordre réordonné au clavier = ordre déposé | Auto | `tests/e2e/recette.spec.ts` (corps de la requête vérifié) |
| CA-06 6e guest refusé | Auto | `tests/e2e/compose.spec.ts`, `tests/unit/guests-step.test.tsx` |
| CA-07 Participation sans guest acceptée | Auto (front) + Back | `tests/e2e/recette.spec.ts` ; serveur : `030_soumission.test.sql` |
| CA-08 Pseudo invalide refusé par le serveur | Back | `020_pseudo.test.sql`, `030_soumission.test.sql` ; règles partagées : `tests/unit/shared-nickname.test.ts` |
| CA-09 Pseudo déjà utilisé accepté | Back | `030_soumission.test.sql` ; le front ne bloque jamais un pseudo déjà vu |
| CA-10 Requête invalide refusée par le serveur | Back | `030_soumission.test.sql`, `tests/worker/submit.test.ts` ; schéma partagé : `tests/unit/shared-nickname.test.ts` |
| CA-11 Campagne close : refus et orientation vers les résultats | Auto (front) + Back | `tests/e2e/recette.spec.ts` (catalogue clos et refus du serveur) ; serveur : `030_soumission.test.sql` |
| CA-12 Double appui : une seule set-list | Auto (front) + Back | `tests/e2e/compose.spec.ts` (une seule requête) ; unicité en base : `030_soumission.test.sql`, `tests/worker/submit.test.ts` |
| CA-13 Coupure réseau puis « Réessayer » : un seul enregistrement, rien de perdu | Auto (front) + Back | `tests/e2e/recette.spec.ts` (rechargement compris, même clé) ; serveur : `030_soumission.test.sql`, `tests/worker/submit.test.ts` |
| CA-14 Carte PNG 1 080 × 1 350 lisible | Auto + Manuel | `tests/e2e/share.spec.ts` (vrai PNG décodé) ; Android de référence : §5 |
| CA-15 Aperçu WhatsApp avec le pseudo | Back + Manuel | Balises OG posées par le Worker : `tests/worker/playlist-og.test.ts` ; image `og-default.png` encore absente ; test réel : §5 |
| CA-16 Résultats identiques à un recalcul, moins de 2 min | Back | `040_statistiques.test.sql` ; front : relecture toutes les 60 s testée (`tests/unit/public-results.test.tsx`) |
| CA-17 Set-list exclue : plus disponible | Auto (front) + Back | `tests/e2e/public-results.spec.ts`, `tests/e2e/share.spec.ts` ; exclusion : `040_statistiques.test.sql` |
| CA-18 Données admin refusées sans TOTP | Back + Auto (front) | `010_droits.test.sql` ; interface : `tests/e2e/admin.spec.ts` (code TOTP exigé, compte sans droit refusé) |
| CA-19 Cellule « = » neutralisée dans l'export CSV | Auto | `tests/unit/admin-journal-export.test.ts`, `tests/e2e/admin.spec.ts` (fichier téléchargé et relu) |
| CA-20 Import CSV tout ou rien | Auto | `admin-import.test.ts` (une ligne invalide bloque tout, rien n'est écrit) ; `admin.spec.ts` « import CSV » (import bloqué puis réussi). À rejouer en préproduction avec le vrai catalogue |

## 3. Critères non fonctionnels (cadrage §11.2)

| Critère | Statut | Mesure ou preuve |
|---|---|---|
| CA-NF-01 Performance (LCP < 2,5 s, INP < 200 ms, CLS < 0,1) | Conforme | Voir §3.1. CLS mesuré aussi en CI : `tests/e2e/recette.spec.ts` |
| CA-NF-02 Poids de l'accueil ≤ 500 Ko | Conforme | 171 Ko transférés (Lighthouse) ; budgets en CI : chargement initial 95,5 Ko de JS compressé |
| CA-NF-03 Test de charge | Back | Préproduction |
| CA-NF-04 Accessibilité | Conforme | axe sur tous les écrans du fan ; parcours complet au clavier seul (`tests/e2e/recette.spec.ts`) ; Lighthouse 100 |
| CA-NF-05 Sécurité | Conforme (front) | `check-secrets` en CI ; `npm audit --omit=dev` : 0 vulnérabilité. 10 vulnérabilités modérées dans les outils de développement (typescript-eslint), aucune `high`. RLS : `010_droits.test.sql`. CSP pas encore posée (sprint 3.4, voir §7) |
| CA-NF-06 Données | Conforme (front) | Seul le pseudo part (schéma strict, champ inattendu refusé) ; Sentry sans donnée personnelle |
| CA-NF-07 Compatibilité | Manuel | Chromium seul en automatique ; matrice §5 |
| CA-NF-08 Responsive | Conforme | 12 pages × 7 largeurs (320 à 1 440 px), sans défilement horizontal (`tests/e2e/recette.spec.ts`) |
| CA-NF-09 Continuité | Back | Sauvegarde et rollback |
| CA-NF-10 Animations | Conforme | `prefers-reduced-motion` : aucune animation en cours (`tests/e2e/recette.spec.ts`) ; le partage répond dès l'arrivée |
| CA-NF-11 Juridique | Partiel | Pages en ligne ; **identité de l'éditeur, contact et dates à fournir** (en ambre) ; mention d'indépendance testée |
| CA-NF-12 Design | Manuel | Comparaison au pixel faite écran par écran ; validation du porteur à obtenir |

### 3.1. Lighthouse mobile (12.8.2, réseau simulé, build de production)

| Page | Performance | Accessibilité | Bonnes pratiques | LCP | TBT | CLS | Poids |
|---|---|---|---|---|---|---|---|
| Accueil | 99 | 100 | 100 | 2,0 s | 10 ms | 0 | 171 Ko |
| Morceaux | 96 | 100 | 100 | 2,5 s | 20 ms | 0,059 | 180 Ko |
| Résultats | 98 | 100 | 100 | 2,4 s | 40 ms | 0 | 177 Ko |
| Mentions légales | 97 | 100 | 100 | 2,4 s | 70 ms | 0 | 173 Ko |

- Mesures faites sans données réelles : les pages affichent leur état d'erreur de chargement. À refaire en préproduction.
- Le score SEO (54) est attendu avant l'ouverture : `noindex` volontaire dans `index.html`.
- Morceaux, ouvert directement par son adresse, est à la limite (2,5 s) : le script d'entrée puis celui de l'étape se chargent l'un après l'autre. Le fan y arrive en général depuis l'accueil, où l'entrée est déjà chargée.

## 4. Défauts trouvés pendant la recette, et corrigés

| Défaut | Correction |
|---|---|
| Page partagée : débordement horizontal de 16 px à 360 px (bouton « Partager » poussé hors de l'écran) | Boutons de la barre en taille compacte ; libellés qui passent à la ligne sous 360 px |
| Page partagée sur ordinateur : la page sautait à l'arrivée des données (CLS 0,33) | Même conteneur pendant le chargement et après |
| Résultats sur ordinateur : le pied de page sautait (CLS 0,18) | Écran de chargement et pages qui occupent la hauteur de l'écran |
| Barre de la page partagée : cibles tactiles de 44 px, sous le minimum de la DA (48 px) | Taille compacte portée à 48 px (revue de code) |
| Le budget de taille ne comptait pas les chunks préchargés par l'entrée | Le contrôle mesure tout le chargement initial |
| Deux tests instables (appui sur Tab avant le premier rendu, clic avant la fin d'une navigation) | Les tests attendent l'affichage, comme le ferait une personne |

## 5. Tests sur appareils réels (CA-NF-07, CA-14, CA-15)

À faire en préproduction, avec le vrai serveur. Chaque case est validée quand le scénario passe sans aide.

| Scénario | Android entrée de gamme (Chrome) | iPhone (Safari) | WhatsApp intégré (Android) | WhatsApp intégré (iOS) | Instagram intégré | Chrome, Firefox, Edge (ordinateur) |
|---|---|---|---|---|---|---|
| Parcours complet, de l'accueil à la confirmation | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Réordonner au doigt (glisser) et avec ↑ ↓ | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Fermer l'onglet en cours de route, revenir : brouillon intact | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Mode avion pendant le dépôt, puis « Réessayer » : une seule set-list | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| « Image » : la carte se télécharge, lisible, 1 080 × 1 350 | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| « Partager » (partage natif, avec l'image si proposé) | ☐ | ☐ | ☐ | ☐ | ☐ | — |
| « Lien » : le lien est copié | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Lien `/t/:code` collé dans WhatsApp : aperçu avec le pseudo (CA-15) | ☐ | ☐ | ☐ | ☐ | — | — |
| Police du téléphone agrandie (200 %) : rien n'est coupé | ☐ | ☐ | ☐ | ☐ | ☐ | — |
| Paysage : le tiroir de la set-list reste utilisable | ☐ | ☐ | ☐ | ☐ | ☐ | — |
| Lecteur d'écran (TalkBack, VoiceOver) : annonces des ajouts et déplacements | ☐ | ☐ | — | — | — | — |

Points à surveiller dans les navigateurs intégrés : le téléchargement de l'image (souvent bloqué : le lien reste le repli) et Turnstile (il peut demander une action).

### 5.1. Administration en préproduction (CA-18 à CA-20)

Sur `/admin` de la préproduction (variable GitHub `STAGING_URL` ; `https://hute-staging.concert-ebimpe.workers.dev` une fois le sous-domaine de compte changé, voir #39), avec le compte admin de `hute-staging` (revue de sécurité, point 4.6). Le code TOTP est lié au téléphone qui l'a enrôlé : la séance se fait avec son détenteur, à 2, en 30 minutes environ. Faire les étapes dans l'ordre : chaque action doit ensuite apparaître dans le journal.

**Avant la séance** : si le test de charge (`docs/procedures/test-de-charge.md`) a tourné, faire son nettoyage SQL, sinon le tableau de bord et les classements montrent des milliers de set-lists de test.

| # | Écran | Scénario | Attendu | Résultat |
|---|---|---|---|---|
| 1 | Connexion (A1, A1b) | Mauvais mot de passe, puis le bon, puis le code TOTP | Message neutre, sans dire lequel est faux ; arrivée sur le tableau de bord | ☐ |
| 2 | Connexion | Recharger la page, puis « Se déconnecter » | Toujours connecté après le rechargement ; retour à l'écran de connexion | ☐ |
| 3 | Tableau de bord (A2) | Ouvrir, puis « Actualiser » | Aucune erreur, même à 0 set-list ; l'heure du calcul change | ☐ |
| 4 | Campagne (A7) | Modifier un paramètre et enregistrer | Message de confirmation ; la valeur reste après rechargement | ☐ |
| 5 | Campagne | « Ouvrir maintenant », puis « Clôturer maintenant » | Confirmation demandée ; la pastille passe à « Campagne ouverte », puis « fermée » | ☐ |
| 6 | Modération (A6) | Tester un terme, l'ajouter, puis le retirer | Pseudos bloqués listés ; terme ajouté puis retiré | ☐ |
| 7 | Modération | Saisir `***` en mode « Contenu dans le pseudo » | Refusé dans le formulaire, avec l'explication | ☐ |
| 8 | Catalogue (A3b) | « Importer un CSV » : modèle téléchargé, avec une erreur volontaire (type `featuring`, titre vide) | Erreurs ligne par ligne, « Importer » inactif. **Ne pas importer de titres de test** : le vrai import se fait avec le catalogue fourni (Notion -10) | ☐ |
| 9 | Catalogue | Fichier avec un guillemet non fermé | « Fichier mal formé », avec la ligne | ☐ |
| 10 | Set-lists (A5, A5b) | Exclure 8CH4BTEEMG avec un motif, puis la rétablir | Exclusion acceptée (correctif #32), puis rétablissement | ☐ |
| 11 | Journal (A8) | Filtrer « Toutes les actions », « Dernières 24 h » | Les actions 4 à 10 sont listées, en français, avec l'heure | ☐ |
| 12 | Export (A9) | Télécharger les set-lists, puis les classements | Deux CSV qui s'ouvrent dans un tableur, accents corrects | ☐ |
| 13 | Téléphone | Ouvrir l'admin sur un téléphone | Menu replié, tableaux en cartes, pas de défilement horizontal | ☐ |

Quand toutes les cases sont cochées, la tâche Notion -19 (administration) passe en « Terminé ». Avec le vrai catalogue, refaire l'étape 8 jusqu'à l'import, puis vérifier les titres dans le catalogue et sur `/composer/morceaux`.

## 6. Test avec 5 fans (cadrage §11.3)

Sur leur propre téléphone, sans aide, en préproduction. Observer sans intervenir, chronométrer, puis poser les questions.

| Mesure | Seuil | Fan 1 | Fan 2 | Fan 3 | Fan 4 | Fan 5 |
|---|---|---|---|---|---|---|
| Comprend le concept après 10 s sur l'accueil (« que peux-tu faire ici ? ») | 4 sur 5 | | | | | |
| Participation complète en moins de 2 min, sans aide | 4 sur 5 | | | | | |
| Partagerait sa carte (« la partagerais-tu ? ») | 4 sur 5 | | | | | |
| Blocage ou incompréhension majeure | 0 | | | | | |

Noter aussi chaque hésitation (où, combien de temps) : c'est la matière des retouches.

## 7. Avant l'ouverture

### 7.1. Livré par le back le 29/11

Dans `develop` (PR #10, qui regroupe #5, #6 et #7). Testé par l'équipe back, à vérifier en préproduction avec le vrai serveur.

| Élément | Preuve |
|---|---|
| Route `/api/submit` du Worker et `submit_playlist` | `tests/worker/submit.test.ts`, `supabase/tests/030_soumission.test.sql` |
| `featuredArtists` dans `get_public_playlist` | Fonction SQL ; contrat identique à `shared/api-types.ts` |
| Balises OG de `/t/:code` et `X-Robots-Tag: noindex` | `tests/worker/playlist-og.test.ts` |
| `normalize_nickname` : apostrophe typographique ramenée à l'apostrophe droite | `supabase/tests/020_pseudo.test.sql` |

### 7.2. Reste à faire

| Élément | Qui | Effet tant qu'il manque |
|---|---|---|
| Préproduction déployée : projet Supabase, secrets GitHub et Cloudflare | Équipe (DevOps) | Aucun dépôt réel ; la recette avec le vrai serveur (§5, §6) ne peut pas commencer |
| Clés Turnstile de production et de préproduction | Back | Vérification anti-robot impossible |
| Image `public/og-default.png` (1 200 × 630, 300 Ko au plus) | Porteur ou design | Aperçu WhatsApp sans image |
| CSP (sprint 3.4) qui autorise `challenges.cloudflare.com` en `script-src` et `frame-src` | Back | Une fois la CSP posée, Turnstile serait bloqué sans cette autorisation |
| Contrôle « Workers Builds » rouge sur les PR et sur `develop`. Le Worker de production a été renommé `tracklist` le 30/11 : l'intégration doit être reliée à ce nom, ou déconnectée puisque le déploiement passe par GitHub Actions. La cause de l'échec est à lire dans les journaux du build, sur le tableau de bord Cloudflare | Équipe (DevOps) | Ne bloque pas la fusion, mais un vrai échec de build passerait inaperçu |
| Identité de l'éditeur, directeur de la publication, contact, date de mise à jour | Porteur | Mentions légales incomplètes (CA-NF-11) |
| Catalogue, guests, date et lieu (« 26.12 · Stade d'Ebimpé ») confirmés | Porteur | Données fictives à l'écran |
| Adresse définitive du site | Équipe | Préparé : le jour de l'ouverture, renseigner la variable GitHub `VITE_INDEX_SITE_URL` de l'environnement `production` (adresse https définitive). Le build publie alors `sitemap.xml`, le cite dans `robots.txt` et retire le `noindex` (`shared/seo.ts`) |
| Page hors ligne (maquette 13), carte story (maquette 17) | Front | Reportées à la v1.1 (D-7) et en priorité C |

## 8. Relancer la recette

```bash
npm run ci
```

```bash
npm run build:mock
```

```bash
npx playwright test
```

Tests SQL du back (Supabase local, Docker requis) :

```bash
npm run db:start
```

```bash
npm run db:test
```

Lighthouse (hors CI) : `npm run build`, `npm run preview`, puis `npx lighthouse@12 http://localhost:8787/ --chrome-flags="--headless=new"`.
