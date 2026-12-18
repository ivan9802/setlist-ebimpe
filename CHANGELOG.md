# Journal des modifications

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Versions au format SemVer.

## [Non publié]

### Corrigé (erreurs 500 intermittentes sur `/api/catalog`)

- Worker : une relecture de la base lancée par une requête qui se termine avant sa fin (fan parti, délai du navigateur) est annulée par Cloudflare et sa promesse ne se règle jamais. L'instance répondait alors 500 sur le catalogue (« This promise was created by a request that has since ended ») jusqu'à son recyclage : environ 40 % des requêtes en production deux jours après un déploiement. Une relecture en cours depuis plus de `PENDING_MAX_MS` (10 s) est désormais abandonnée, et une relecture partagée rejetée est refaite par la requête qui l'attendait. Même correctif pour `/api/stats`, `/api/challenges` et les lectures par défi.

### Ajouté (production alignée sur la préproduction)

- `supabase/restauration/aligner-production.sql` : 51 guests (portraits validés) et réglages de campagne de la préproduction, exécuté en production le 16/12/2026 ; titres, albums et participations inchangés.

### Ajouté (portraits des guests)

- Portraits de 10 guests à partir des fichiers fournis par le porteur (3xdavs & JR, AsapJo, DMC SOUTH, døpelym, Dehmo & Hache-P, Jeune Morty, KAGE & Lamoula$, LEVELSANTANA, Saamou, SLAI) et d'Aya Nakamura, ajoutée comme guest ; WebP 400 × 400.
- `supabase/restauration/portraits-guests.sql` : un seul script pour les 13 portraits et l'ajout d'Aya Nakamura ; désactive les 7 guests restés sans portrait (réactivables dans l'admin). Remplace `portraits-licence-libre.sql`.
- Migration `20261218000100_classements_guests_actifs.sql` : les guests désactivés ne figurent plus dans le top guests ni dans le top des duos ; leurs choix restent comptés en base et le pourcentage garde le même dénominateur.

### Ajouté (casting compté, DEF-36)

- Migration `20261217000100_castings.sql` : table `castings` (guests, clé d'idempotence, sans pseudo), fonction `submit_casting` (campagne ouverte, 1 à `max_guests`, guests actifs, sans doublon), instantané des statistiques avec `totals.castings` et un top guests qui additionne set-lists et castings.
- Worker : `POST /api/casting` (origine, débit, champ piège, Turnstile action « casting », schéma partagé `CastingSchema`).
- `/casting` : « Valider mon casting » envoie les guests (jamais le pseudo) ; « TON CASTING EST ENREGISTRÉ. » ; erreur affichée, nouvel essai avec la même clé après une panne.
- Portraits sous licence libre de Kodes, Ninho et Suspect 95 (Wikimedia Commons), crédités dans les mentions légales ; script `supabase/restauration/portraits-guests.sql` pour les renseigner dans le catalogue.

### Modifié (deux participations indépendantes : set-list et guests)

- Accueil : « EBIMPÉ VA TREMBLER. » ; deux blocs côte à côte, de même poids, « Je compose ma set-list » et « Je choisis mes guests », visibles sans défiler dès 320 px. Ordre : défi du jour, tribune, autres défis, set-list à partager, principe, casting, rappel (deux boutons).
- `/casting` en trois temps : choix (recherche sans accents, barre du bas avec le compte et « Voir mon casting »), récapitulatif « TON CASTING EST PRÊT ? » dans l'ordre de choix (retirer, modifier, pseudo), puis « TON CASTING EST PRÊT. » avec l'aperçu de la story. Les guests choisis restent sur le téléphone (localStorage) ; le pseudo n'est gardé nulle part. Toujours rien d'envoyé ni compté (DEF-28).
- Confirmation de set-list sans guest : « Et tes guests ? », invitation facultative vers `/casting`.
- Vote : « Ton choix est fait » remplace « Vote enregistré » ; liens « Composer ma set-list » et « Choisir mes guests » sous la confirmation.

### Modifié (guests sans set-list mis en avant)

- En-tête : lien « Casting » à côté de « Résultats », dès que la campagne a des guests à choisir.
- Accueil : bouton « Choisir juste mes guests » sous « Composer ma set-list » ; dans la section casting, `/casting` devient le bouton principal, le compositeur un lien.
- Choix des titres : « Juste tes guests ? Ta carte casting », sur une place réservée (aucun décalage, CA-NF-01).

### Modifié (refonte graphique des cartes de casting et de défis)

- `CardPaper` : feuille crème scotchée, halo et numérotation communs à la set-list, au casting et aux défis ; léger grain de papier (`.card-paper`).
- Story « Mon casting » : « Le casting de » et le pseudo en très grand, guests numérotés en rouge sur la feuille, le premier sur fond rouge, « Mon casting · N artistes », « Et toi, qui veux-tu voir sur scène ? ». Aucun nom coupé, aucun portrait.
- Carte personnelle d'un défi : la feuille porte « Le choix de » et le pseudo, mes choix numérotés dans mon ordre, les autres propositions rappelées ; duel face à face sur la feuille.
- Carte collective : tableau d'affichage sans feuille, « Les résultats des Ultras », total des participations en très grand, classement et barres sur 100 %.
- Page de vote : question mise en avant, options en blocs numérotés, option choisie sur fond crème avec son rang, jauge du choix multiple, rappel « Ton choix » au-dessus du bouton. Transitions coupées si le téléphone demande moins d'animations.

### Modifié (cartes de défi lisibles seules)

- Carte personnelle d'un vote : campagne, type et période du défi, titre, question complète ; duel en face à face avec « VS », portrait validé ou monogramme, choix encadré et badge « Mon choix » ; jusqu'à 6 options, toutes présentées ; au-delà, tous les choix de l'Ultra, sans « + N autres » ; pseudo, puis « Et toi, tu choisis qui ? » (ou « quoi ? »).
- Galerie `/__cartes` (build de démonstration) et `tests/e2e/cartes.spec.ts` : 7 cartes de défi vérifiées (rien de coupé, rien ne déborde, PNG à la bonne taille).

### Ajouté (audit du catalogue)

- `docs/catalogue/` : audit des artistes, des titres et des pochettes, inventaires CSV, titre proposé à confirmer (inactif, à importer par le porteur).

### Ajouté (portraits validés pour les images partagées, DEF-34)

- Migration `20261216000100_portraits_valides` (additive) : `guests.image_source` (origine et autorisation, 300 caractères au plus) et `guests.image_validated_at`. Un portrait remplacé ou retiré perd sa validation (déclencheur), sauf si la même écriture la redonne. `get_catalog` renvoie `imageShareable` pour chaque guest.
- *Admin › Guests* : aperçu du portrait, source, case « validé pour les images partagées » (source obligatoire pour valider) ; la liste distingue « Portrait validé », « Portrait à valider » et « Monogramme ».
- `GuestPortrait` (portrait avec repli en monogramme) devient un composant commun.

### Modifié (carte de set-list complète, DEF-33)

- **Tous les titres sur la carte** : plus de « + N autres titres » ni de titre coupé par « … ». Un titre ou un featuring long passe à la ligne ; les deux colonnes s'équilibrent en hauteur ; tous les guests sont écrits. La carte indique le nombre de titres et de guests.
- **Ajustement automatique** (`useFitDown`) : si la feuille déborde sur le pied de carte, le texte se resserre d'un cran jusqu'à ce que tout tienne, sans descendre sous 16 px. Au-delà de 30 titres (cas prévu, plafond actuel à 30), la carte passe au format 1080 × 1920.
- **Galerie des cartes** `/__cartes` dans le build de démonstration seulement (absente de la production), vérifiée par `tests/e2e/cartes.spec.ts` dans Chromium : 10, 20, 21, 30 et 40 titres, aucun texte coupé ni débordant, PNG à la bonne taille.

### Ajouté (portraits dans les votes, DEF-30)

- Les options d'un vote sur des guests et la confirmation montrent le portrait autorisé du catalogue (`guests.image_url`) ; sans photo, ou si l'image ne se charge pas, le monogramme reste. Les PNG partagés gardent les monogrammes (DEF-9, ADR-020).

### Modifié (après un vote, mission phase 4B)

- **La carte tout de suite** : dès la confirmation, l'aperçu du PNG, puis le pseudo facultatif qui la met à jour (« METTRE MON PSEUDO SUR LA CARTE », toujours ni envoyé ni enregistré, DEF-27), puis le partage.
- **Résultats du vote sur la page**, sous la carte : participations, répartition à partir du seuil, heure du calcul, relus toutes les 10 s (ADR-019).
- **« VOTER ENCORE »** en bas de page : nouvelle participation indépendante (ADR-016, ADR-018). Si le vote s'est terminé entre-temps, ou si le serveur le dit clos, la page propose les autres défis en cours.

### Modifié (après une set-list, DEF-32)

- **Confirmation refaite** dans l'ordre demandé : aperçu du PNG réellement partagé, actions de partage (WhatsApp, partage natif, image, story, lien, story du casting), feuille en texte et code repliés, résultats des Ultras (nombre de set-lists, 5 premiers titres et guests, heure du calcul, seuil de publication respecté), puis « COMPOSER UNE NOUVELLE SET-LIST » (brouillon vide, nouvelle clé : un dépôt à part).
- L'aperçu de carte est un composant commun aux votes et aux set-lists (`CardPreview`) ; l'image se prépare 300 ms après l'affichage au lieu de 1,2 s (l'animation d'arrivée de l'ancienne feuille est retirée).

### Modifié (plafonds de composition, DEF-29)

- **Jusqu'à 30 titres et 10 guests par set-list**, réglables dans *Admin › Campagne* sans toucher au code. Les valeurs par défaut restent 20 et 5. La base, le Worker et le navigateur appliquent les mêmes plafonds (`shared/constants.ts`, migration `20261215000100_plafonds_composition`) ; une limite rabaissée ne touche pas les set-lists déjà déposées.
- **Cartes au-delà de 20 titres et 5 guests** : les 20 premiers titres puis « + N autres titres », les guests sur 3 lignes plus petites ; la story « Mon casting » resserre ses rangées jusqu'à 10 guests.
- Texte de l'accueil et export CSV alignés sur les limites réelles (30 colonnes de titres, 10 de guests).

### Modifié (images rapatriées dans le dépôt)

- **101 images encore servies par le Storage Supabase** (préproduction et production) copiées sous `public/images/` : 37 portraits de guests (400 × 400), 9 nouvelles pochettes de titres, les autres y étaient déjà. `supabase/restauration/pochettes.sql` fait pointer le catalogue vers ces chemins ; il s'exécute après la release (procédure `images.md`).
- `npm run images:import` traite aussi les portraits de guests (400 × 400, colonne `guests.image_url`).

### Ajouté (carte casting sans set-list)

- **Page `/casting`** : choisir jusqu'à 5 guests et signer de son pseudo, sans composer de set-list, pour obtenir la story « Mon casting » (1 080 × 1 920), à partager ou télécharger. Rien n'est envoyé ni compté ; le pseudo n'est écrit que sur l'image et suit les règles de format des set-lists (DEF-28). Lien « Juste ma carte casting, sans set-list » sous le casting de l'accueil.

### Ajouté (carte de vote au pseudo, DEF-27)

- **Pseudo sur la carte de mon vote** : après la confirmation, champ facultatif « Entre ton pseudo Ultra » et bouton « Générer ma carte » ; aperçu du PNG, puis carte, story et carré portant « Les choix de » et le pseudo (police réduite pour un pseudo long, 6 choix puis « + N autres »). Le pseudo reste dans la page : il n'est ni envoyé, ni enregistré, ni relié au vote (ADR-020 §6). Jamais sur la carte des résultats.

### Corrigé (partage des images)

- `useImageShare` : un rendu lancé avant un changement de contenu ne remplace plus l'image en cours en se terminant après lui.

### Corrigé (campagne de tests du 11/12/2026)

- **Vote et recalcul complet** (ANO-01, `docs/tests/ANOMALIES.md`) : un vote arrivé pendant un recalcul complet des statistiques (exclusion d'une set-list par l'admin) pouvait s'interbloquer avec lui ou le faire échouer. Migration `20261214000100_vote_recount_lock.sql` : verrou consultatif 44, exclusif pour le recalcul, partagé pour le vote. Test à deux sessions `220_verrou_votes.test.sql`.
- **Limite de votes par adresse IP** (ANO-03, DEF-26) : `VOTE_LIMITER` passe de 30 à 300 par minute, pour ne pas refuser les fans qui partagent l'adresse de leur opérateur mobile au stade. Turnstile reste exigé à chaque vote.

### Ajouté (moteur de défis configurables, sprint 4 : résultats rapides et cartes)

- **Résultats d'un vote relus toutes les 10 s** (30 s avant), onglet visible seulement ; avec le cache de 5 s du Worker, un résultat affiché a 15 s au plus. En cas d'échec, les derniers chiffres restent avec leur heure de calcul.
- **Cartes génériques** (ADR-020) pour tous les votes, questions comprises : personnelle (mes choix, 6 au plus, puis « + N autres ») et collective (6 premiers). La question est rappelée sur la carte ; une question sur les guests porte la mention « souhaits de fans » ; les résultats à plusieurs réponses le signalent.
- **Format carré** 1 080 × 1 080 (DEF-20), en plus de la carte et de la story : bouton « Carré » dans la barre de partage des votes.

### Ajouté (moteur de défis configurables, sprint 3 : parcours public)

- **Questions des Ultras** à l'accueil (type et consigne sur la carte), sur la page de vote (cases à cocher, compteur, minimum exigé avant l'envoi, cases bloquées au maximum) et dans les résultats (note « plus de 100 % » en choix multiple). Une question sur les guests rappelle que ce sont des souhaits de fans.
- **Envoi** : la page de vote envoie toujours `optionIds` ; la confirmation liste tous les choix ; un refus « nombre de choix » a son propre message.
- **Pas encore de carte à partager** pour une question : elle arrive avec les cartes génériques (sprint 4, ADR-020).

### Ajouté (moteur de défis configurables, sprint 2 : constructeur admin)

- **Constructeur en étapes** (`/admin/defis`) : informations, catalogue, règle, aperçu. Catalogue : source titres ou guests, recherche, filtre par projet ou catégorie, éléments actifs seulement, ordre réglable, jusqu'à 60 options. Règle : une ou plusieurs réponses, minimum et maximum. Chaque étape est vérifiée avant d'avancer ; la publication ramène à l'étape en défaut. Un défi publié s'ouvre sur son aperçu, catalogue et règle figés. Seuls « Question des Ultras » et « Set-list » se créent (DEF-19).
- **Aperçu** : le formulaire du fan lui-même (`VoteOptions`, partagé avec la page de vote), à 360 px, avec cases à cocher et compteur en choix multiple.
- **Résultats détaillés** (admin) : totaux, classement sans seuil, participations par heure, export CSV des résultats.

### Ajouté (moteur de défis configurables, sprint 1 : base et API, sans interface)

- **Questions configurables** (ADR-017) : type `poll` avec source (titres ou guests), minimum et maximum de choix ; jusqu'à 60 options ; configuration figée à la publication. Les duels et chansons d'entrée existants restent lus, mais ne se créent plus.
- **Participations à plusieurs choix** (ADR-018) : `challenge_response_items` ; `POST /api/challenges/:id/responses` accepte `optionIds` (l'ancien `optionId` reste accepté) ; refus d'un doublon, d'une option d'un autre défi, d'un nombre de choix hors des bornes (`fields.optionIds = "count"`).
- **Résultats plus rapides** (ADR-019) : compteurs tenus dans la transaction de chaque vote, lus directement, cache de 5 s dans le Worker ; pourcentage = part des participations, la somme dépasse 100 en choix multiple.
- **Admin (SQL)** : `admin_challenge_results` (participations valides et exclues, sans seuil), `admin_challenge_timeline` (participations par heure), choix de chaque participation dans la liste et l'export CSV.

### Corrigé (défis : états relevés en préproduction le 09/12)

- **Défi ou vote introuvable** (`/defis/:id`, `/defis/:id/voter`) : la page a maintenant un titre de niveau 1, « Défi introuvable » ou « Vote introuvable », comme la page 404. Avant, un lecteur d'écran arrivait sur une page sans titre. Le vote introuvable ne porte plus le surtitre « Défi du jour ».
- **`/defis` sans défi ouvert** : quand il ne reste que des défis terminés, la page affiche « Aucun défi en cours pour le moment. » avant l'historique.
- **Accueil, carte « Défi du jour »** : le compteur « 0 set-list pour ce défi » n'apparaît plus ; il s'affiche dès la première set-list.

### Ajouté (défis de vote, sprint 5 : préproduction préparée)

- **Test de charge des votes** : `tests/load/charge.js` vote sur le premier vote en cours (`VOTE_RATE`) et lit les pages de vote (`READ_TARGET=votes`) ; seuils vote p95 < 1 s et lectures p95 < 500 ms. Le workflow gagne l'entrée `vote_rate` et la cible `votes`.
- **Procédures** : déploiement, mesure de `refresh_stats` et retour arrière des votes (`docs/procedures/defis.md`), recette V1 à V12 (`recette-defis.md`), test de charge et nettoyage des votes (`test-de-charge.md`).

### Ajouté (défis de vote, sprint 4 : cartes et partage)

- **Cartes d'un vote** : carte personnelle après un vote (mon choix, l'adversaire pour un duel) et carte collective des résultats, au-dessus de 10 participations seulement. Chacune en carte 1 080 × 1 350 et story 1 080 × 1 920, typographiques (monogrammes, aucun pseudo, aucun portrait), avec la mention « souhaits de fans ».
- **Partage** : même barre que pour une set-list (WhatsApp, « Partager l'image » sur les téléphones qui savent partager un fichier, carte, story, lien). Le moteur de partage d'image est commun (`useImageShare`).
- **Résultats d'un vote** classés par nombre de participations.

### Ajouté (défis de vote, sprints 2 et 3 : interface publique et administration)

- **Accueil** : bloc « Votes en cours » sous le défi du jour, une carte par vote ouvert (type, fin, participations). `/defis` liste aussi les votes.
- **Vote** (`/defis/:id/voter`, chunk à part) : duel de guests en monogrammes (aucun portrait, souhaits de fans), chanson d'entrée en liste ; Turnstile action `vote` ; confirmation, « Voter encore » avec une clé neuve ; après une panne, le même vote repart avec la même clé.
- **Résultats d'un vote** (`/defis/:id`) : participations, puis répartition en pourcentages à partir de 10 ; relus toutes les 30 s, onglet visible seulement.
- **Admin** : type et série d'un défi, options choisies dans le catalogue et figées à la publication, liste des participations d'un vote avec exclusion motivée et export CSV ; migration additive `20261212000100_votes_admin.sql` (`admin_list_responses`).

### Ajouté (défis de vote, sprint 1 : base et API, sans interface)

- **Plusieurs défis actifs** (ADR-013) : `challenges.kind` (`setlist`, `guest_duel`, `entrance_song`) et `series_key` ; un seul défi actif par série (exclusion GiST avec `btree_gist`). Le défi `setlist` reste unique, et une set-list n'est jamais rattachée à un vote.
- **Votes indépendants des set-lists** (ADR-014) : `challenge_options`, `challenge_responses`, `challenge_option_stats`. Compteurs tenus par `refresh_stats` sous le verrou 42 ; répartition publiée à 10 participations valides. Aucune table des set-lists n'est touchée.
- **API** : `POST /api/challenges/:id/responses` (Turnstile action `vote`, `VOTE_LIMITER` à 30 par minute et par IP, Zod), `GET /api/challenges/:id/options` ; `GET /api/challenges` gagne `active`, `upcoming` et `kind`, sans changer `current` ni `next`.
- **Votes répétés** (ADR-016) : idempotence par défi ; une nouvelle clé est un nouveau vote.
- **Admin (base)** : type et série d'un défi, options d'un brouillon verrouillées à la publication, exclusion d'un vote journalisée.

### Retiré (interface, décision du porteur du 07/12/2026)

- **Duo rêvé** (ADR-012) : le bloc « Tes duos rêvés » du récapitulatif et tout affichage des duos (feuille, carte, story, page publique, « Les duos les plus demandés ») disparaissent. Le Worker, `submit_playlist_v3`, `duo_stats` et `get_stats.duos` restent en place : un client qui n'envoie pas de duo obtient le comportement de la v2. Un brouillon local qui contient des duos se charge toujours, sans eux.
- **« Aller à »** : la liste déroulante des albums de l'étape Titres est retirée, avec la place qui lui était réservée pendant le chargement.

### Sécurité (audit du 02/12, durcissement)

- **Partages** : `increment_share` n'est plus exécutable par `anon` ni `authenticated` (migration `20261202000100`). Le navigateur compte un partage par `POST /api/share` ; le Worker vérifie le type, l'origine et le canal, limite à 120 appels par minute et par adresse IP, puis appelle la fonction avec la clé secrète. Un script ne peut plus gonfler les compteurs sans limite.
- **Soumissions** : `POST /api/submit` est limité à 60 envois par minute et par adresse IP, avant Turnstile. Seuils généreux à cause du CGNAT des opérateurs mobiles. Nouveau code d'erreur `rate_limited` (429) : « Trop d'envois depuis ta connexion. Attends une minute, tes choix sont gardés. »
- Limiteurs de Cloudflare (`[[ratelimits]]`, offre gratuite), distincts entre production et préproduction. L'adresse IP sert de clé de comptage, n'est ni journalisée ni transmise à la base. Limiteur absent ou en panne : la requête passe.
- Dépendances de développement : `npm audit` à 0 (PR #53).

### Ajouté (sélection des titres)

- **Recherche** dans le titre, le featuring et le nom de l'album (« epsilon » trouve « Lagune feat. Artiste Test Epsilon », « ep imaginaire » tout l'EP), toujours sans accents ni casse.
- **« Les plus choisis »** : pastille de filtre qui liste les titres du classement public (`get_stats`), dans l'ordre, chacun avec la pochette de son projet ; affichée dès que le classement l'est (10 set-lists), retenue dans l'adresse (`?populaires=1`), ignorée sans classement.
- **« Aller à »** : liste déroulante native des albums sur la liste complète (sans recherche ni filtre) ; elle amène l'album en haut de l'écran et y place le focus, sans animation si le fan les a réduites. Retirée le 07/12/2026.

### Ajouté (partage : retrouver sa set-list, image et story)

- **Retrouver sa set-list** : le code des 5 dernières set-lists déposées depuis l'appareil est gardé en local (`hute:mes-set-lists:v1`, jamais le pseudo). L'accueil propose « Revoir et partager », même campagne close ; une set-list retirée est oubliée dès qu'elle est constatée indisponible. Notice de confidentialité (section Cookies) complétée.
- **Page publique `/t/:code` ouverte par son auteur** : barre de partage complète (WhatsApp, image, story, lien). Un visiteur voit la page inchangée.
- **« Partager l'image »** juste sous WhatsApp sur les téléphones qui savent partager un fichier (statut WhatsApp, story Instagram) ; il attend que l'image soit prête plutôt que d'envoyer le lien seul. Ailleurs, « Partager » (lien) reste proposé.
- **Format story 1 080 × 1 920** (« Story ») : la carte centrée sur le même fond, hors des zones couvertes par l'interface des stories. Comptée comme un téléchargement.
- `SetlistShare` regroupe la barre et les images hors écran, partagé par la confirmation et la page publique.

### Ajouté (référencement, prêt pour l'ouverture)

- `shared/seo.ts` : `robots.txt` et `sitemap.xml` générés au build depuis une seule variable, `VITE_INDEX_SITE_URL` (sprint 3.3, recette §7).
  - Vide, comme en préproduction et en production avant l'ouverture : rien ne change. `index.html` garde `noindex`, `robots.txt` ne cite pas de sitemap et `sitemap.xml` n'existe pas.
  - Renseignée, le jour de l'ouverture : `sitemap.xml` liste les 5 pages publiques (accueil, résultats, 3 pages légales), `robots.txt` le cite et la balise `noindex` est retirée.
  - Une valeur qui n'est pas une origine https fait échouer le build.
- `public/robots.txt` remplacé par la version générée, avec les mêmes règles : parcours, confirmation, API et admin fermés ; `/t/:code` ouvert pour l'aperçu WhatsApp, toujours en `X-Robots-Tag: noindex`.
- Job de production : `VITE_INDEX_SITE_URL` transmise au build. README et `.env.example` à jour.

### Modifié (performance : catalogue et classements servis par le Worker)

- Nouvelles routes `GET /api/catalog` et `GET /api/stats` (`worker/routes/public-read.ts`) : le Worker garde en mémoire la dernière lecture de `get_catalog` (60 s) et de `get_stats` (30 s), ne relit la base qu'une fois à la fois par instance, sert la copie précédente pendant la relecture, et jusqu'à 15 min si la base est injoignable. En-tête `x-cache` (`hit`, `miss`, `stale`) ; seules les relectures et les erreurs sont journalisées. Les tests de charge des 01 et 02/12 montraient la base saturée vers 15 à 50 requêtes/s quand le navigateur appelait PostgREST directement.
- Mémoire plutôt que l'API Cache de Cloudflare : le site est servi sur `*.workers.dev`, où `caches.default` n'a aucun effet. Conséquence : le cache de 60 s de `/t/:code` ne joue pas non plus en production.
- Le front lit par ces routes (`readPublic`, `src/lib/api.ts`) et garde PostgREST en secours si le Worker ne répond pas : quota de l'offre gratuite épuisé (100 000 requêtes/jour), panne, ou build sans Worker. `isOpen` peut retarder d'une minute sur l'heure d'ouverture ou de fermeture ; `submit_playlist` reste seule juge.
- Test de charge : les lectures visent `/api/catalog` et `/api/stats`, et le résumé compte les « lectures relues en base ». Procédure : quota du Worker partagé avec la production, 10 min à 300 lectures/s impossible sur l'offre gratuite.

### Corrigé (dépendances : faille ws)

- `ws` forcé en 8.23.1 (`overrides`) : l'avis GHSA-37g9-w4hg-h9qr (02/12) classe « high » `ws` 8.21.0, verrouillé par `miniflare` (simulateur local de `wrangler`), ce qui faisait échouer l'audit de la CI. `npm audit fix` ne proposait qu'un retour à `wrangler` 3. Version mineure compatible, utilisée seulement en local et en CI ; `wrangler dev` vérifié par les tests de bout en bout.

### Modifié (exploitation : test de charge, diagnostic)

- `tests/load/charge.js` et `load-test.yml` : médiane, p95 et maximum **par type de requête** dans le résumé (`submit_playlist`, `get_catalog`, `get_stats`, `/t/:code`), et réglages de diagnostic : un scénario à 0 par seconde est retiré (lectures ou soumissions seules), `read_target` envoie toutes les lectures sur une seule requête.
- `docs/procedures/test-de-charge.md` : section « Trouver le goulot » et résultat du 01/12 (0 erreur, mais environ 52 requêtes/s traitées sur 320 et p95 d'environ 40 s : la préproduction sature bien en dessous de l'objectif).

### Ajouté (exploitation : sauvegarde et restauration, T-05)

- Workflow `backup.yml` : toutes les 6 heures (et à la demande, production ou préproduction), données du schéma `public` extraites par `supabase db dump`, chiffrées avec la clé publique GPG du porteur (`docs/securite/cle-sauvegarde.asc`), gardées 30 jours en artefact avec le comptage des lignes par table. Refuse de tourner sans clé publique ou si le projet ne correspond pas à `wrangler.toml`. Environnement GitHub `sauvegarde` sans approbation pour la production.
- `supabase/restauration/vider.sql` et `comptage.sql`, et la fiche `docs/procedures/restauration.md` (mise en place, restauration en une seule transaction, vérification). Répétée en local le 30/11 : comptages et données identiques, chargement interrompu sans effet.

### Modifié (catalogue : images servies par Cloudflare, T-26)

- Migration `20261130000100` : une pochette ou un portrait peut être un chemin du site `/images/…` (`.webp`, `.png`, `.jpg`), identique en préproduction et en production, en plus d'une adresse `https://`. Même règle dans la base, l'import CSV et l'écran admin (`shared/image-url.ts`, vérifiée par `sql-contracts`). Test pgTAP `110_chemins_images` (12 assertions).
- `check:budgets` refuse toute image de `public/images/` de plus de 100 Ko ou d'un autre format. Fiche `images.md` réécrite : images dans le dépôt, seau Supabase `catalogue` laissé vide.

### Modifié (sécurité)

- `docs/recette/revue-securite.md` : checklist §4 cochée pour la préproduction (29/11) et en partie pour la production ; Site URL de production à refaire après le renommage du Worker.

### Modifié (exploitation : adresse de production)

- Le Worker de production `hute` devient `tracklist`, pour une adresse plus lisible : `https://tracklist.concert-ebimpe.workers.dev` (sous-domaine de compte `concert-ebimpe`). Le Worker n'avait jamais été déployé : aucune adresse publique ne change.
- La préproduction garde le nom `hute-staging` (le test de charge refuse toute autre cible) et devient `https://hute-staging.concert-ebimpe.workers.dev` dès le changement du sous-domaine de compte.
- `wrangler.toml`, `deploy.yml`, README, architecture §11.1, ADR-009 et recette mis à jour.

### Ajouté (catalogue : images)

- Seau Supabase Storage `catalogue` (migration `20261129000400`) pour les pochettes et les portraits des guests : lecture publique, dépôt et suppression réservés à l'admin en aal2, 500 Ko au plus, WebP, JPEG ou PNG. La CSP n'autorise que les images du site et du projet Supabase : une image doit être hébergée ici.
- Test pgTAP `100_stockage_catalogue` (8 assertions) et procédure `docs/procedures/images.md` (préparer, déposer, relier, retirer ; accord de l'ayant droit obligatoire).

### Ajouté (exploitation : test de charge CA-NF-03)

- `tests/load/charge.js` (k6) : 20 soumissions par seconde (`submit_playlist`, comme le Worker) et 300 lectures par seconde (`get_catalog`, `get_stats`, `/t/:code`, répartis comme le trafic réel), 10 minutes, seuils CA-NF-03 (0 erreur serveur) et repères de latence.
- Workflow manuel `load-test.yml` : préproduction uniquement (cible vérifiée contre `wrangler.toml`), résumé sur la page du job.
- Procédure `docs/procedures/test-de-charge.md` : prérequis (secret `SUPABASE_SECRET_KEY` dans l'environnement `staging`), lancement, lecture des seuils, nettoyage.

### Corrigé (administration : exclusion impossible depuis l'écran admin)

- Exclure, rétablir une set-list ou lancer un recalcul complet depuis l'écran admin échouait sur Supabase hébergé (« L'opération a échoué », constaté en préproduction le 29/11). Les requêtes de l'API chargent pg-safeupdate, qui refuse les `DELETE` sans `WHERE` ; `private.refresh_stats_full` vidait les tables de statistiques ainsi. Migration `20261129000300` : même fonction avec `where true`.
- Test 080 : aucun `DELETE` ni `UPDATE` sans `WHERE` dans les fonctions de `public` et `private`. Nouveau test 090 : rejoue l'exclusion, le rétablissement et le recalcul avec pg-safeupdate chargé (image Supabase de la CI ; sauté ailleurs).

### Ajouté (exploitation : déploiement de production)

- `deploy.yml` : job `Production`, lancé à chaque push sur `main`, derrière l'environnement GitHub `production` (approbation manuelle). Ordre fixe : migrations sur `hute-prod` (état et liste affichés avant), build, `wrangler deploy` du Worker `hute`, smoke test, puis rollback du Worker si le smoke test échoue (architecture §11.2 et §11.3).
- Garde-fous : le job échoue si la configuration est incomplète, ou si la base des migrations, celle du bundle et celle du Worker ne sont pas le même projet.
- Smoke test de production : la nouvelle version est bien servie par `/api/health`, `/` répond, `get_catalog` répond depuis la base.
- Garde-fou supplémentaire : le job de production échoue si sa base est celle de la préproduction (lue dans `[env.staging.vars]` de `wrangler.toml`).
- README : configuration attendue de l'environnement `production`.

### Modifié (exploitation)

- `wrangler.toml` : le Worker `hute` vise le projet `hute-prod` (`fqkbrbdgzqptydjsvygo`, eu-west-1), créé le 29/11. L'ancienne référence `siszqxlwaezhvgmdefpu` ne correspondait à aucun projet du compte.
- `deploy.yml` : un groupe de concurrence par branche, au lieu d'un groupe unique, pour que la préproduction et la production ne s'attendent pas l'une l'autre. Le job de préproduction ne tourne plus que sur `develop`. Ses étapes sont inchangées.

### Ajouté (front, administration lot 4 : tableau de bord)

- `/admin/tableau-de-bord` (maquette A2, UC-19, D-2), nouvelle page d'arrivée de l'admin et premier lien du menu. Tout vient de `admin_dashboard` :
  - 5 tuiles : set-lists valides (dont exclues), aujourd'hui (évolution sur la veille), durée médiane de composition avec Q1 et Q3, partages (par set-list), set-lists en attente de comptage ;
  - set-lists par jour sur les 14 derniers jours (jours sans dépôt à 0, aujourd'hui en rouge), et par heure ;
  - partages par canal, top 3 des titres et des guests (en % des set-lists), rappel des quotas avec les liens vers les consoles ;
  - heure du calcul et « Actualiser ».
- Les barres sont décoratives : leurs données sont aussi dans un tableau lu par les lecteurs d'écran.
- Faux Supabase : `admin_dashboard`, même réponse que la base.
- Tests : 4 tests unitaires et 1 test de bout en bout (axe compris).

### Décisions (front, tableau de bord, à valider)

- 5e tuile « En attente » (set-lists pas encore comptées dans les classements) au lieu de « Titres choisis » de la maquette : `admin_dashboard` ne renvoie pas le total des titres choisis.
- « Par heure » porte sur toute la campagne, et non sur aujourd'hui comme le dit la maquette : c'est ce que calcule `admin_dashboard`.

### Ajouté (front, administration lot 4 : import CSV du catalogue)

- Catalogue : « Importer un CSV » (maquette A3b, UC-13, CA-20). Le fichier est lu dans le navigateur (papaparse, séparateur « , » ou « ; » détecté, BOM retiré) puis vérifié par un essai à blanc de `admin_import_catalog` : lignes valides et en erreur, créations et mises à jour, erreurs ligne par ligne en français (« Le titre est vide. »), aperçu des 5 premières lignes valides. « Importer » reste inactif tant qu'une ligne est invalide (tout ou rien, RG-CAT-06). Si le catalogue a changé entre l'aperçu et l'import, le nouveau rapport s'affiche.
- « Télécharger le modèle CSV » : le modèle `docs/modele-import-catalogue.csv`, importé tel quel dans le chunk admin pour qu'ils ne divergent jamais.
- `Dialog` : option `wide` (720 px).
- Faux Supabase : `admin_import_catalog` avec les mêmes règles et la même réponse que la base.
- Tests : 8 tests unitaires et 1 test de bout en bout (fichier en erreur puis valide, axe compris).

### Décisions (front, lot 4, à valider)

- L'aperçu n'a pas la colonne « Action » (création ou mise à jour) de la maquette A3b : `admin_import_catalog` ne donne que les totaux, et refaire la correspondance dans le navigateur dupliquerait la règle de la base. Les totaux sont affichés au-dessus.
- « Importer un CSV » est un lien à côté des onglets : à côté de « Ajouter un titre », les deux boutons ne tiennent pas sur une ligne à 1 440 px.

### Ajouté (Worker, aperçu de /t/:code : image par défaut)

- `public/og-default.png` (1200 × 630, 153 Ko), l'image `og:image` et `twitter:image` des liens partagés (CA-15). Visuel 100 % typographique aux couleurs et polices de la DA : titre, date, feuille de set-list scotchée, aucun titre de morceau ni visuel de l'artiste.
- Source `scripts/og-image/og-default.html`, régénérée par `npm run og:image` (Chromium de Playwright). `npm run check:budgets` contrôle sa présence, ses dimensions et son poids.

### Ajouté (sécurité, revue finale RLS, administration et secrets)

- `docs/recette/revue-securite.md` : revue avant publication. Verdict : go pour le code ; 10 réglages à cocher sur les consoles Supabase, Cloudflare et GitHub, en préproduction puis en production ; risques acceptés.
- Migration `20261129000200_default_privileges` : retire les droits que Supabase accorde par défaut à `anon` et `authenticated` sur les futurs objets de `public`.
- Test pgTAP `080_revue_droits` (13 assertions) : fige la liste exacte des droits de chaque rôle de l'API (tables, fonctions, politiques, `search_path`, schéma `private`).

### Corrigé (front, administration : terme interdit vide)

- Modération (A6) : un terme sans lettre ni chiffre (« *** ») en mode « Contenu dans le pseudo » est refusé dès le formulaire, avec un message qui dit pourquoi, au lieu de l'erreur générique renvoyée par la base (`HUTE_TERM_EMPTY`, trigger `blocked_terms_set_squashed`). Même compression que la base (`isEmptyTerm`), testée. Remarque de relecture de #16.

### Ajouté (administration, lot 4 côté base : import CSV et tableau de bord)

- `admin_import_catalog(p_payload, p_dry_run)` (UC-13, RG-CAT-06, RG-CAT-07, CA-20) : import tout ou rien des projets et des morceaux depuis les lignes du CSV lues par papaparse. Aperçu sans écriture (`p_dry_run`), rapport d'erreurs ligne par ligne (colonne inconnue, champ manquant, valeur invalide, doublon, contradiction entre lignes), correspondance sans casse ni accents, jamais de renommage, cellule vide = valeur inconnue ou conservée. Un seul import à la fois, journalisé.
- `admin_dashboard()` (UC-19, D-2, maquette A2) : participations, exclusions et partages, volumes par jour et par heure (heure d'Abidjan), médiane et quartiles de la durée de composition, partages par canal, 10 premiers titres et 5 premiers guests, état de la campagne.
- `shared/admin-contracts.ts` (colonnes, clés d'erreur, types des réponses) et modèle `docs/modele-import-catalogue.csv`, tenus alignés sur la migration par `tests/unit/sql-contracts.test.ts`.
- Test pgTAP `070_import_tableau_de_bord` (42 assertions) : refus pour anon, service_role, non-admin et admin en aal1, chaque erreur du rapport, aucune écriture en cas d'erreur ou d'aperçu, réimport sans effet, chiffres exacts du tableau de bord.

### Ajouté (exploitation, procédures admin)

- Fiches d'exploitation (plan tâche 3.7, UC-15 à UC-17 et UC-20, D-3, D-5, D-6) : `admin-console-sql.md` (compte admin, termes interdits, catalogue, statistiques, journal, remise à zéro avant ouverture, suppression à 12 mois), `exclusion.md`, `retrait.md` et `campagne.md`.
- Test pgTAP `060_procedures` (30 assertions) qui rejoue chaque requête des fiches telle qu'elle est écrite.

### Ajouté (front, v1.1 lot 2 : catalogue, guests, journal et export)

Lot 2 de la v1.1 (`docs/planning/sprints.md` §2.2), maquettes A3, A4, A8 et A9.

- Catalogue (A3) : morceaux et projets en onglets, recherche sans accents, filtres par projet, type et statut. Panneau d'édition sur le côté (titre, projet, type, artistes invités, année, durée, pochette, ordre, actif), ajout d'un titre ou d'un projet.
- Guests (A4) : la galerie dans son ordre, nombre de set-lists qui citent chaque guest, « ↑ ↓ » pour réordonner, ajout et modification dans le même panneau.
- Journal (A8) : toutes les actions, de la plus récente à la plus ancienne, filtrées par type et par période, décrites en français (« Exclusion · Set-list … · Motif : … », « Titre modifié · STRIP · Invités : — → Gazo »). Une action faite depuis la console SQL est signalée.
- Export CSV (A9, CA-19) : set-lists (code, pseudo, date, statut, 20 titres et 5 guests en clair, durée), exclues sur demande, par lots de 1 000 ; classements des titres, des guests et des projets. Toute cellule qui commence par =, +, -, @, une tabulation ou un retour chariot est neutralisée. Séparateur « ; » et BOM, pour Excel en français.
- Un élément déjà choisi ne se supprime pas (refus `HUTE_ITEM_REFERENCED` de la base) : le panneau le dit et propose de le désactiver. « Supprimer » n'apparaît que pour un élément jamais choisi.
- Formulaires contrôlés comme les tables (longueurs, années de 1990 à 2100, adresses en https).
- `Dialog` en panneau latéral, `SelectField` et interrupteur « Actif ».
- Faux Supabase : tables projets, titres et guests modifiables, statistiques recalculées, journal tenu à chaque écriture, export paginé.
- Tests : 12 tests unitaires et 4 tests de bout en bout (axe compris, fichiers CSV téléchargés et relus).

### Décisions (front, v1.1 lot 2, à valider)

- Un nouveau guest arrive en fin de galerie. Réordonner renumérote les guests 1, 2, 3… dans l'ordre affiché.
- Un projet qui contient des titres ne se supprime pas (contrainte de la base) : on le désactive.
- **CSV écrit sans papaparse** (prévu par l'architecture pour le chunk admin) : l'export n'en a pas besoin, une fonction de 15 lignes testée suffit. papaparse viendra, si besoin, avec l'import CSV (lot 4).
- Période par défaut du journal : 7 jours, comme la maquette.

### Ajouté (front, v1.1 lot 1 : administration)

Lot 1 de la v1.1 (`docs/planning/sprints.md` §2.2), maquettes A1, A1b, A5, A5b, A6 et A7 (page 3, « à valider »).

- `/admin/*` dans un chunk à part avec supabase-js (67,8 Ko sur un budget de 150 Ko). Le parcours fan n'en charge rien : chargement initial inchangé (95,5 Ko), vérifié en CI et par un test de bout en bout.
- Connexion en deux étapes (architecture §5.4.2) :
  - e-mail et mot de passe, avec un message qui ne dit jamais lequel est faux ;
  - code TOTP à 6 chiffres (session aal2), avec collage et remplissage automatique du code ;
  - session gardée et rafraîchie, déconnexion ;
  - compte sans droit d'administration : « Accès refusé ».
- Set-lists (A5, A5b) : recherche par pseudo ou par code complet, filtres de statut et de période, pagination avec total, durée de composition. Exclusion avec un motif obligatoire et un commentaire, rétablissement, détail de la set-list (« Voir »). Focus initial sur « Annuler ».
- Modération (A6) : termes interdits avec recherche, filtre par catégorie et retrait. Avant l'ajout, un test montre quels pseudos parmi les 200 derniers le terme bloquerait. Doublon refusé.
- Campagne (A7) :
  - état calculé comme `private.campaign_is_open` (ouverte, programmée, terminée, fermée), repris par la pastille de chaque écran ;
  - paramètres contrôlés comme `campaign_settings`, heures d'Abidjan ;
  - « Clôturer maintenant » et « Ouvrir maintenant » avec confirmation.
- Sous 1 024 px : menu repliable, tableaux en cartes, dialogues plein écran (règle annotée de la page 3).
- `Dialog` (composant ui) : `<dialog>` natif, Échap, focus initial choisi, focus rendu à l'ouverture. `Button` accepte une `ref`.
- Faux Supabase (`tests/fixtures/admin.ts`) pour tout le lot 1 : Auth avec TOTP, PostgREST sous « RLS », `admin_set_playlist_status`. Il sert aux tests et au mode maquette. Comptes : `admin@exemple.ci`, `nouveau@exemple.ci` (premier enrôlement) et `fan@exemple.ci` (sans droit) ; mot de passe `motdepasse-fictif`, code `123456`.
- Tests : 24 tests unitaires (vrai client supabase-js sur le faux Supabase) et 11 tests de bout en bout (axe compris).

### Décisions (front, v1.1 lot 1, à valider)

- **Enrôlement TOTP à la première connexion**, sans maquette dédiée : QR code et clé à saisir à la main, sur la carte de A1b. Sans cela, le compte admin ne peut pas obtenir de session aal2.
- **« Ouvrir maintenant » l'emporte sur la programmation** (note de A7) : le drapeau `is_open` est levé, et une ouverture future ou une clôture déjà passée est effacée. « Clôturer » baisse seulement le drapeau.
- **Le test d'un terme se fait dans le navigateur**, avec la même forme comprimée que `private.squash_text`. Aucune fonction SQL n'existe pour ça ; un test unitaire vérifie que les tables de sosies restent celles de la migration 0002.
- La barre latérale ne montre que les écrans livrés (Set-lists, Modération, Campagne). Les autres arrivent avec les lots 2 et 4.
- Période par défaut des set-lists : les dernières 24 h, comme la maquette.
- La confirmation de clôture est un dialogue modal (comme A5b), et non un panneau à côté du formulaire.
- `check-secrets` cherche maintenant une clé `sb_secret_` suivie de son corps. supabase-js contient le préfixe seul, pour reconnaître le type d'une clé : ce n'est pas un secret.
- `robots.txt` : `/admin/` exclu.

### Ajouté (sécurité, J3 : CSP et en-têtes)

- `shared/security-headers.ts`, source unique des en-têtes de sécurité (architecture §5.1.2 et §14, plan tâche 3.4) : CSP sans `unsafe-inline` ni `unsafe-eval`, qui n'autorise que la même origine, Turnstile (`challenges.cloudflare.com`, script et cadre), Supabase et Sentry (origines lues au build), et les images `data:` et `blob:` (grain du fond, carte PNG) ; HSTS, `nosniff`, `X-Frame-Options: DENY` et `frame-ancestors 'none'`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`.
- Fichier `_headers` généré à chaque build (plugin Vite) et appliqué par Cloudflare à toutes les pages, `/t/:code` compris ; cache d'un an pour `/assets/*` et `/fonts/*` (§5.8).
- Worker : CSP qui n'autorise rien sur les réponses JSON de l'API ; en-têtes complétés sur `/t/:code` s'ils manquent.
- Tests : chaque test de bout en bout échoue désormais si le navigateur bloque une ressource au nom de la CSP ; nouveaux tests des en-têtes servis (`tests/e2e/securite.spec.ts`), de la source unique et du Worker.

### Décisions (CSP, à valider)

- `_headers` est généré dans `dist/` au build, et non versionné dans `public/` comme l'indiquait l'architecture §9 : la CSP dépend de l'URL Supabase et du DSN Sentry de l'environnement construit.
- Pas de phase « Report-Only » : les 124 tests de bout en bout passent sans aucune violation dans Chrome, Turnstile, la carte PNG et les polices compris. À rejouer sur la préproduction avec le vrai widget Turnstile.

### Ajouté (base de données, J1 : schéma, RLS, soumission, statistiques)

- Migrations `0001_schema` à `0005_audit` (architecture §5.2 à §6, ADR-002 à 006) :
  - tables du catalogue, de la campagne (une ligne, fermée par défaut), des participations (une ligne par set-list, tableaux d'identifiants), des statistiques, des partages et de l'administration ; RLS sur toutes les tables, aucun droit de table pour `anon` ;
  - pseudo : normalisation et règles de format, miroir de `shared/nickname.ts` ; termes interdits en modes `word` et `substring` sur la forme comprimée, jeu initial chargé depuis `docs/moderation/termes-interdits.md` (105 termes) ;
  - fonctions publiques `get_catalog`, `get_stats`, `get_public_playlist`, `increment_share` ; `submit_playlist` réservée à `service_role`, transactionnelle et idempotente ;
  - statistiques par instantané : `refresh_stats` incrémental planifié chaque minute par pg_cron, recalcul complet après chaque exclusion ;
  - administration : `is_admin()` (admin_users et aal2 par l'API), politiques RLS, `admin_set_playlist_status`, `admin_refresh_stats_full`, `admin_export_playlists`, interdiction de supprimer un élément déjà choisi, participations immuables, journal `admin_actions` alimenté par trigger.
- Seed de développement fictif, identique à `tests/fixtures/catalog.ts`.
- Tests SQL pgTAP : 174 assertions (droits et RLS, pseudo et termes interdits, soumission, statistiques et modération, garde-fous admin), couvrant CA-06 à CA-13, CA-16 à CA-18.
- Test unitaire de cohérence entre les migrations et `shared/` (limites, seuils, codes d'erreur, règles du pseudo).

### Décisions (base de données, à valider)

- La clé d'idempotence est vérifiée **avant** les autres règles, et non après comme le décrit l'architecture §5.3 : une reprise après coupure renvoie le code déjà attribué même si la campagne a fermé ou si un titre a été désactivé entre-temps (CA-13).
- `title_search` et la forme comprimée des termes sont remplis par trigger, pas par une colonne `GENERATED` : une colonne générée vérifie les droits sur la fonction de normalisation au moment de l'écriture, ce qui bloquerait l'admin passant par l'API.
- `is_admin()` vaut aussi vrai pour une connexion SQL directe (éditeur Supabase), pour les opérations admin par console SQL du 17 au 22/12 (D-6). Par l'API, il faut `admin_users` et une session aal2.
- Un titre dont le projet est désactivé n'est plus proposé ni accepté, même s'il est lui-même actif.
- Le classement par projet nomme « Hors projet » les morceaux sans projet (RG-CAT-02) : seule chaîne destinée à l'humain produite par la base, imposée par le contrat `Stats`.
- Les classements comptent aussi les titres et guests désactivés depuis (RG-RES-01 : toutes les set-lists valides).
- Ligne de campagne créée fermée, avec le libellé provisoire « HIMRA ULTRA » : l'admin renseigne le vrai libellé et les dates avant l'ouverture.
- Code `HUTE_IDEMPOTENCY_INVALID` ajouté à `SQL_ERROR_MAP` (traduit en `validation`).
- Reportés : `admin_import_catalog` et `admin_dashboard` (interface admin, après l'ouverture), route `POST /api/submit` du Worker (tâche 1.7).

### Ajouté (Worker, J3 : aperçu de /t/:code)

- `GET /t/:code` (architecture §5.7.1, §5.8 et §8.3, CA-15) : la page de la SPA, avec un `<title>` et des balises Open Graph et Twitter qui ne reprennent que le pseudo de l'auteur (« La set-list de … ») et l'image de campagne (RG-PUB-04). Le pseudo est lu par `get_public_playlist` et gardé 60 s dans le cache du point de présence.
- Code mal formé, set-list inconnue ou exclue, base injoignable : page générique, toujours 200 ; la SPA affiche ensuite l'écran « introuvable ». `X-Robots-Tag: noindex` sur toutes ces pages (RG-PUB-03), `Cache-Control: no-cache`.
- 13 tests de la route.

### Décisions (aperçu de /t/:code, à valider)

- Balises insérées par traitement de texte du `index.html` (dont nous maîtrisons la forme), et non par `HTMLRewriter` comme le prévoit l'architecture §5.1.1 : `HTMLRewriter` n'existe que dans le runtime Cloudflare, ce chemin n'aurait donc jamais été testé en CI.
- L'aperçu est mis en cache 60 s même pour une set-list inconnue ou exclue (décision du 26/11 sur la durée).
- **À fournir** : l'image `public/og-default.png` (1200 × 630, 300 Ko au plus, architecture §9) n'existe pas encore. Tant qu'elle manque, l'aperçu WhatsApp s'affiche sans image.

### Ajouté (Worker, J1 : POST /api/submit)

- Route `POST /api/submit` (architecture §5.1, §5.7.1 et §8.1, ADR-005) : gardes (`Content-Type` JSON, `Origin` en liste blanche, corps de 4 Ko au plus lu en flux, champ piège), puis Turnstile (`siteverify`, délai de 3 s, action `submit` et nom d'hôte vérifiés), puis le schéma Zod partagé, puis `submit_playlist` avec la clé secrète (délai de 5 s). Réponse `201 { code }` pour une création, `200 { code }` pour une répétition idempotente.
- Modules `errors.ts` (corps `ApiErrorBody` unique, statut tiré de `HTTP_STATUS`), `db.ts` (client PostgREST, traduction des codes `HUTE_*` avec leurs champs et identifiants), `guards.ts`, `turnstile.ts`, `log.ts` (une ligne JSON par requête, sans IP, pseudo, corps ni secret).
- En-têtes des réponses de l'API : `no-store`, `nosniff`, `no-referrer`, `same-origin`, `noindex`, et `x-request-id` (dérivé de `cf-ray`).
- Les routes `/api/*` inconnues renvoient maintenant le corps d'erreur normalisé (`not_found`) ; `GET /api/submit` renvoie 405.
- 31 tests de la route (succès, idempotence, gardes, Turnstile, schéma, traduction des refus SQL, journaux).

### Décisions (Worker, à valider)

- Turnstile injoignable renvoie `503 unavailable` (le fan peut réessayer), et non `403 verification` : rien n'est enregistré dans les deux cas.
- L'adresse IP du fan n'est pas transmise à `siteverify` (paramètre facultatif), conformément à « aucune IP » (ADR-005).
- Un jeton n'est accepté que pour le nom d'hôte du Worker ou d'une origine de `ALLOWED_ORIGINS`. Le widget Turnstile de préproduction doit donc être déclaré pour le nom de domaine de `hute-staging`.
- La clé secrète Supabase récente (`sb_secret_…`) est envoyée dans `apikey` seul ; l'ancienne clé JWT `service_role` l'est aussi en `Authorization: Bearer`.

### Modifié

- CI et déploiement : la version de prévisualisation et le déploiement de préproduction sautent avec un avertissement tant que les secrets et variables de l'environnement GitHub `staging` sont absents, au lieu d'échouer.

### Recette du front (phase 9)

- Cahier de recette `docs/recette/recette-front.md` :
  - matrice des critères CA et CA-NF avec leur preuve ;
  - mesures Lighthouse et budgets ;
  - défauts corrigés ;
  - plan de tests sur appareils réels, protocole du test avec 5 fans ;
  - ce qui manque avant l'ouverture, et qui doit le fournir.
- Tests de recette de bout en bout (`tests/e2e/recette.spec.ts`), 21 tests de plus (115 au total) :
  - ordre réordonné au clavier égal à l'ordre déposé (CA-05) ;
  - participation sans guest (CA-07) ;
  - campagne close, côté catalogue et côté serveur (CA-11) ;
  - coupure réseau puis rechargement, sélection intacte et même clé (CA-13) ;
  - parcours complet au clavier seul (CA-NF-04) ;
  - 12 pages sur 7 largeurs, de 320 à 1 440 px (CA-NF-08) ;
  - animations réduites (CA-NF-10) ;
  - stabilité de la mise en page, CLS (CA-NF-01).
- `public/robots.txt` (sprint 3.3). `/t/` reste lisible par le robot d'aperçu de WhatsApp. Le sitemap et le retrait du `noindex` attendent l'adresse définitive.
- Cahier de recette mis à jour après l'intégration du back dans `develop` (29/11) :
  - recette rejouée sur `develop` (front et back réunis) : `npm run ci` vert (296 tests) et 115 tests de bout en bout verts ;
  - critères qui relèvent du serveur reliés aux tests SQL et du Worker ;
  - ce qui manque avant l'ouverture : livré par le back d'un côté, reste à faire de l'autre (préproduction, image d'aperçu, CSP, build Cloudflare).

### Corrigé (front, phase 9)

- Page partagée : débordement horizontal de 16 px à 360 px.
- Décalages de mise en page à l'arrivée des données sur ordinateur : page partagée (CLS 0,33) et résultats (0,18).
- `Button` : la taille `compact` garde la cible tactile de 48 px de la DA. `ButtonLink` accepte aussi `size`.
- Le budget « chargement initial » compte les chunks préchargés par l'entrée.
- Deux tests instables : appui sur Tab avant le premier rendu, clic avant la fin d'une navigation.

### Ajouté (front, phase 8 : page publique, résultats, pages légales)

- Set-list partagée `/t/:code` conforme aux maquettes 07 et 07b (UC-10, RG-PUB-01 à 04) : « La set-list de {pseudo} », date de dépôt, feuille complète, guests présentés comme des souhaits (RG-GST-05), barre collante « Composer ma set-list » et « Partager » (partage natif, sinon copie du lien, compté par canal). Campagne close : « Voir les résultats ». Set-list exclue, inconnue ou code mal formé : « Cette set-list n'est plus disponible », avec les mêmes boutons que la confirmation.
- Résultats `/resultats` conformes aux maquettes 08, 08b et 11 (UC-09, RG-RES-01 à 07) :
  - tuiles « set-lists » et « titres choisis », onglets ARIA « Titres » et « Guests » (flèches, Début, Fin), gardés dans l'adresse (`?onglet=guests`) ;
  - top 10 en barres, les 3 premiers mis en avant par la taille, barres proportionnelles au premier, chiffres écrits en clair ;
  - titres d'ouverture (top 5 en position 1), classement par projet au-delà de 50 set-lists ;
  - « Mis à jour à 21:42 » et « Actualiser » ; relecture toutes les 60 s tant que l'onglet est visible ; un rafraîchissement raté garde les derniers chiffres avec la mention « Hors connexion » ;
  - sous 10 set-lists : « Les premiers résultats arrivent bientôt » avec le compteur ;
  - phrase de transparence (RG-RES-07) et barre collante avec le compteur et « Composer » (« Partager » si la campagne est close).
- Pages légales conformes aux maquettes 14, 15 et 16 : mentions légales, confidentialité, conditions. Les éléments que seul le porteur peut fournir (éditeur, directeur de la publication, adresses des hébergeurs, contact, date de mise à jour) restent en ambre. La version affichée est celle de la campagne (RG-JUR-02). Textes dans `lib/messages.legal.fr.ts`, chargés seulement avec ces pages.
- 404 conforme à la maquette 12 ; bandeau « Hors connexion » (maquette 11) sur toutes les pages.
- Carte de 11 à 20 titres alignée sur la maquette 18 : titre sur une ligne, 2 colonnes, corps réduit, sans halo.
- Seconde vague des maquettes (page 2 de Figma) exportée dans `docs/maquettes/png/` (12 à 18).
- `npm run dev:mock` sert `/t/:code` sans Worker.
- Budgets : le contrôle mesure maintenant tout le chargement initial (script d'entrée et chunks préchargés) : 95,5 Ko sur 110 Ko ; résultats 3,0 Ko sur 15 Ko.
- Tests : 18 tests unitaires de plus (245 au total) et 26 tests de bout en bout de plus (94 au total), dont axe sur la page publique, les résultats, les pages légales et la 404.

### Décisions (front, phase 8, à valider)

- La page hors ligne (maquette 13) et la carte story 1 080 × 1 920 (maquette 17) ne sont pas faites : elles arrivent avec la PWA (v1.1, D-7) et en priorité C.
- « Résultats » est surligné dans l'en-tête quand on est sur la page (la maquette le laisse en gris).
- Pourcentages arrondis à l'unité, comme sur les maquettes 08 et 08b (« 25 % »).
- La maquette 08b ne montre pas les tuiles sur l'onglet Guests : elles restent affichées, au-dessus des deux onglets.

### Ajouté (front, phase 6 : confirmation, carte et partage)

- Page `/merci/:code` conforme à la maquette 06 (DA §7.5, UC-07) :
  - « C'est déposé », « Ta set-list est sur scène. », halo de scène ;
  - feuille « La set-list de {pseudo} » avec les 5 premiers titres, puis « + n autres titres », un bouton qui déplie toute la set-list (tout le contenu de la carte reste lisible en texte, DA §10) ;
  - souche de billet avec le code et « Copier » ;
  - séquence d'arrivée en CSS (feuille posée, gaffer, souche) : 860 ms, rien de bloqué ; fondus seuls en `motion-lite`, rien avec `prefers-reduced-motion` ;
  - « Voir les résultats » et « Recommencer une set-list » (brouillon vide, nouvelle clé).
- Juste après le dépôt, la feuille s'affiche sans attendre le réseau (état de navigation, qui survit au rechargement). Ouverte par l'adresse seule (autre appareil, lien copié), la page se charge par le code ; code inconnu, mal formé ou set-list exclue : « Cette set-list n'est plus disponible. » (RG-PUB-02).
- Barre de partage (DA §5 « ShareBar ») : « Partager sur WhatsApp » avec le texte prérempli et le lien (RG-PAR-02), « Partager » seulement si le navigateur sait le faire (avec l'image quand c'est possible), « Image » et « Lien », toujours présent. Chaque appui est compté par canal, sans attendre (RG-PAR-03).
- Carte 1 080 × 1 350 conforme à la maquette 09 (RG-PAR-01, RG-PAR-04, RG-JUR-01) : campagne, pseudo à taille ajustée (24 caractères tiennent sur une ligne), titres numérotés et « feat. », casting, lien court, mention d'indépendance. Au-delà de 10 titres, 2 colonnes. Rendue hors écran puis exportée en PNG par html-to-image, chargé à la demande ; préparée en arrière-plan après l'animation, pour que le partage natif reste dans le geste du fan (Safari).
- `Button` : taille `compact` (44 px), pour la rangée de 3 boutons de la maquette 06. « feat. » en demi-gras sur la feuille compacte (maquettes 05 et 06).
- Mode maquette : les set-lists déposées sont relues par `get_public_playlist` (rechargement de la confirmation, future page `/t/:code`).
- Budgets : carte PNG 5,0 Ko sur 15 Ko, confirmation 4,1 Ko sur 15 Ko (contrôlés en CI).
- Tests : 17 tests unitaires de plus (227 au total) et 10 tests de bout en bout de plus (68 au total), dont un vrai PNG décodé (1 080 × 1 350), le comptage par canal et axe.

### À faire côté base (pour l'équipe back-end)

- `get_public_playlist` : ajouter `featuredArtists` à chaque titre (`shared/api-types.ts`, ajouté le 28/11). Sans lui, la confirmation ouverte par le code et la page publique n'affichent pas les « feat. ».

### Décisions (front, phase 6, à valider)

- La carte imprime le vrai domaine du site (« hote/t/CODE ») là où la maquette 09 met « …/t/CODE » : un fan doit pouvoir taper le lien.
- Nom du fichier : `ma-set-list-{code}.png` (le code ne contient que des caractères sûrs).
- Texte WhatsApp : « Ma set-list pour HIMRA à Ebimpé est déposée. Compose la tienne : {lien} ».
- La carte story 1 080 × 1 920 (priorité C, maquette 17) n'est pas faite.

### Ajouté (front, phase 5 : étapes Guests et Récap, dépôt)

- Étape Guests conforme aux maquettes 04 et 04b (UC-05) :
  - grille de cartes (2 colonnes sur mobile, 3 sur tablette, 4 sur ordinateur), monogramme ou portrait autorisé, compteur `n / 5`, sous-titre « souhaits de fans » (RG-GST-05) ;
  - carte choisie : contour rouge, bande de gaffer qui tombe, « Dans mon casting », `aria-pressed` ;
  - casting complet : cartes restantes désactivées avec la raison écrite et liée (CA-06) ; on peut toujours retirer ;
  - barre collante « Passer cette étape » et « Continuer » ; sans guest, la participation reste possible (CA-07) ;
  - aucun guest actif : l'étape est sautée (UC-05, 1a), sans boucle quand on revient du récapitulatif ;
  - arrivée directe depuis l'accueil avec une set-list vide : le bouton devient « Choisir mes titres ».
- Étape Récap conforme aux maquettes 05 et 05b (UC-06) :
  - feuille figée dans l'ordre choisi, « Mon casting », liens « Modifier les titres » et « Modifier les guests » ;
  - champ « Ton pseudo » : seule donnée demandée (RG-JUR-03), compteur `9 / 24` dans le champ, aide, erreur jugée en quittant le champ puis à chaque frappe (architecture §4.7) ;
  - phrase de consentement avec les liens vers les conditions et la notice ;
  - champ piège invisible (RT-6) et Turnstile invisible, chargé seulement à cette étape ;
  - bouton « Déposer ma set-list » collant, « Envoi… » pendant l'envoi, double appui ignoré (6f) ;
  - refus traités sans perdre la set-list : pseudo refusé sous le champ avec le focus (6a), élément devenu inactif retiré d'un appui avant un nouvel envoi (6b), campagne close avec un lien vers les résultats (6c), vérification anti-robot (6d), réseau ou service indisponible avec « Réessayer » et la même clé d'idempotence (6e), notice mise à jour ;
  - succès : brouillon effacé, nouvelle clé (RG-BRO-02), puis `/merci/:code`. Rien ne célèbre avant la réponse du serveur (RG-VAL-07).
- `shared/nickname.ts` : nettoyage et règles du pseudo (RG-PSE-02, 03, 07), communs au navigateur et au Worker, avec des clés de message (`phone`, `link`, `email`…) que le Worker peut renvoyer dans `error.fields.nickname`.
- `shared/schemas.ts` : `SubmissionSchema` (Zod mini), identique navigateur et Worker ; une erreur de compilation signale tout écart avec `SubmitRequest`.
- `features/submit` : `sendSubmission` (vérification, jeton, clé marquée, envoi), `useSubmit`, chargeur Turnstile (jeton à usage unique, réinitialisé à chaque envoi).
- Mode maquette : `/api/submit` simulé (schéma partagé, idempotence, « officiel » refusé), Turnstile factice, refus forcés avec `HUTE_MOCK_ENVOI` (`bloque`, `verification`, `inactif`, `clos`, `notice`, `indisponible`).
- Chunk du parcours : 32,5 Ko compressés sur 60 Ko (Récap 11,3 Ko avec Zod mini et Turnstile).
- Tests : 83 tests unitaires de plus (210 au total) et 16 tests de bout en bout de plus (58 au total), dont le parcours complet de l'accueil à la confirmation, le double appui, la reprise après coupure avec la même clé, et axe sur les deux étapes.

### À faire côté Worker et base (pour l'équipe back-end)

- Le Worker peut reprendre `shared/schemas.ts` et `shared/nickname.ts` tels quels. Pour un pseudo invalide, renvoyer `{ code: 'validation', fields: { nickname: nicknameIssue(…) } }` : le navigateur affiche le message précis.
- `normalize_nickname` (SQL) doit aussi remplacer l'apostrophe typographique (’) par l'apostrophe droite, comme `normalizeNickname`. Le navigateur envoie déjà le pseudo nettoyé.
- CSP (`shared/security-headers.ts`, pas encore écrit) : autoriser `https://challenges.cloudflare.com` en `script-src` et en `frame-src` pour Turnstile.
- Le navigateur envoie `action: 'submit'` à Turnstile : le Worker doit vérifier cette action et le `hostname`.

### Décisions (front, phase 5, à valider)

- « Passer cette étape » vide le casting avant d'aller au récapitulatif (UC-05, 3a : « il continue sans guest »). « Continuer » garde le casting.
- Monogramme des guests : les deux premières lettres du nom, comme la maquette 04 (« La Fouine » → « LA »).
- RG-PSE-07 appliquée à la lettre : 8 chiffres ou plus, séparés ou non, sont refusés, y compris une date (« Ultra 2026-12-26 »).
- Sur ordinateur, le récapitulatif passe sur 2 colonnes (feuille à gauche, pseudo et dépôt à droite) : pas de maquette dédiée.
- Bouton en cours d'envoi à 85 % d'opacité (maquette 05b), distinct du bouton désactivé (40 %).

### Ajouté (front, phase 4 : étape Morceaux et set-list)

- Étape Morceaux conforme aux maquettes 02, 02b, 03 et 10 :
  - recherche sans accents (CA-02), pastilles par projet, « Hors projet » et type, gardées dans l'adresse, « Effacer les filtres » ;
  - liste groupée par projet avec intertitre collant, pochette ou monogramme, lignes « + Ajouter » et « ✓ Ajouté » (aria-pressed) ;
  - états : silhouettes de chargement, recherche sans résultat, « Set-list pleine » (CA-03), erreur de chargement avec « Réessayer », titre devenu indisponible retiré du brouillon avec un message (UC-08).
- Set-list réordonnable (UC-04, CA-05) : glisser-déposer tactile, souris et clavier (dnd-kit), boutons Monter, Descendre et Retirer, annonces en français, focus qui suit le titre déplacé ou retiré.
- Mobile : tiroir « Ma set-list » (barre repliée avec compteur et « Continuer », panneau `<dialog>` avec « Réduire la set-list »). Ordinateur (≥ 1024 px) : feuille de papier collante à droite. Une seule des deux versions est rendue.
- « Continuer » bloqué tant que la set-list est vide (CA-04), avec la raison écrite.
- En-tête d'étape aligné sur la maquette : flèche retour, « 1 / 3 · MORCEAUX », « HIMRA ULTRA » sur ordinateur.
- Chunk de l'étape : 21,8 Ko compressés (budget de composition de 60 Ko, contrôlé en CI).
- Tests : 11 tests unitaires de l'étape et 12 tests de bout en bout (dont la réorganisation au clavier et sa conservation après rechargement, axe tiroir ouvert).

### Décisions (front, phase 4, à valider)

- Boutons Monter, Descendre et Retirer gardés sur la feuille de l'ordinateur, absents de la maquette 10 : ils sont l'alternative accessible au glisser-déposer exigée par UC-04 (1a).
- Boutons du tiroir de 36 px, comme la maquette 03, en dessous des 48 px de la DA (§4) mais au-dessus du minimum WCAG 2.2 (24 px). Pastilles de 36 px avec une zone tactile étendue à 48 px.
- Pastille sélectionnée en papier (maquette), et non en rouge comme le prévoyait la DA (§5).
- Tablette (768 à 1023 px) : tiroir comme sur mobile, au lieu du panneau latéral décrit par la DA (§9).
- Titre devenu indisponible : le message donne le nombre de titres retirés, pas leur nom, que le brouillon ne garde pas.

### Ajouté (front, phase 3 : accueil)

- Accueil conforme aux maquettes 01, 01b et 01c, mesurées au pixel sur la copie Figma :
  - ouverture : date, titre de campagne à 88 px sur mobile (120 px sur ordinateur), promesse, accroche, compteur réel, bouton principal, lien vers les résultats, mention d'indépendance. Visible sans défiler à 360 × 640 (CA-01) ;
  - feuille d'exemple tirée du catalogue réel (rien n'est inventé, RG-CAT-07) ;
  - tribune : top 3 des titres en banderoles avec leur part, top 3 des guests, ou message d'attente sous 10 set-lists (RG-RES-04) ;
  - casting en banderole sur deux lignes, avec la liste complète en texte pour les lecteurs d'écran, et le bouton « Choisir mes guests » ;
  - rappel « À toi de composer » ;
  - barre d'action collante, qui apparaît après l'ouverture et disparaît sur le pied de page ;
  - variante campagne close : les résultats passent devant (RG-CAM-02).
- Motion en CSS pur (D-7) : révélation du titre à la première visite de la session, titre et halo au défilement, entrée de la feuille et du gaffer, déroulé des barres, glissement du casting au rythme du défilement. Uniquement si `animation-timeline` est géré ; rien ne bouge avec `prefers-reduced-motion` ; fondus seuls en `motion-lite`.
- Compteur animé une seule fois ; seule la valeur finale est annoncée (`aria-live`). Aucun faux chiffre : « … » tant que le serveur n'a pas répondu.
- Composant `SetlistSheet` (feuille figée), réutilisable pour le récapitulatif, la confirmation, la carte et la page publique. Hook `useStats`.
- En-tête (« HIMRA ULTRA », « Résultats » discret) et pied de page (fond Plateau, liens en ligne, nom complet) alignés sur la maquette.
- Mode maquette : `npm run dev:mock` (données fictives servies par le serveur de dev, scénarios `HUTE_MOCK`) et `npm run build:mock`, utilisé par la CI de bout en bout, dont Playwright intercepte les appels.
- Écrans de la première vague exportés en PNG dans `docs/maquettes/png/`.
- Tests : 10 tests unitaires de l'accueil et 6 tests de bout en bout (CA-01, axe, barre collante, campagne close, attente, panne sans faux chiffre), sur mobile et ordinateur.

### Décisions (front, phase 3, à valider)

- Tailles relevées sur la maquette, plus grandes que l'échelle de la DA (§3.1) : titre de campagne 88 px, titres de séquence 44 et 52 px, rappel et titre « close » 64 px, compteur 44 px. Ajoutées comme tokens (`text-hero`, `text-section`, `text-recall`…).
- Top 3 de l'accueil livré dès l'ouverture, alors que D-7 le reportait en v1.1 : il figure dans la maquette validée et réutilise la lecture `get_stats` du compteur. Il tient dans une section isolée, facile à retirer.
- La révélation « par masque » du titre anime `clip-path` (annotation de la maquette), seule exception à la règle « transform et opacity » de la DA (§8.1) : une fois par session, sur 3 mots, 1 s au plus.
- Milliers séparés par une espace insécable normale plutôt que l'espace fine du français, presque invisible en Instrument Sans à 13 px (la maquette affiche « 1 204 »).
- Mention d'indépendance courte sous le bouton de l'ouverture, comme sur la maquette ; la mention complète (RG-JUR-01) reste dans le pied de la même page.
- `.env.mock` est versionné : il ne contient que des valeurs fictives et publiques.

### Ajouté (front, phase 2 : logique du catalogue et du brouillon)

- `features/catalog` : recherche en mémoire insensible à la casse, aux accents et aux ligatures (« eclate » trouve « Éclaté », « coeur » trouve « Cœur »), tous les mots exigés ; filtres par projet (dont « Hors projet ») et par type, sérialisés dans l'adresse (`?projet=…&type=…`) ; regroupement par projet ; `useCatalog` et `useCampaign` (une seule requête `get_catalog` partagée, 10 min de validité), limites de la campagne, identifiants actifs.
- `features/draft` : règles pures (ajout en fin de liste, doublon et 21e titre refusés, renumérotation, déplacement, 0 à 5 guests, continuer seulement avec 1 titre au moins), retrait des éléments devenus inactifs avec la liste de ce qui a été retiré ; persistance `hute:draft:v1` vérifiée à la lecture (un brouillon illisible est abandonné), écrite au plus toutes les 300 ms et forcée quand la page est quittée ; repli en mémoire en navigation privée ; `useDraft` et `useMarkDraftStarted` (D-2).
- 47 tests unitaires (CA-02, CA-03, CA-04, CA-06, CA-07, UC-08, RG-BRO-01 à 03).

### Décisions (front, phase 2, à valider)

- Pas de `CampaignProvider` : le cache de `useResource` partage déjà une seule lecture du catalogue entre tous les écrans. `useCampaign()` donne l'état de la campagne.
- Clé d'idempotence : elle reste la même pour un simple « Réessayer » (CA-12, CA-13), mais change si le brouillon est modifié après un envoi dont la réponse n'est pas arrivée. Sinon, le serveur renverrait le code de l'ancienne version. Champ `keyUsed` ajouté au brouillon v1, compatible (absent vaut faux).
- Type `CampaignLimits` placé dans `shared/api-types.ts`, utilisé par les deux features sans import croisé.

### Ajouté (front, phase 1 : fondations du parcours fan)

- Contrats partagés `shared/api-types.ts` (`Catalog`, `Stats`, `PublicPlaylist`, `SubmitRequest`) et `shared/errors.ts` (catalogue unique des codes, statuts HTTP, codes `HUTE_*`), d'après l'architecture §5.5 et §5.7.
- Données fictives conformes aux contrats (`tests/fixtures/`) : catalogue, résultats sous et au-dessus des seuils, set-list publique.
- Design system en code : tokens de la DA (couleurs, échelle typographique mobile et ordinateur, rayons, ombre, courbes et durées), valeurs par défaut de Tailwind retirées, variante `motion-full` et classe `motion-lite` pour les appareils modestes.
- Polices auto-hébergées Big Shoulders Display (800, 900) et Instrument Sans (400, 600), sous-ensemble latin, licence OFL : 61,4 Ko pour un budget de 120 Ko. Préchargement des deux polices du premier écran.
- Matières : grain SVG inline, bandes de gaffer, bord perforé, halo unique.
- `lib/` : client HTTP sans supabase-js (`rpc`, `apiPost`, délai de 10 s, `Result`), textes centralisés (`messages.fr.ts`), stockage local sûr, formats fr-CI, observabilité (Sentry chargé après le rendu), hook `useResource`.
- Routeur et mises en page publique et parcours (lien d'évitement, en-tête d'étape, mention d'indépendance), focus sur le titre à chaque changement de page, écran de repli « Recharger », page 404. Les écrans encore à faire affichent une page provisoire.
- Composants : Button, ButtonLink, Counter, FilterChips, SearchField, Field, Skeleton, EmptyState, Banner, Toast, StatTile, BottomSheet (`<dialog>` natif), Tape, Icon.
- Tests : 59 tests unitaires et 18 tests de bout en bout (axe sur les nouvelles routes, clavier, focus, polices, aucun défilement horizontal à 360 px). Budget des polices contrôlé en CI.

### Décisions (front, phase 1, à valider)

- React Router en mode déclaratif (`<Routes>` et `React.lazy`) plutôt qu'en mode « données » : 18 Ko compressés de moins dans le chunk d'entrée (83,7 Ko contre 101,6 Ko). Aucun loader n'est nécessaire, les données passent par des hooks (architecture §4.4).
- Sentry chargé par imports nommés : 31 Ko compressés au lieu de 143 Ko (Replay et Feedback écartés). Sentry 11 remplace `sendDefaultPii` par `dataCollection`, entièrement désactivé.
- Big Shoulders Display n'a pas de chiffres tabulaires (vérifié). Les codes et les données s'affichent en Instrument Sans, qui en a. Les compteurs restent en Big Shoulders, sans ajouter JetBrains Mono (repli prévu par la DA §3).
- Instrument Sans n'a pas de petites capitales : les libellés passent en capitales espacées, sans petites capitales simulées.
- Champ `featuredArtists` ajouté au contrat `Catalog` (affichage « feat. … » des maquettes), absent du contrat §5.7.2 d'origine : `get_catalog` doit l'exposer.
- La CSP devra autoriser `img-src data:` (grain du fond, et carte PNG à venir).

### Ajouté (sprint 0, socle)

- Dépôt initialisé : React 19, TypeScript 6 strict, Vite 8, Tailwind 4, versions exactes épinglées.
- Arborescence conforme à l'architecture §9 et règles d'import entre dossiers vérifiées par ESLint.
- Worker Cloudflare minimal : `/api/health`, routes `/api/*` et `/t/*` exécutées en premier, le reste en statique.
- Supabase local : configuration, migration initiale (schéma `private`, extension `unaccent`), test SQL de fumée.
- CI GitHub Actions : lint, format, types, tests unitaires et Worker, tests SQL, build, budgets de taille, recherche de secrets, audit, bout en bout avec axe, version de prévisualisation.
- Déploiement automatique de la préproduction sur `main`, avec smoke test et rollback.
- ADR 001 à 009, README, `.env.example`.
- Page provisoire en `noindex`, retirée à l'ouverture.

### Décisions

- ADR-009 : la préproduction est un Worker distinct (`hute-staging`), pour ne jamais partager les secrets de production.
- Budget CSS initial fixé à 30 Ko compressés (non chiffré dans l'architecture, à confirmer au sprint 1).
- `@types/node` 24.19.2 ajouté (types des scripts de build), absent de la liste §10.