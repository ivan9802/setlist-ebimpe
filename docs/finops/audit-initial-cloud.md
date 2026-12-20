# Audit initial des ressources cloud (FinOps)

Date : 17/12/2026, à J-9 du concert. Périmètre : production (`tracklist` + Supabase `hute-prod`) et préproduction (`hute-staging` + Supabase de préproduction).

## 0. Ce que ce document est, et ce qu'il n'est pas

**Aucune consommation réelle n'a été relevée.** `CLAUDE.md` interdit à tout outil ou agent de toucher la production et les données Supabase : l'audit repose sur le code, la configuration (`wrangler.toml`, migrations, workflows) et les documents existants (`docs/audit-production/COST_ESTIMATE.md`, `docs/tests/ANOMALIES.md`). Chaque valeur chiffrée est marquée :

- **Code** : déduite du dépôt, vérifiable ;
- **Doc** : reprise d'un document du projet (date indiquée) ;
- **Estimation** : calcul à partir d'hypothèses énoncées ;
- **À relever** : seule la console du fournisseur ou son API peut la donner (§5).

## 1. Inventaire des ressources

### 1.1. Cloudflare (un seul compte, production et préproduction comprises)

| Ressource | Production | Préproduction | Source |
|---|---|---|---|
| Worker | `tracklist` (sur `tracklist.concert-ebimpe.workers.dev`) | `hute-staging`, URL de prévisualisation par PR | Code (`wrangler.toml`) |
| Routes exécutant le Worker | `/api/*` et `/t/*` (`run_worker_first`) ; le reste est du statique | idem | Code |
| Static Assets | `dist/` (12 Mo dont 4,6 Mo venant de `public/`) | idem | Code |
| Rate Limiting (liaisons) | `SUBMIT_LIMITER` 60/min, `SHARE_LIMITER` 120/min, `VOTE_LIMITER` 300/min par IP | mêmes valeurs, espaces de noms distincts | Code |
| Workers Logs (`observability`) | activé | activé | Code |
| Cron Triggers, KV, R2, D1, Durable Objects, Queues | **aucun** | aucun | Code |
| Cache API | **inopérante** sur `*.workers.dev` ; remplacée par un cache en mémoire par instance | idem | Code (`worker/routes/public-read.ts`) |
| Domaine propre, WAF, règles de cache CDN | aucun | aucun | Doc (`COST_ESTIMATE.md` §2.4) |
| Turnstile | widget de production | widget de test | Doc |

### 1.2. Supabase

| Ressource | Production `hute-prod` (`fqkbrbdgzqptydjsvygo`, eu-west-1) | Préproduction (`cbuqrkrrgmjwaclowjky`) | Source |
|---|---|---|---|
| Offre | **Free** selon la décision du 30/11 ; changement éventuel depuis : **à confirmer** | Free | Doc |
| PostgreSQL | 26 migrations, ~22 tables publiques | idem | Code |
| pg_cron | 1 tâche : `hute-refresh-stats`, **chaque minute**, `private.refresh_stats()` | idem | Code |
| Storage | 1 seau public `catalogue` (500 Ko max par fichier, WebP/JPEG/PNG) | idem | Code |
| Auth | compte(s) admin uniquement (pas de comptes Ultras) | idem | Doc |
| Realtime, Edge Functions | non utilisés | non utilisés | Code |
| Sauvegardes | aucune gérée (Free) ; dump GPG toutes les 6 h par GitHub Actions, 30 jours d'artefacts | manuel | Code (`backup.yml`) |

### 1.3. Autres services

| Service | Rôle | Quota de référence (Doc, 30/11) |
|---|---|---|
| GitHub Actions | CI, déploiement, sauvegarde toutes les 6 h, test de charge manuel | illimité pour un dépôt public |
| Sentry (Developer) | erreurs navigateur | ~5 000 erreurs / mois |
| UptimeRobot (Free) | sonde toutes les 5 min | — |

## 2. Quotas applicables

Valeurs de référence **non revérifiées aujourd'hui sur les pages de tarifs** (risque RT-9 du cadrage). Celles de Supabase ont été confirmées par le porteur le 30/11.

| Fournisseur | Indicateur | Quota Free | Période | Portée |
|---|---|---|---|---|
| Cloudflare | Requêtes Workers | 100 000 | jour (UTC) | **compte entier : production + préproduction + tests de charge** |
| Cloudflare | CPU par invocation | 10 ms | requête | par requête, pas cumulé |
| Cloudflare | Sous-requêtes | 50 | requête | par requête |
| Cloudflare | Workers Logs | à relever (ordre de 200 000 événements / jour, non vérifié) | jour | compte |
| Cloudflare | Static Assets | sans quota de requêtes ni de sortie | — | — |
| Supabase | Taille de la base | 500 Mo | — | projet |
| Supabase | Storage | 1 Go | — | projet |
| Supabase | Sortie (egress) | 5 Go + 5 Go en cache | mois de facturation | organisation |
| Supabase | MAU Auth | 50 000 | mois | projet |
| Supabase | Compute | partagé, 500 Mo de RAM ; pas de quota chiffré, à suivre en saturation | — | projet |
| Supabase | Disk I/O | budget de rafale non publié pour Free : **à relever** dans l'onglet *Database health* | — | projet |

Point clé : sur l'offre gratuite, **dépasser le quota de requêtes Workers fait échouer `/api/*` et `/t/*` jusqu'à minuit UTC**, et dépasser la sortie Supabase peut entraîner une restriction du projet. Ce ne sont pas des surcoûts : ce sont des pannes.

## 3. Ce qui consomme, d'après le code

### 3.1. Requêtes Workers

Le statique ne coûte rien. Chaque appel `/api/*` ou `/t/*` compte une requête, **même servie depuis la mémoire du Worker**. Le cache en mémoire protège la base, pas le quota.

| Appel navigateur | Fréquence (Code) | Fichier |
|---|---|---|
| `GET /api/catalog` | 1 par visite (puis `staleTime`) | `src/lib/api.ts` |
| `GET /api/challenges` | au chargement, relu après 30 s si on navigue | `useChallenges.ts` |
| `GET /api/stats` | **toutes les 60 s**, onglet visible, page résultats | `useStats.ts` |
| `GET /api/challenges/:id/stats` | **toutes les 10 s**, onglet visible, page résultats d'un vote | `VoteResultsSnapshot.tsx` |
| `GET /api/challenges/:id/options` | 1 par ouverture d'un vote | `api.ts` |
| `POST /api/submit`, `/api/vote/...`, `/api/casting`, `/api/share` | 1 par action | `worker/index.ts` |
| `GET /t/:code` | 1 par ouverture d'un lien partagé ou aperçu WhatsApp (`max-age` sur la réponse) | `playlist-og.ts` |

**Estimation (hypothèses à valider par le relevé) :**

| Scénario | Requêtes |
|---|---|
| 1 fan, 10 min sur les résultats d'un vote | 60 |
| 1 000 fans, 10 min sur les résultats d'un vote (ANO-02) | 60 000, soit **60 % du quota du jour** |
| 1 000 fans, 10 min sur les résultats d'un vote si relecture à 30 s | 20 000 (20 %) |
| Test de charge de 10 min à 300 lectures/s (`load-test.yml`) | 180 000, **au-delà du quota du compte** |

CPU : validation Zod et un ou deux `fetch` par requête, l'attente réseau ne compte pas. Probablement loin de 10 ms : **à relever** (P50 et P99 dans Workers Analytics).
Sous-requêtes : 1 à 3 par requête (PostgREST, Turnstile) d'après le code, loin de 50.

### 3.2. Supabase : sortie (egress)

Trois sources, par ordre de risque :

1. **Images du catalogue servies par Supabase Storage.** Le plan T-26 (« images servies par Cloudflare Static Assets, jamais par Supabase Storage ») **n'est pas appliqué** : `docs/catalogue/inventaire-titres.csv` référence des pochettes en `https://fqkbrbdgzqptydjsvygo.supabase.co/storage/v1/object/public/catalogue/...`. Chaque visiteur qui affiche le catalogue les télécharge. C'est le poste qui croît avec le nombre de visiteurs. Nombre et poids réels des objets : **à relever**.
2. **Secours navigateur vers PostgREST.** Si le Worker échoue ou répond mal, le navigateur appelle directement la fonction SQL (`readThroughWorker`, `src/lib/api.ts:176`). Conséquence couplée : **si le quota Workers est épuisé, toutes les lectures basculent sur Supabase**, sans cache, ce qui charge la base et la sortie au pire moment.
3. **Lectures du Worker vers PostgREST.** Bornées par le cache en mémoire : au plus une relecture par instance et par durée de validité (60 s catalogue, 30 s stats et défis, 5 s résultats d'un vote). Le nombre d'instances n'est pas maîtrisé : **à relever** (sortie API dans la page Usage).

La préproduction a son propre projet et son propre quota de sortie : elle ne consomme pas celui de la production. En revanche, ses tests de charge consomment le **quota Workers commun**.

### 3.3. Supabase : base, compute et I/O

- Volume : une ligne par participation ou vote, tableaux d'identifiants ; quelques Mo pour 100 000 participations (Doc). Taille réelle et croissance : **à relever**.
- `hute-refresh-stats` chaque minute : 1 440 passages par jour. Il s'arrête vite quand rien n'est en attente (`counted = false`), mais c'est le seul consommateur continu de compute et d'I/O. À surveiller le jour J, pas à modifier sans mesure.
- Tables qui grossissent sans règle de rétention : `admin_actions` (à conserver : audit), compteurs et instantanés de statistiques (à conserver : résultats). **Aucune donnée n'est candidate à la suppression aujourd'hui** ; aucune purge n'est proposée.

### 3.4. Fichiers locaux

`images_artiste_guest/` (11 portraits, 2 Mo, ~180 Ko chacun, non suivi par git) : candidats au WebP redimensionné avant tout dépôt, que ce soit dans Storage ou dans `public/`. Aucune image de `public/` ne dépasse 200 Ko.

## 4. Principaux risques, classés

| # | Risque | Probabilité le 26/12 | Effet | Déjà suivi |
|---|---|---|---|---|
| R1 | Quota Workers atteint (relecture 10 s des votes + partages + test de charge le même jour) | **Élevée** si l'audience dépasse quelques milliers de fans | Panne de toutes les API jusqu'à minuit UTC | ANO-02, ouverte |
| R2 | Bascule massive vers PostgREST quand R1 survient | Liée à R1 | Sortie et charge Supabase en pic, risque de saturation du compute Free | non |
| R3 | Sortie Supabase par les images de Storage | Moyenne, dépend du poids des images | Restriction du projet au-delà de 5 Go / mois | T-26, non appliqué |
| R4 | Aucune alerte automatique : contrôle manuel des pages Usage (T-12, seuil 60 %) | Certaine | Dépassement découvert par les fans | non |
| R5 | Quota de Workers Logs | Faible (lectures en mémoire non journalisées) | Perte de journaux, pas de panne | partiellement |
| R6 | Sentry : erreur en boucle | Faible | Perte de visibilité | `beforeSend` |

## 5. Mesures à relever (aucune n'est disponible à l'agent)

À faire par le porteur, ou par le collecteur du §6 une fois ses jetons créés :

| Mesure | Où | Granularité |
|---|---|---|
| Requêtes, erreurs, CPU P50/P99, sous-requêtes par Worker (`tracklist`, `hute-staging`) | Cloudflare → Workers → chaque Worker → Metrics ; ou API GraphQL `workersInvocationsAdaptive` | jour, sur 7 et 30 jours |
| Événements Workers Logs | Cloudflare → Workers → Observability | jour |
| Sortie, sortie en cache, taille de base, Storage, MAU | Supabase → Organization → Usage, pour chaque projet | mois de facturation, par jour |
| Disk I/O, CPU, RAM | Supabase → projet → Reports / Database health | heure, jour |
| Objets du seau `catalogue` : nombre, poids total, plus gros fichiers | Supabase → Storage | une fois |
| Offre réelle des deux projets et de Workers | pages Billing | une fois |

## 6. Premières recommandations

Classées par rapport gain / risque, compte tenu des 9 jours restants.

| # | Action | Gain | Effort | Risque | Autorisation requise |
|---|---|---|---|---|---|
| 1 | **Trancher ANO-02** : Workers Paid (5 $/mois, 10 M requêtes incluses, plus de coupure à 100 000/jour) **ou** relecture des votes à 30 s (÷3 sur ce flux, code d'une ligne, fraîcheur dégradée de 20 s) | supprime R1 et R2 ; ou les réduit | 5 min ou une PR | nul ; ou léger sur l'expérience | oui (forfait) ou non (code, via préproduction) |
| 2 | Relever les mesures du §5 avant le 20/12 | rend tout le reste vérifiable | 30 min | nul | non |
| 3 | Collecteur quotidien par **GitHub Actions planifié** (déjà utilisé pour la sauvegarde), jetons en lecture seule, alerte par **issue GitHub** (notification e-mail native, déduplication par une issue ouverte par alerte, fermeture au retour sous le seuil). Aucun nouveau service ; aucune requête Workers ni sortie Supabase consommée par les métriques Cloudflare | supprime R4 | 1 PR | nul pour les utilisateurs | création des jetons |
| 4 | Pochettes et portraits en WebP ≤ 60 Ko, servis depuis `public/` (Static Assets, gratuit) au lieu de Storage, comme prévu par T-26 | supprime R3 | moyen : nouveau déploiement **et** mise à jour des URL en base | écriture de données en production | oui |
| 5 | Interdire les tests de charge en préproduction du 24/12 au 27/12 (quota commun) | protège R1 | procédure | nul | non |

**Comparaison chiffrée pour le n° 1** (exigée avant tout changement de forfait) :

| Option | Coût | Capacité le jour J | Fraîcheur des résultats de vote |
|---|---|---|---|
| Rien | 0 $ | 100 000 requêtes, panne au-delà | 10 s |
| Relecture 30 s | 0 $ | même plafond, ~3× plus de fans sur les votes | 30 s |
| Workers Paid | 5 $ (un mois), puis 0,30 $ par million au-delà de 10 M | ~10 M sur le mois, pas de coupure quotidienne | 10 s |
| Les deux | 5 $ | marge maximale | 30 s |

Non recommandé à ce stade : Supabase Pro (25 $/mois) tant que la sortie réelle n'est pas mesurée ; la recommandation 4 traite la cause probable à coût nul.

## 7. Suite donnée (17/12/2026, DEF-37)

Le porteur garde l'offre gratuite. Sont faits : recommandations 1 (relecture à 30 s), 3 (surveillance, voir [architecture](monitoring-architecture.md)) et 5 (garde du test de charge). Restent : la 2 (relevés, [runbook](runbook.md) §1 et §2) et la 4 (images hors de Storage), qui écrit en production et attend un accord écrit ([stratégie](strategie-optimisation.md), O-4).
