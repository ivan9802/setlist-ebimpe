# Campagne « Les 33 défis d'Ebimpé » (16 → 26/12/2026)

Rédigé le 16/12/2026. Calendrier **validé par le porteur le 16/12/2026**, avec un démarrage le 16. Il est intégré en **préproduction uniquement** (voir G). La production n'a pas été touchée.

Conventions :
- « **ULTRA** » désigne les participations déposées dans l'application, c'est-à-dire les préférences des participants et non celles de tous les fans.
- « Spotify », « Apple Music », « YouTube » et « Shazam » sont des indicateurs distincts, jamais additionnés.

---

## A. Inventaire du projet

### A.1 Ce que le moteur de défis sait faire (code et migrations en préproduction)

| Capacité | État | Référence |
|---|---|---|
| Vote (`poll`) sur des **titres** ou des **guests** du catalogue | Oui | ADR-017, `20261213000100_defis_configurables.sql` |
| Choix unique ou multiple, de 1 à 60 options, avec un minimum et un maximum de sélections | Oui | `challenges_selection_check` |
| Défi set-list (`setlist`, axé titres ou guests) | Oui, un seul actif à la fois (série `setlist`) | ADR-013 |
| Plusieurs défis actifs en même temps | Oui, **un par série** (`series_key`) | ADR-013 |
| Options en texte libre (ville, ambiance…), QCM avec bonne réponse, réponse ouverte | **Non** | Options limitées aux tables `tracks` et `guests` |
| Champs éditoriaux | `title` (3 à 80 caractères) et `description` (1 à 400 caractères, utilisée comme question) | `20261206000100_challenges.sql` |
| Résultats | Visibles **en direct** dès 10 participations (retard de 15 s au plus) | ADR-019 |
| Votes répétés | Autorisés (chaque vote compte), Turnstile, 300 votes par minute et par IP | ADR-016 |
| Cartes de partage | Deux modèles génériques : personnelle (choix et pseudo facultatif) et collective (classement) ; formats 4:5, 9:16 et 1:1 | ADR-020, DEF-27 |
| Configuration après publication | Figée : type, série, options et règle | ADR-015, ADR-017 |

### A.2 Catalogue musical (production, API publique, 16/12/2026)

202 titres actifs : 95 solos, 100 collaborations et 7 freestyles, dont 198 avec pochette. Les 9 albums et EP sont les suivants (sélections des ULTRA par projet) :

| Projet | Année | Titres | Sélections ULTRA |
|---|---|---|---|
| SORRY I'M BAD | 2026 | 17 | 16 347 |
| JEUNE & RICHE | 2024 | 25 | 15 231 |
| DACHIBA KOUMGBA TCHAIBA | 2025 | 26 | 8 769 |
| BIG AKA 4 AKA KAI (EP) | 2025 | 9 | 7 769 |
| IDK2 | 2023 | 19 | 7 567 |
| Hors projet | 2018 à 2026 | 59 | 7 342 |
| 1X | 2023 | 15 | 6 052 |
| Ivoire Drill King | 2021 | 9 | 450 |
| Omega | 2018 | 14 | 296 |
| Brutal | 2019 | 9 | 206 |

**Écart préproduction / production :** 13 titres hors album n'existent qu'en production : GNAGAMI, C'est pas un jeu, Birdman & Weezy, WAWA, BEDO, FO, Legend, Assaut, ANYTHING, Ça mousse, DÉCALÉ TRAP, Coupé Décalé, Dohi Tala. Voir F.6.

### A.3 Guests

- 51 guests actifs, tous avec un portrait validé (préproduction et production alignées le 16/12).
- 49 d'entre eux apparaissent dans au moins un featuring du catalogue (matrice en D). DMC SOUTH et Jeune Morty n'en ont aucun.
- 7 guests sont désactivés faute de portrait autorisé : Booskap, Izi Life, Joe Young, Liim's, OZAKI & Blitza, Zlatan & BabyDaiz, et Kwaku DMC, Reggie, O'Kenneth & Beeztrap KOTM. Ils ne peuvent pas servir d'options.

### A.4 Données communautaires (production, `/api/stats`, calculées le 16/12/2026 à 13:40 UTC)

- **3 746 set-lists** et **70 029 titres choisis**. **1 casting** sans set-list : la fonctionnalité est ouverte depuis le 16/12.
- **Top 10 des titres choisis par les ULTRA :**

| Rang | Titre | Sélections |
|---|---|---|
| 1 | DJOROBITE | 2 576 |
| 2 | BANGER | 2 151 |
| 3 | NUMBER ONE | 1 883 |
| 4 | PLUS DE LOVE | 1 729 |
| 5 | DAGBACHI | 1 708 |
| 6 | BARA BARA | 1 669 |
| 7 | Inch'Allah | 1 577 |
| 8 | YOROBO DRILL ACTE 3 | 1 553 |
| 9 | CANALISER | 1 451 |
| 10 | BITCH & MONEY | 1 364 |

- **Ouvertures préférées :** Coulibaly & Diabaté, Tiens Ça Là-Bas, BANGER, Top Boy, Pitbull.
- **Guests :** le classement est vide de sens pour l'instant. Les guests n'existaient pas en production avant le 16/12.
- **Défis :** aucun en production. En préproduction, 7 défis de test ont reçu de 0 à 7 participations, ce qui ne permet aucune conclusion sur les types de questions qui engagent.
- **Non disponible publiquement :** les participations par jour et les partages par titre. Le compteur `/api/share` ne compte que les partages et n'est pas ventilé par titre. Pour les obtenir, il faut une lecture de la base de production, que seul le porteur peut faire (CLAUDE.md).

---

## B. Rapport de veille (recherches du 16/12/2026)

| Information | Source | Date ou période | Fiabilité |
|---|---|---|---|
| Himra 1er artiste le plus streamé sur Spotify en Côte d'Ivoire en **2025** | [OkayAfrica sur X](https://x.com/OkayAfrica/status/1996363283180536204) | Wrapped 2025 | Bonne (relais d'un classement Spotify) |
| Wrapped **2026** : les 5 titres locaux les plus écoutés en CI sont de Himra (BARA BARA, DJOROBITE, PLUS DE LOVE, CANALISER, STRIP) | [RTI](https://rti.info/apple-music-spotify-himra-impose-sa-loi-sur-les-plateformes-musicales/) | Wrapped 2026 (sorti le 02/12) | **Moyenne : une seule source**, à confirmer |
| 26 titres de Himra dans le Top 100 Apple Music Afrique subsaharienne | RTI (même article) | 01/01 au 11/11/2026 | Moyenne |
| 9 titres sur 10 du Top 10 Apple Music CI | [Benin Web TV](https://beninwebtv.bj/cote-divoire-himra-place-9-titres-dans-le-top-10-apple-music/) | Semaine du 07/09/2026 | Moyenne |
| SORRY I'M BAD : 17 titres, sorti le 28 ou le 29/05/2026 | [TrackMusik](https://www.trackmusik.fr/media/h/himra/actu/l-album-sorry-i-m-bad-de-himra-est-disponible), [Rapking](https://www.rapking.net/en/articles/sorry-im-bad-de-himra-le-projet-qui-change-la-donne-pour-la-drill-ivoirienne) | Mai 2026 | Bonne (la date varie d'un jour selon les sources) |
| C'EST PAS UN JEU (avec Mauvais Djo), sorti le 04/12/2026 | [Stupiddope](https://stupiddope.com/2026/12/himra-mauvais-djo-cest-pas-un-jeu-ivorian-raps-2-biggest-names-on-1-single/), [Spotify](https://open.spotify.com/track/0bRdi0cqdcC0Y0DDmOx1eE), [Rap2france](https://www.rap2france.com/news/booba-et-himra-continuent-de-sallumer-le-rappeur-ivoirien-annonce-un-feat-avec-mauvais-djo) | 04/12/2026 (03/12 sur Apple Music et Audiomack) | Bonne |
| C'EST PAS UN JEU : n° 1 d'un classement des tendances au Bénin | [YouTube Shorts](https://www.youtube.com/shorts/5YbqS1ajqOo) | 06/12/2026 | Faible (publication isolée) |
| C'EST PAS UN JEU : première diffusion radio détectée (Blackbox FM) | [RadioMonitor](https://radiomonitor.fr/musique/FR9W12656163) | 13/12/2026 | Bonne |
| BLACK OPPS de Philipayne (11 titres, sorti le 31/10/2026) ; GNAGAMI (feat. Himra) en 7e piste | [Amazon Music](https://music.amazon.fr/albums/B0HPL5W126), [Shazam](https://www.shazam.com/en-us/song/6828439101/gnagami) | 31/10/2026 | Bonne. L'album s'écrit **BLACK OPPS**, pas « BLACK OPS ». DEUX MONDES (feat. THB) n'a pas été vérifié |
| BLACK OPPS 22e du Top albums Apple Music CI | [kworb](https://kworb.net/charts/apple_a/ci.html) | Relevé non daté | Faible |
| Spotify, cumul du catalogue : NUMBER ONE (feat. Minz) ≈ 42 M d'écoutes, RASTA ≈ 9,5 M, total ≈ 380 M | [kworb](https://kworb.net/spotify/artist/39SBljHcUD66edvRmiRqlS_songs.html) | Relevé d'environ 41 jours | Moyenne (relevé ancien) |
| Spotify, albums : DACHIBA KOUMGBA TCHAIBA ≈ 90 M, SORRY I'M BAD ≈ 76 M | kworb (albums) | Même relevé | Moyenne |
| YouTube CI (classement quotidien) : NOSTALGIE 4e, FREESTYLE DRILL IVOIRE #7 6e | [kworb YouTube CI](https://kworb.net/youtube/insights/ci_daily.html) | Relevé non daté | Faible |
| Shazam CI : CANALISER 47e, PLUS DE LOVE 49e ; Apple Music CI : DJOROBITE 4e | [kworb Shazam CI](https://kworb.net/charts/shazam/ci.html), [kworb Himra](https://kworb.net/itunes/artist/himra.html) | Relevés non datés | Faible à moyenne |
| BARA BARA : 3 semaines n° 1, « 12 M de vues, 4 M de streams » | [Africa Radio](https://www.africaradio.com/podcasts/podcast-44-les-petites-histoires-de-la-musique-africaine/episode-8193-himra-trois-semaines-numero-1-la-claque-de-bara-bara/) | 03/09/2026 | Moyenne |
| DJOROBITE : clip officiel du 19/09/2026 | [YouTube](https://www.youtube.com/watch?v=YxBAoXdBtfM) | 19/09/2026 | Bonne pour la date ; nombre de vues **indisponible** (seul un agrégateur, non retenu, en donne un) |
| Concert au Stade Alassane Ouattara d'Ebimpé, samedi 26/12/2026 ; jauge annoncée de 60 000 places | [Pulse CI](https://www.pulse.ci/article/stade-debimpe-himra-vise-un-concert-historique-et-un-pari-60-000-places-en-decembre-2026-2026050800334086595), [Nouavou](https://nouavou.net/culture/himra-a-la-conquete-du-stade-olympique-d-ebimpe-un-defi-historique-pour-le-rap-ivoire-1788440613/) | Annonce de mai 2026 | Bonne pour la date ; l'heure (14 h) et les prix varient selon les billetteries |

**Non confirmé par la veille, donc non utilisé comme fait :**
- « BARA BARA, titre le plus partagé de l'année » : aucune source n'a été trouvée.
- La date de sortie et l'actualité de **Birdman & Weezy** (AsapJo), présent dans le catalogue de production : aucune source n'a été trouvée.
- La date de sortie de WAWA, d'après la page Apple Music « WAWA - Single 2026 ». Le titre est daté de 2026, sans date précise.
- Les tendances TikTok : aucune donnée fiable. Une vidéo isolée ne prouve pas une popularité.
- Les données Cauri Charts, Chartmetric (accès payant), Boomplay et Rapedia CI : rien d'exploitable n'a été trouvé.

---

## C. Classement musical documenté

| Morceau | Spotify | YouTube | Shazam / Apple Music | Actualité | ULTRA (rang) | Fiabilité |
|---|---|---|---|---|---|---|
| DJOROBITE | Wrapped 2026 CI local : 2e (RTI) | Clip du 19/09/2026 ; vues indisponibles | Apple Music CI : 4e (kworb) | Clip récent | **1er** (2 576) | Bonne (ULTRA), moyenne (plateformes) |
| BARA BARA | Wrapped 2026 CI local : **1er** (RTI) ; ≈ 8 M d'écoutes | « 12 M de vues » (Africa Radio, 09/2026) | Données indisponibles | 3 semaines n° 1 (09/2026) | 6e (1 669) | Moyenne |
| NUMBER ONE (feat. Minz) | ≈ 42 M, 1er du catalogue (kworb) | Données indisponibles | Données indisponibles | EP BIG AKA 4 AKA KAI (2025) | 3e (1 883) | Moyenne |
| PLUS DE LOVE | Wrapped 2026 : 3e (RTI) | Données indisponibles | Shazam CI : 49e | — | 4e (1 729) | Moyenne |
| CANALISER | Wrapped 2026 : 4e (RTI) | Données indisponibles | Shazam CI : 47e | — | 9e (1 451) | Moyenne |
| STRIP (feat. Gazo) | Wrapped 2026 : 5e (RTI) | Données indisponibles | Données indisponibles | — | Hors top 10 | Moyenne |
| RASTA (feat. La Rvfleuze) | ≈ 9,5 M, 2e du catalogue (kworb) | Données indisponibles | Données indisponibles | — | Hors top 10 | Moyenne |
| BANGER | Données indisponibles | Données indisponibles | Données indisponibles | — | **2e** (2 151) | Bonne (ULTRA) |
| DAGBACHI | Données indisponibles | Données indisponibles | Données indisponibles | — | 5e (1 708) | Bonne (ULTRA) |
| Inch'Allah | Données indisponibles | Données indisponibles | Données indisponibles | — | 7e (1 577) | Bonne (ULTRA) |
| YOROBO DRILL ACTE 3 | Données indisponibles | Données indisponibles | Données indisponibles | — | 8e (1 553) | Bonne (ULTRA) |
| C'est pas un jeu (feat. Mauvais Djo) | Données indisponibles | Tendance au Bénin (publication isolée) | Données indisponibles | **Sortie le 04/12/2026** ; radio dès le 13/12 | Hors top 10 | Bonne (sortie) |
| GNAGAMI (Philipayne feat. Himra) | Données indisponibles | Données indisponibles | BLACK OPPS 22e albums Apple Music CI | **Sortie le 31/10/2026** | Hors top 10 | Bonne (sortie) |
| NOSTALGIE | Données indisponibles | YouTube CI quotidien : 4e (relevé non daté) | Données indisponibles | Single du 14/11/2025 | Hors top 10 | Faible |

**Les trois groupes :**
- **A, les incontournables** (forts à la fois sur les plateformes et chez les ULTRA) : DJOROBITE, BARA BARA, NUMBER ONE, PLUS DE LOVE, CANALISER.
- **B, les tendances** (actualité récente) : C'est pas un jeu, GNAGAMI, STRIP, NOSTALGIE (à confirmer), WAWA (2026, date à confirmer).
- **C, les favoris des ULTRA** (forts dans l'application, absents des tops des plateformes trouvés) : BANGER, DAGBACHI, Inch'Allah, YOROBO DRILL ACTE 3, BITCH & MONEY, et les ouvertures de l'album 1X (Coulibaly & Diabaté, Tiens Ça Là-Bas, Top Boy, Pitbull).

**L'écart qui nourrit la campagne :** BANGER (2e chez les ULTRA) et DAGBACHI (5e) n'apparaissent dans aucun top des plateformes trouvé. À l'inverse, STRIP (5e du Wrapped selon RTI) et RASTA (2e sur Spotify) sont hors du top 10 des ULTRA.

---

## D. Matrice des collaborations (catalogue de production × guests actifs)

| Guest actif | Featurings avec Himra dans le catalogue |
|---|---|
| J-Haine | 13 titres (album Brutal 2019 : TP, Porno, Watao, Bébé Folita, Santiago, Cui… ; TCHOUMAKAYA DRILL) |
| Philipayne | 9 (JEU, ON EST PAS DJAOULI, N'TAXAIRE, Y'A PAS MOUZINGUE, Johnny patcheko, Freestyle Drill Ivoire 4, **GNAGAMI 2026**…) |
| Gazo | 3 (Grrr pa 2021, TAPER CREER 2025, STRIP 2026) |
| Albinny, Kadja, døpelym, Tchaikabo, AsapJo | 3 chacun (AsapJo : Birdman & Weezy, DÉCALÉ TRAP, FO, tous de 2026) |
| Kerchak, Enfant Noir, La Fouine, Famous Freaky, La Mano 1.9, Widgunz, Ivorian Doll, Dehmo & Hache-P | 2 chacun |
| Minz (NUMBER ONE), La Rvfleuze (RASTA), Aya Nakamura (SÉCURITÉ), Stonebwoy (TIENS MA MONEY), ElGrandeToto (ANXIETE), Leto (YOUNG RICH PAPI), M24 (NO FIFA), Sheff G (225BROOKLYN), Abra Cadabra (OK K), Ismaël Isaac (LE TEMPS), Black M, Ninho, Kodes, Bamby, Saamou, Genezio, Le Juiice, Jay Bahd, Team 2 Poy, Fireman, YoungPro, LEVELSANTANA, Tiitof, elyslime!, SK 07, Jr La Melo, Lil Berete, Diane DDDD, Jojo le Barbu, 3xdavs & JR, KAGE & Lamoula$, Suspect 95 | 1 chacun |
| DMC SOUTH, Jeune Morty | Aucun featuring avec Himra dans le catalogue : leur présence parmi les guests est à justifier (validation humaine) |

**Points d'attention :**
- *BITCH & MONEY* (10e chez les ULTRA) a pour invités **Zlatan & BabyDaiz, désactivés** : impossible de les proposer en option tant qu'un portrait autorisé n'est pas fourni.
- Mauvais Djo (C'est pas un jeu) et Paki Chenzu (Assaut) ne sont **pas** guests du catalogue.

---

## E. Calendrier des 33 défis

Règles communes à tous les défis :
- **Séries :** `musique` (A), `guests` (B), `culture` (C) et `setlist` pour le seul défi set-list. Il y a donc au plus trois défis actifs à la fois.
- **Horaires :** de 00:00 à 23:59 à Abidjan (UTC+0). Le 16/12 commence à la publication, et le 26/12 se termine à 23:59.
- **CTA :** « Je choisis », ou « Je compose » pour le défi set-list.
- **Carte :** la carte personnelle (« Les choix de [pseudo] ») est disponible pour tous les défis. La carte collective apparaît à partir de 10 participations.
- **Libellés :** les guests sont toujours présentés comme des **souhaits de fans** (RG-GST-05). Aucune formulation ne laisse croire à une présence annoncée.
- **Options :** elles sont tirées du catalogue réel, avec les titres et noms exacts. Le signe † marque un titre qui n'existe qu'en production (voir F.6).

### 16/12, « Le coup d'envoi » : *J-10, les ULTRA donnent le ton.*
Identité : découverte des trois parcours. Objectif : franchir 10 participations sur chaque défi (seuil de la carte collective).

| # | Titre | Question (description) | Type | Options | Justification |
|---|---|---|---|---|---|
| 16A | Le son qui ouvre Ebimpé | Un seul titre pour lancer le concert. Lequel doit retentir en premier ? | Titres, 1 choix | Coulibaly & Diabaté, Tiens Ça Là-Bas, BANGER, Top Boy, Pitbull, KABA, DJOROBITE, NUMBER ONE | Les 5 ouvertures préférées des ULTRA, plus KABA (1re piste de SORRY I'M BAD) et les deux leaders |
| 16B | Ton guest numéro un | Si un seul invité devait monter sur scène avec HIMRA, ce serait qui ? Un souhait de fan, pas une annonce. | Guests, 1 choix | Les 51 guests actifs | Casting autonome (DEF-36) |
| 16C | Le son de ton année 2026 | Quel titre de 2026 résume le mieux ton année ? | Titres, 1 choix | BARA BARA, DJOROBITE, PLUS DE LOVE, CANALISER, STRIP, BITCH & MONEY, C'est pas un jeu†, GNAGAMI†, WAWA†, Thomas Sankara, Kpakassez les !, Legend† | Top 5 du Wrapped 2026 (RTI), plus les sorties de 2026 du catalogue |

### 17/12, « SORRY I'M BAD » : *L'album de l'année, version ULTRA.*
Identité : l'album le plus choisi (16 347 sélections). Objectif : faire mieux que le 16 sur 17A.

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 17A | Le cœur de SORRY I'M BAD | Choisis les 3 titres de l'album qui doivent absolument être joués. | Titres, 1 à 3 choix | Les 17 titres de l'album | 1er projet chez les ULTRA |
| 17B | L'invité de l'album | Parmi les invités de SORRY I'M BAD, qui voudrais-tu voir sur scène ? | Guests, 1 choix | Gazo, ElGrandeToto, La Fouine, Leto, M24, Enfant Noir, Philipayne | Featurings de l'album avec des guests actifs (Zlatan & BabyDaiz exclus, désactivés) |
| 17C | Le son que tu as le plus partagé | Quel titre as-tu le plus envoyé à tes proches cette année ? | Titres, 1 choix | BARA BARA, DJOROBITE, PLUS DE LOVE, CANALISER, NUMBER ONE, RASTA, BANGER, STRIP | Déclaratif : l'appli ne mesure pas les partages par titre, on ne l'affirme donc pas |

### 18/12, « Les classiques » : *Avant SORRY I'M BAD, il y avait déjà les ULTRA.*
Objectif : faire découvrir les titres d'avant 2024.

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 18A | Le classique qu'on n'oublie pas | Quel classique les ULTRA refusent-ils de laisser de côté ? | Titres, 1 choix | Inch'Allah, Pitbull, Coulibaly & Diabaté, Tiens Ça Là-Bas, Top Boy, Dizap, N'zala N'zala, Gater Nanina, Jaloux, Dolce & Gabbana, Grrr pa, Yafoy | Inch'Allah 7e chez les ULTRA ; ouvertures de 1X |
| 18B | Ton casting en trois noms | Compose ton trio d'invités idéal pour Ebimpé. | Guests, exactement 3 | Les 51 guests actifs | Format « casting de trois » de la mission |
| 18C | Prédiction : le plus réclamé | Selon toi, quel titre les ULTRA vont-ils réclamer le plus d'ici le 26 ? | Titres, 1 choix | Le top 10 des ULTRA | Défi de prédiction (voir F.1 sur l'affichage des résultats) |

### 19/12, « Les featurings » : *HIMRA ne vient jamais seul.*

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 19A | Le featuring à faire vivre sur scène | Quel featuring mérite un moment spécial à Ebimpé ? | Titres, 1 choix | NUMBER ONE, RASTA, STRIP, ANXIETE, OK K, SÉCURITÉ, TIENS MA MONEY, TAPER CREER, YOUNG RICH PAPI, LE TEMPS, 225BROOKLYN, GNAGAMI† | Collaborations avec des guests actifs (matrice D) |
| 19B | Le crew d'Abidjan | Quel artiste ivoirien doit partager la scène avec HIMRA ? | Guests, 1 choix | Les 21 guests de catégorie Côte d'Ivoire (dont « Crew ») | Catégories du catalogue |
| 19C | La sortie récente qui t'a marqué | Quel titre récent t'a le plus marqué ? | Titres, 1 choix | C'est pas un jeu†, GNAGAMI†, WAWA†, BEDO†, Legend†, Thomas Sankara, Kpakassez les !, Armageddon, Birdman & Weezy†, DÉCALÉ TRAP†, Ça mousse†, ANYTHING† | Sorties de 2026 (dates confirmées pour C'est pas un jeu et GNAGAMI seulement) |

### 20/12, « Abidjan et le monde »

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 20A | DJOROBITE ou NUMBER ONE ? | Le n° 1 des ULTRA contre le titre le plus écouté de HIMRA sur Spotify. Lequel doit résonner à Ebimpé ? | Titres, 1 choix | DJOROBITE, NUMBER ONE | ULTRA 1er (2 576) contre Spotify ≈ 42 M (kworb, relevé ancien) |
| 20B | L'invité venu d'ailleurs | Quel artiste hors Côte d'Ivoire voudrais-tu voir à Ebimpé ? | Guests, 1 choix | Les 30 guests actifs hors catégorie Côte d'Ivoire | Catégories du catalogue |
| 20C | Le trésor caché | Quel titre moins connu mérite une place dans ta set-list ? | Titres, 1 choix | Grrr pa, Yafoy, Yeux de foule, CPM, Si tu es garçon, C'est le wei, S'envolement, TP, Watao, Santiago | Les 3 projets les moins choisis par les ULTRA (Ivoire Drill King 450, Omega 296, Brutal 206) |

### 21/12, « Drill ivoire »

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 21A | L'hymne drill d'Ebimpé | Quel son drill doit faire bouger tout le stade ? | Titres, 1 choix | YOROBO DRILL ACTE 3, TCHOUMAKAYA DRILL, Freestyle Drill Ivoire 2, 3, 4 et 5, Drill Décalé, Tchoukou Tchoukou Drill, Grrr pa | YOROBO DRILL ACTE 3 8e chez les ULTRA |
| 21B | Le duo de scène | Choisis deux invités pour un moment à trois avec HIMRA. | Guests, exactement 2 | Les 51 guests actifs | Format duo |
| 21C | Le refrain du stade | Quel refrain les 60 000 voix doivent-elles chanter ensemble ? | Titres, 1 choix | BARA BARA, PLUS DE LOVE, DJOROBITE, Inch'Allah, CANALISER, BANGER, NUMBER ONE, DAGBACHI | Groupes A et C. « 60 000 » est la jauge annoncée, pas une affluence |

### 22/12, « Grandes confrontations » : *Il faut choisir.*

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 22A | BARA BARA contre DJOROBITE | Les deux premiers du Wrapped ivoirien face à face. Ton choix ? | Titres, 1 choix | BARA BARA, DJOROBITE | Wrapped 2026 1er et 2e (RTI, à confirmer) ; 6e et 1er chez les ULTRA |
| 22B | Le compagnon de route | Quel fidèle de HIMRA mérite sa place sur scène ? | Guests, 1 choix | J-Haine, Philipayne, Kadja, Albinny, Tchaikabo, døpelym, AsapJo, Gazo | Les collaborateurs les plus fréquents du catalogue (matrice D) |
| 22C | Spotify ou les ULTRA ? | Lequel de ces titres mérite plus d'amour à Ebimpé ? | Titres, 1 choix | DAGBACHI, Inch'Allah, YOROBO DRILL ACTE 3, STRIP, RASTA | L'écart du §C : favoris des ULTRA contre forts des plateformes |

### 23/12, « Le casting final »

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 23A | Le dernier son de la soirée | Quel titre doit fermer le concert ? | Titres, 1 choix | NUMBER ONE, BARA BARA, DJOROBITE, PLUS DE LOVE, NOSTALGIE, LE TEMPS, Inch'Allah, Top Boy (Live Version) | Clôture (pendant de 16A) |
| 23B | Ton casting de cinq | Ton casting complet : jusqu'à 5 invités. | Guests, 1 à 5 choix | Les 51 guests actifs | Comme `/casting`, mais en défi |
| 23C | Le moment qui fera le tour des réseaux | Sur quel titre vivra-t-on LE moment viral d'Ebimpé ? | Titres, 1 choix | DJOROBITE, BARA BARA, C'est pas un jeu†, STRIP, BANGER, Banger (UzyJack beat EDM Remix) | Prédiction subjective |

### 24/12, « Les incontournables des ULTRA »

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 24A | Tes trois incontournables | Trois titres, pas un de plus : lesquels ne peuvent pas manquer ? | Titres, exactement 3 | Top 10 des ULTRA, plus STRIP et RASTA (12 options) | Groupes A et C |
| 24B | Le guest incontournable | La finale des invités : qui doit être à Ebimpé ? | Guests, 1 choix | Les 8 guests en tête de 16B, 18B, 21B et 23B, **figés le 23/12** à partir des résultats | Campagne progressive (§7) ; les options sont figées à la publication |
| 24C | Le son de ton réveillon | Quel titre va faire danser ton 24 décembre ? | Titres, 1 choix | BANGER, BARA BARA, PLUS DE LOVE, SEXY, Piña Colada, Ça mousse†, Coupé Décalé†, DÉCALÉ TRAP†, SÉCURITÉ, CA COORDONNE | Ambiance festive |

### 25/12, « Derniers choix avant Ebimpé »

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 25A | Ta set-list finale | Dernière ligne droite : compose ta set-list pour Ebimpé. | **Défi set-list** (série `setlist`) | Le catalogue | Le parcours set-list, mis en avant la veille |
| 25B | Le guest que tu espères | Un seul souhait pour demain soir : quel invité ? (Un souhait de fan.) | Guests, 1 choix | Les 51 guests actifs | À comparer avec 16B pour voir l'évolution |
| 25C | Le son de la route d'Ebimpé | Quel titre écouteras-tu en route vers le stade ? | Titres, 1 choix | C'est pas un jeu†, GNAGAMI†, DJOROBITE, BARA BARA, YOROBO DRILL ACTE 3, NUMBER ONE, KABA, Kpakassez les ! | Mélange des groupes A, B et C |

### 26/12, « Jour J » : *Ce soir, Ebimpé.*

| # | Titre | Question | Type | Options | Justification |
|---|---|---|---|---|---|
| 26A | Le son qui doit faire trembler Ebimpé | Ce soir, un titre doit faire trembler le stade. Lequel ? | Titres, 1 choix | Le top 10 des ULTRA au 25/12 (figé à la publication) | Favoris réels |
| 26B | Le featuring de la soirée | Quel featuring veux-tu vivre ce soir ? | Titres, 1 choix | NUMBER ONE, RASTA, STRIP, ANXIETE, OK K, SÉCURITÉ, GNAGAMI†, TIENS MA MONEY | Collaborations (titres et non guests : on ne suggère aucune présence) |
| 26C | Le son qui restera | Après Ebimpé, quel titre restera dans ta tête ? | Titres, 1 choix | DJOROBITE, BARA BARA, PLUS DE LOVE, NUMBER ONE, BANGER, C'est pas un jeu†, Inch'Allah, CANALISER | Clôture de la campagne |

---

## F. Contrôle technique

Les 33 défis sont compatibles avec le moteur actuel : 32 votes et 1 défi set-list, sans nouveau développement. Plusieurs points demandent une décision :

1. **Résultats en direct :** la mission demande de ne jamais annoncer un résultat avant la clôture, alors qu'ADR-019 affiche les résultats dès 10 participations. Cela gêne surtout les prédictions (18C, 23C). Trois options : accepter l'affichage en direct ; retirer les prédictions ; ou développer un masquage jusqu'à la clôture, ce qui demande un nouveau réglage et une migration, à chiffrer.
2. **Questions impossibles sans développement :** « Quelle ville doit faire le plus de bruit ? », « Quelle ambiance attends-tu ? » et les QCM à bonne réponse ne peuvent pas être faits, car les options ne peuvent être que des titres ou des guests. Je les ai remplacées par des questions sur les titres.
3. **Trois séries simultanées :** possible (ADR-013), à raison d'un défi actif par série. Une seule série `setlist` existe, d'où un seul défi set-list (25A).
4. **Options figées à la publication :** 24B et 26A dépendent des résultats précédents. Ils doivent être créés le 23/12 et le 25/12, pas à l'avance.
5. **Cartes :** il n'existe pas de carte propre à chaque jour, seulement les deux modèles génériques (ADR-020). La personnalisation passe par le titre, la question et le pseudo. Les portraits n'y figurent que s'ils sont validés (DEF-34) : c'est le cas des 51.
6. **13 titres absents en préproduction** (marqués †) : les défis qui les proposent ne peuvent pas être testés tels quels en préproduction. Deux solutions : ajouter ces 13 titres au catalogue de préproduction (import admin), ou tester avec des titres de remplacement.
7. **Le 16/12 est déjà entamé :** les défis 16A à 16C ne dureraient que quelques heures. Il est possible de commencer la campagne le 17/12 et de reporter le contenu du 16.
8. **Mesures manquantes :** les participations par jour et les partages par titre ne sont pas exposés. Pour piloter la campagne au jour le jour (§7), il faudra soit lire la base de production (le porteur), soit ajouter une vue admin.
9. **Production :** aucun défi n'y existe aujourd'hui. Les créer en production est une écriture de données de production, à faire par l'admin après validation en préproduction.

## G. Intégration et tests (préproduction, 16/12/2026)

Rien n'a été écrit en production.

**Catalogue.** Les 13 titres qui n'existaient qu'en production ont été ajoutés en préproduction, avec les mêmes champs que la production (F.6). La préproduction compte désormais 202 titres actifs, comme la production.

**Défis.** Le script `supabase/restauration/campagne-33-defis.sql` a été exécuté le 16/12 à 14:02 UTC. Il retrouve chaque option par son nom exact et s'arrête sans rien écrire si une option est introuvable ou ambiguë.

| Résultat | Nombre |
|---|---|
| Défis créés | 33 |
| Programmés | 31 |
| Brouillons : 24B et 26A, dont les options dépendent des résultats (F.4) | 2 |
| Options introuvables | 0 |

Horaires :
- **16/12 :** de 14:02 à 00:00 le 17. Un défi en cours ne peut plus changer de dates.
- **17/12 à 26/12 :** de 00:00 à 23:59:59. L'appli affiche ainsi « 17/12 → 17/12 ».

**Tests**, sur les défis 11, 12 et 13 (ceux du 16/12) et le défi 14 (17A). Les votes ont été passés par la fonction `submit_challenge_response_v2`, celle que le Worker appelle après Turnstile, dans un bloc annulé : aucun vote de test n'est conservé.

| Cas | Résultat |
|---|---|
| Un choix sur 16A (titres), 16B (guests) et 16C (titres) | Accepté |
| Deux choix sur un défi à choix unique | Refusé (`HUTE_SELECTION_COUNT`) |
| Option appartenant à un autre défi | Refusée (`HUTE_OPTION_INVALID`) |
| Vote sur 17A avant son ouverture | Refusé (`HUTE_CHALLENGE_CLOSED`) |
| Pages `/`, `/defis` et `/defis/12/voter` en navigateur mobile | Affichées, aucune erreur JavaScript |

Le vote complet en navigateur, Turnstile compris, n'a pas pu être automatisé : Turnstile bloque les navigateurs automatisés, ce qui est voulu. Il reste à faire à la main sur un téléphone.

**Actions humaines restantes :**
- **Le 23/12 :** saisir les options de 24B (les 8 guests en tête de 16B, 18B, 21B et 23B) depuis l'admin, puis publier.
- **Le 25/12 :** faire de même pour 26A (le top 10 des ULTRA ce jour-là).
- **Production :** rejouer le script `campagne-33-defis.sql`, avec l'accord écrit du porteur, après la recette en préproduction (F.9). Le script calcule ses horaires à partir de l'heure d'exécution. Un jour déjà passé arrête tout : le script refuse un défi « déjà terminé ». Pour une exécution après le 16, il faut d'abord retirer les jours passés de la liste.
