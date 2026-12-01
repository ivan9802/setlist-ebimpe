# Plan de transition vers la production

Rapport principal : [REPORT.md](REPORT.md). Critères : [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md).

## 1. Contrainte de calendrier

Le concert a lieu le **26/12/2026**. Nous sommes le 30/11. Le planning (`docs/planning/sprints.md`) vise environ trois semaines de campagne. Chaque jour de retard sur l'ouverture est un jour de campagne perdu, mais ouvrir sans sauvegarde ni surveillance expose précisément la période où les données ont de la valeur.

Calendrier proposé (à valider par le porteur) :

| Période | Phase | Sortie attendue |
|---|---|---|
| 30/11 → 02/12 | Phases 0 à 2 : configuration distante, sauvegarde, surveillance | Critères P0 de configuration cochés |
| 02/12 → 04/12 | Phases 3 et 5 : test de charge, recette réelle, appareils, 5 fans | Recette signée |
| 05/12 | Phase 6 : premier déploiement de production, campagne **fermée** | Production contrôlée, smoke test vert |
| 06 ou 07/12 | Ouverture de la campagne | Lancement public |
| 07/12 → 26/12 | Phase 7 : suivi, gel des déploiements non correctifs autour des annonces | — |
| Après le 26/12 | Clôture, export, archivage, réduction des coûts | — |

Les estimations supposent une personne disponible côté équipe technique et un porteur qui répond sous 24 h.

## 2. Tâches

Priorités : **P0** bloque la production, **P1** indispensable avant l'ouverture publique, **P2** amélioration importante, **P3** future. Statut au 30/11 : **À faire** sauf mention.

### Phase 0 : audit et stabilisation

| ID | Description | Prio | Risque couvert | Dépend de | Estim. | Critère d'acceptation | Statut |
|---|---|---|---|---|---|---|---|
| T-00 | Audit de préparation à la production | — | — | — | — | Ce dossier | Fait |
| T-02 | Porteur : identité de l'éditeur, directeur de publication, contact, adresses des hébergeurs (`src/lib/messages.legal.fr.ts`) ; catalogue, guests, date et lieu confirmés | P0 | Non-conformité loi ivoirienne 2013-450 ; données fictives à l'écran | Porteur | 0,5 j + délai porteur | Plus aucun `todo` dans les pages légales ; catalogue réel importé en préproduction et relu | À faire |

### Phase 1 : environnement de production

| ID | Description | Prio | Risque couvert | Dépend de | Estim. | Critère d'acceptation | Statut |
|---|---|---|---|---|---|---|---|
| T-04 | Choisir l'offre Supabase | P0 | Pause du projet, absence de sauvegarde, 5 Go de trafic sortant | — | — | Décision écrite | **Fait (30/11)** : Free pour les deux projets, budget nul, durée de vie de moins d'un mois. Compensations obligatoires : T-05, T-12, T-26 |
| T-26 | Images du catalogue (pochettes, portraits) placées dans `public/images/` et servies par Cloudflare, ou monogrammes sans image ; seau Supabase `catalogue` laissé vide | P0 | Épuisement des 5 Go de trafic sortant du Free | T-02 | 2 h | Aucune URL `supabase.co/storage` dans le catalogue ; poids des images vérifié (WebP, < 100 Ko) | À faire |
| T-03 | Dérouler la revue de sécurité §4.1 à 4.10 (`docs/recette/revue-securite.md`) sur staging puis prod : inscriptions fermées, TOTP, mot de passe ≥ 12, Site URL, schémas exposés, un seul admin enrôlé, secrets du Worker `hute` du bon projet, rejeu anon | P0 | Prise de contrôle admin, `/api/submit` indisponible, fuite de données | T-04 | 0,5 j | Toutes les cases cochées, avec date et auteur | À faire |
| T-14 | Environnement GitHub `staging` : limiter aux branches `develop` et de PR (ou ajouter un relecteur pour `workflow_dispatch`) | P1 | Exfiltration des secrets de préproduction depuis une branche quelconque | — | 30 min | Règle visible dans l'API `environments/staging` | À faire |

### Phase 2 : sécurité

| ID | Description | Prio | Risque couvert | Dépend de | Estim. | Critère d'acceptation | Statut |
|---|---|---|---|---|---|---|---|
| T-11 | Limitation de débit : `/api/submit` (binding Rate Limiting du Worker si l'offre et `*.workers.dev` le permettent, à vérifier dans la doc Cloudflare ; sinon plafond par fenêtre en base) ; `increment_share` (plafond en base ou passage par le Worker). Avec tests | P1 | Remplissage par robot, quota Worker épuisé, compteurs gonflés | — | 1 j | Test Worker : au-delà du seuil, 429 et message clair ; test SQL pour `increment_share` | À faire |
| T-19 | Activer les alertes Dependabot (sécurité seulement, pas de PR automatiques pendant la campagne) | P2 | Faille connue non vue | — | 15 min | Alertes actives | À faire |

### Phase 3 : performance

| ID | Description | Prio | Risque couvert | Dépend de | Estim. | Critère d'acceptation | Statut |
|---|---|---|---|---|---|---|---|
| T-07 | Test de charge k6 en préproduction (`docs/procedures/test-de-charge.md`) : ajouter le secret `SUPABASE_SECRET_KEY` à `staging`, campagne ouverte, essai 1 min puis 10 min, nettoyage | P0 | Saturation le jour d'une annonce, compute Micro insuffisant | T-02 (catalogue), T-03 | 0,5 j | Job vert : 0 erreur 5xx, p95 < 1,5 s (dépôt), < 0,8 s (lecture) ; résultat noté ; préproduction nettoyée | À faire |
| T-21 | Lighthouse mobile sur la préproduction avec données réelles (les mesures actuelles ont été faites sur l'état d'erreur) | P1 | LCP réel inconnu | T-02 | 2 h | LCP < 2,5 s, CLS < 0,1 sur accueil, morceaux, résultats | À faire |
| T-17 | Domaine propre relié à Cloudflare : WAF, règle de limitation, cache CDN effectif sur `/t/:code` (aujourd'hui sans effet sur `*.workers.dev`) | P2 | Lien peu mémorisable, absence de WAF | Achat | 0,5 j | Domaine servi en HTTPS, `ALLOWED_ORIGINS` et Supabase Site URL à jour | Décision porteur |

### Phase 4 : surveillance et continuité

| ID | Description | Prio | Risque couvert | Dépend de | Estim. | Critère d'acceptation | Statut |
|---|---|---|---|---|---|---|---|
| T-06 | Sentry : projet créé, `VITE_SENTRY_DSN` dans `staging` et `production`, alerte e-mail sur nouvelle erreur. UptimeRobot : sondes `/`, `/api/health`, mot-clé sur `get_stats`, toutes les 5 min, alerte e-mail et téléphone. Test : une erreur volontaire en staging et une sonde mise en échec | P0 | Panne ou erreur invisible | T-04 | 0,5 j | Une alerte Sentry et une alerte UptimeRobot effectivement reçues | À faire |
| T-05 | Sauvegarde hors Supabase, **seule sauvegarde du projet avec l'offre gratuite** : `backup.yml` planifié toutes les 6 h pendant la campagne (dump des données chiffré GPG, clé privée hors ligne chez le porteur, artefact 30 jours ; le dépôt est public) ; export CSV quotidien depuis l'admin en second filet ; **restauration testée** sur la préproduction | P0 | Perte des participations | Paire de clés GPG (porteur) | 1 j | Restauration complète d'un dump de staging, comptage des lignes identique, durée notée | À faire |
| T-08 | Rollback : rédiger `docs/procedures/rollback.md` (Worker, migration corrective, données) et l'exécuter une fois en staging (`wrangler rollback --env staging`) | P0 | Rollback qui échoue en incident | — | 0,5 j | Rollback réussi en staging, durée notée, procédure relue | À faire |
| T-12 | Contrôle **quotidien** des quotas pendant la campagne (page Usage de Supabase, tableau de bord Workers) ; alerte interne à 60 % du trafic sortant ; réserve éventuelle de 10 $ gardée pour passer Workers en payant (5 $) si le quota journalier était atteint | P0 (offre gratuite) | Quota atteint pendant un pic | T-04 | 1 h | Tableau dans le runbook | À faire |
| T-13 | Runbook d'incident : qui est d'astreinte, comment fermer la campagne, message aux fans, contacts, escalade | P1 | Improvisation | T-08 | 2 h | Document relu par l'équipe | À faire |
| T-15 | Contrôle « Workers Builds » en échec : lire la cause ou déconnecter l'intégration (le déploiement passe par GitHub Actions) | P1 | Faux rouge qui masque un vrai rouge | — | 1 h | Contrôle vert ou absent | À faire |

### Phase 5 : recette

| ID | Description | Prio | Risque couvert | Dépend de | Estim. | Critère d'acceptation | Statut |
|---|---|---|---|---|---|---|---|
| T-01 | Recette réelle en préproduction : parcours fan complet avec Turnstile réel, parcours admin (PR #36), matrice appareils de `docs/recette/recette-front.md` §5 (Android entrée de gamme, iPhone, WhatsApp et Instagram intégrés, Chrome/Firefox/Edge) | P0 | Fans bloqués (Turnstile, navigateurs intégrés), défaut invisible sur données fictives | T-02, T-03 | 1 j | Matrice §5 cochée, défauts bloquants corrigés | À faire |
| T-10 | Test avec 5 fans (recette §6) | P1 | Concept mal compris | T-01 | 0,5 j | 4 sur 5 sur chaque seuil | À faire |
| T-20 | Sitemap et retrait du `noindex` (PR #35) prêts, fusionnés le jour de l'ouverture | P1 | Site invisible des moteurs | URL définitive | 1 h | `robots.txt` et `sitemap.xml` servis, `noindex` absent en prod | PR ouverte |

### Phase 6 : production contrôlée

| ID | Description | Prio | Risque couvert | Dépend de | Estim. | Critère d'acceptation | Statut |
|---|---|---|---|---|---|---|---|
| T-09 | Fusion de la release #37, approbation, migrations, déploiement, smoke test. **Premier déploiement : pas de rollback automatique possible**, prévoir la fermeture de campagne comme repli. Vérifier les en-têtes (`curl -I`) et rejouer la revue §4.10 sur prod. Campagne fermée | P0 | Déploiement non maîtrisé | Tous les P0 | 2 h | Run `Production` vert, version servie par `/api/health`, admin connecté en TOTP | PR ouverte |
| T-16 | Tag `v1.0.0` et release GitHub avec le résumé du CHANGELOG | P2 | Traçabilité | T-09 | 15 min | Tag poussé | À faire |
| T-22 | Ouverture de la campagne par l'admin (`docs/procedures/campagne.md`), surveillance renforcée pendant 24 h | — | — | T-09, T-01 | — | Premières participations visibles, aucune alerte | À faire |

### Phase 7 : ouverture et amélioration continue

| ID | Description | Prio | Dépend de | Estim. |
|---|---|---|---|---|
| T-18 | E2E sur WebKit (et Firefox) en CI | P2 | — | 0,5 j |
| T-23 | Après le 26/12 : clôture de la campagne, export final, archive chiffrée, puis suppression des données ou du projet selon la durée de conservation annoncée dans la politique de confidentialité (le projet Free se mettra en pause après 7 jours sans activité) | P1 | Fin de campagne | 0,5 j |
| T-24 | Index trigram pour la recherche admin par pseudo, si le volume le justifie | P3 | Mesure | 1 h |
| T-25 | Interrupteur d'activation (feature flag) pour la carte story et la page hors ligne reportées en v1.1 | P3 | — | 0,5 j |

## 3. Chemin critique

```mermaid
flowchart LR
  T04[T-04 Free, fait] --> T03[T-03 revue config]
  T04 --> T05[T-05 sauvegarde + restauration]
  T04 --> T06[T-06 Sentry + UptimeRobot]
  T02 --> T26[T-26 images Cloudflare]
  T26 --> T09
  T02[T-02 légal + catalogue] --> T07[T-07 charge]
  T03 --> T07
  T02 --> T01[T-01 recette réelle]
  T03 --> T01
  T08[T-08 rollback testé]
  T01 --> T09[T-09 prod contrôlée]
  T05 --> T09
  T06 --> T09
  T07 --> T09
  T08 --> T09
  T09 --> T22[T-22 ouverture]
  T11[T-11 limite de débit] --> T22
```

Le maillon le plus incertain est **T-02** : il dépend du porteur, pas de l'équipe.
