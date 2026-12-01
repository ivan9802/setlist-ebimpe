# Audit de préparation à la production : HUTE

| | |
|---|---|
| **Date** | 30 novembre 2026 |
| **Version auditée** | `origin/develop` à `d2b56c8`, candidate de la release v1.0.0 (PR #37) |
| **Périmètre** | Dépôt, workflows, migrations, tests, documentation ; API GitHub en lecture seule |
| **Hors périmètre** | Consoles Supabase et Cloudflare, URL déployées : rien n'a été appelé. Tout ce qui en dépend est marqué NON VÉRIFIÉ |
| **Modifications faites** | Aucune, en dehors de la création de ce dossier |

## Documents

| Document | Contenu |
|---|---|
| [ARCHITECTURE_CURRENT.md](ARCHITECTURE_CURRENT.md) | Architecture constatée, flux, environnements, configuration GitHub |
| [ARCHITECTURE_TARGET.md](ARCHITECTURE_TARGET.md) | Architecture cible et justification de chaque composant |
| [GAP_ANALYSIS.md](GAP_ANALYSIS.md) | Matrice des écarts par domaine, avec statut et preuve |
| [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) | Maturité sur 17 dimensions, grille Go / No-Go, décisions |
| [ROADMAP_PRODUCTION.md](ROADMAP_PRODUCTION.md) | Tâches T-01 à T-25 par phase, calendrier, chemin critique |
| [POST_PRODUCTION_WORKFLOW.md](POST_PRODUCTION_WORKFLOW.md) | Évolutions, hotfix, migrations, rollback, après le lancement |
| [COST_ESTIMATE.md](COST_ESTIMATE.md) | Budget minimal, recommandé, renforcé, en USD et F CFA |

## 1. Résumé exécutif

**État général.** Le produit est prêt ; l'exploitation ne l'est pas. Le code, le schéma, les droits et la chaîne de CI sont d'un niveau qu'on rencontre rarement à ce stade : RLS sur toutes les tables avec des droits figés par un test, une seule écriture publique gardée par Turnstile et revalidée en SQL, une CSP sans `unsafe-inline`, des budgets de poids en CI, une approbation à deux relecteurs avant la production. En revanche, rien de ce qui permet de **tenir** en production n'est en place ou vérifié : pas de sauvegarde, pas de surveillance active, pas de rollback exécuté, aucune recette ni test de charge contre le vrai serveur, et la configuration des consoles n'a jamais été cochée.

**Maturité.** 3 sur 5 pour le produit, 1 à 2 sur 5 pour l'exploitation (détail : [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)).

**Avancement estimé vers une ouverture publique maîtrisée : environ 55 %** (méthode au §12).

**Points forts.** Architecture sobre et documentée (9 ADR), sécurité de la base testée en CI, pipeline bloquant, séparation staging / production pensée jusqu'aux garde-fous du workflow, préproduction déployée et smoke test vert le 29/11.

**Points faibles.** Sauvegarde et restauration inexistantes ; Sentry inactif (DSN absent des environnements GitHub) et aucune sonde UptimeRobot ; production jamais déployée ; aucune limitation de débit ; mentions légales incomplètes ; tests de bout en bout exclusivement sur données fictives.

**Risque principal.** Le calendrier : le concert est le 26/12, il reste 26 jours. La tentation sera d'ouvrir sans les P0 de continuité. C'est précisément pendant la campagne que les données ont de la valeur.

**Décision recommandée.** GO pour poursuivre la préparation de la production et lancer la recette en préproduction. NO-GO pour l'ouverture publique aujourd'hui. Ouverture réaliste le 06 ou 07/12 si les P0 sont faits.

## 2. Architecture actuelle

SPA React servie en Static Assets par un Worker Cloudflare, qui ne s'exécute que pour `/api/submit`, `/api/health` et `/t/:code`. Les lectures publiques vont directement à PostgREST (RPC SECURITY DEFINER, clé publiable). L'admin utilise supabase-js, Auth et TOTP, avec RLS. Statistiques précalculées par pg_cron. Deux environnements distants séparés (Workers, projets Supabase, environnements GitHub). Diagramme et détails : [ARCHITECTURE_CURRENT.md](ARCHITECTURE_CURRENT.md).

## 3. Architecture cible

La même, rendue exploitable, sur les offres gratuites (décision du 30/11) : sauvegarde planifiée hors Supabase, images servies par Cloudflare, Sentry et UptimeRobot actifs avec alertes, limitation de débit sur les écritures publiques, domaine optionnel. **Ni migration de plateforme, ni VPS, ni nouveau service.** Voir [ARCHITECTURE_TARGET.md](ARCHITECTURE_TARGET.md).

## 4. Comparaison

Les écarts sont opérationnels à 90 %. Un seul demande du code : la limitation de débit. Matrice complète : [GAP_ANALYSIS.md](GAP_ANALYSIS.md).

## 5. Audit fonctionnel

| Fonctionnalité | Composants | État | Tests | Risque | Prio avant prod |
|---|---|---|---|---|---|
| Accueil, compteurs, rappel de campagne | `src/pages/home`, `get_stats` | Implémenté | Unitaires + E2E (fictif) | Faible | Recette réelle |
| Choix des morceaux (recherche, filtres, limite de 20) | `features/catalog`, `get_catalog` | Implémenté | Unitaires + E2E | Faible | Recette réelle |
| Réordonnancement (glisser, flèches) | dnd-kit, `SortablePlaylist` | Implémenté | E2E (souris, clavier) | Tactile non testé sur appareil | **P0** (appareils) |
| Choix des guests | `GuestsStep` | Implémenté | Unitaires + E2E | Faible | — |
| Brouillon local et reprise | `features/draft` | Implémenté | Unitaires | Navigateurs intégrés | P0 (appareils) |
| Dépôt avec pseudo et Turnstile | `features/submit`, Worker, `submit_playlist` | Implémenté | Unitaires, Worker, pgTAP, E2E (Turnstile factice) | Turnstile réel dans WhatsApp / Instagram jamais testé | **P0** |
| Idempotence (double appui, coupure) | UUID + contrainte unique | Implémenté | pgTAP 030 | Faible | Recette appareils (mode avion) |
| Modération du pseudo (termes interdits) | `private.nickname_is_blocked` | Implémenté | pgTAP 020 | Faux positifs | — |
| Confirmation, carte PNG, partage | `features/share`, html-to-image | Implémenté | Unitaires + E2E | Téléchargement bloqué dans les navigateurs intégrés (repli : lien) | P0 (appareils) |
| Page publique `/t/:code` et aperçu OG | Worker `playlist-og`, `get_public_playlist` | Implémenté | Tests Worker | Aperçu WhatsApp jamais vu en vrai | P0 (appareils) |
| Résultats publics | `ResultsPage`, `stats_snapshot` | Implémenté | Unitaires + E2E + pgTAP 040 | pg_cron jamais vu sous charge | P0 (charge) |
| Pages légales | `LegalPage`, `messages.legal.fr.ts` | **Partiel** : identité de l'éditeur « À fournir » | Unitaires | Non-conformité | **P0** |
| Admin : connexion e-mail + TOTP | `features/admin/auth`, `is_admin()` | Implémenté | Unitaires, pgTAP, E2E (faux Supabase) | Réglages Auth distants inconnus | **P0** |
| Admin : catalogue, guests, termes, campagne | Pages admin, RLS | Implémenté | Unitaires + pgTAP 050 | — | Recette admin (PR #36) |
| Admin : import CSV | `importCsv`, `admin_import_catalog` | Implémenté (corrigé le 29/11) | Unitaires + pgTAP 070 | Import réel du catalogue pas encore fait | P0 (T-02) |
| Admin : set-lists, exclusion, export CSV | `admin_set_playlist_status`, `admin_export_playlists` | Implémenté (exclusion corrigée le 29/11, pg-safeupdate) | pgTAP 050, 090 | — | Recette admin |
| Admin : tableau de bord | `admin_dashboard` | Implémenté | Unitaires + E2E | — | — |
| Images du catalogue | Seau `catalogue` | Implémenté | pgTAP 100 | Droits d'auteur (cadrage D-3) | — |
| Journal d'administration | `admin_actions`, triggers d'audit | Implémenté | pgTAP | — | — |
| SEO (sitemap, retrait du `noindex`) | PR #35 | Non fusionné | — | Site non indexé | P1 (à l'ouverture) |
| Carte story, page hors ligne | — | Non implémenté (reporté v1.1) | — | — | P3 |

## 6. Supabase

- **Schéma et droits : solides et testés.** RLS sur 12/12 tables ; `anon` sans aucun droit de table ; quatre RPC publiques ; `submit_playlist` réservée à `service_role` ; toutes les fonctions SECURITY DEFINER avec `search_path = ''` ; droits par défaut retirés ; liste exacte des droits figée par `supabase/tests/080_revue_droits.test.sql`.
- **Admin.** `is_admin()` exige rôle `authenticated`, `aal2` et une ligne `admin_users`. Il renvoie `true` pour une connexion SQL directe (rôle `postgres`) : c'est voulu et documenté, mais tout rôle privilégié est donc admin.
- **Pooling.** Non applicable : aucune connexion PostgreSQL directe, tout passe par PostgREST.
- **Performance.** Statistiques précalculées par incrément de 5 000 lignes chaque minute, export par curseur, index adaptés. Point mineur : la recherche admin par pseudo (`ilike '%…%'`) n'utilise pas l'index.
- **À vérifier dans la console :** offre réelle (gratuite d'après la documentation), réglages Auth (revue §4.1 à 4.6), schémas exposés.
- **Sauvegardes :** disponible NON VÉRIFIÉ ; configurée : non ; vérifiée : non ; restauration testée : non. `backup.yml` et `keepalive.yml`, annoncés en architecture §11.4, n'existent pas.

## 7. Cloudflare

- Worker staging en ligne : `GET /api/health` le 30/11 → `200`, version `d2b56c8` (celle de `develop`), en-têtes de l'API conformes.
- Worker production **non déployé** : `GET /api/health` le 30/11 → `404` servi par Cloudflare. Rien ne répond encore à `PRODUCTION_URL`.
- En-têtes des pages vérifiés en staging (`GET /`, 30/11) : HSTS 1 an, CSP complète sans `unsafe-inline` qui n'autorise que le projet Supabase de staging et Turnstile, nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP, `noindex`. Le fichier `_headers` généré au build est donc bien appliqué par Cloudflare. La CSP n'autorise aucun hôte Sentry, ce qui confirme que le DSN est absent du build. Elle devra l'autoriser dès que T-06 sera fait, ce que le code prévoit déjà (`connect-src` construit depuis `VITE_SENTRY_DSN`).
- Les réponses de l'API ne portent pas HSTS (seuls les fichiers statiques le reçoivent). Sans effet, `*.workers.dev` impose déjà HTTPS.
- Secrets du Worker `hute` : NON VÉRIFIÉ.
- Turnstile : contrôle complet côté Worker (succès, action, hostname, délai, refus si injoignable). Widgets réels non testés.
- Pas de domaine : pas de WAF ni de règle de limitation. `caches.default` utilisé pour `/t/:code` est sans effet sur `*.workers.dev`.
- En-têtes de sécurité générés au build depuis une source unique, testés en E2E.
- CPU et dépendances du Worker : très légers, aucun risque de dépassement identifié ; à confirmer pendant le test de charge.

## 8. GitHub et CI/CD

| Capacité | Statut |
|---|---|
| 1. Qualité du code (lint, format) | Oui |
| 2. Types | Oui |
| 3. Tests (unitaires, Worker, SQL, E2E + axe) | Oui |
| 4. Build | Oui, plus budgets de poids |
| 5. Dépendances (`npm audit --audit-level=high`) | Oui |
| 6. Configuration (secrets dans le bundle, cohérence des projets Supabase) | Oui |
| 7. Déployer en staging | Oui, vérifié |
| 8. Valider le staging | Smoke test seulement ; E2E jamais lancés contre staging |
| 9. Bloquer un déploiement défectueux | Oui pour la CI ; smoke test + rollback pour le déploiement |
| 10. Approbation avant production | Oui (2 relecteurs, auto-approbation interdite, `main` seulement) |
| 11. Déployer en production | Écrit, jamais exécuté |
| 12. Rollback | Écrit, jamais exécuté ; impossible au premier déploiement |

Risques : l'environnement `staging` n'a aucune restriction de branche (ses secrets sont utilisables par un workflow lancé depuis n'importe quelle branche du dépôt) ; les PR de forks sont bien exclues de la prévisualisation ; contrôle « Workers Builds » en échec non diagnostiqué ; aucun tag de version.

## 9. Sécurité

Le code couvre validation, injection SQL, XSS, CSRF, injection de formules CSV, secrets hors bundle, en-têtes. Les lacunes sont ailleurs :

1. configuration distante non vérifiée (Auth, secrets du Worker, schémas exposés) ;
2. aucune limitation de débit (`/api/submit`, `increment_share`) ;
3. environnement GitHub `staging` ouvert à toutes les branches ;
4. MFA des comptes humains (GitHub, Cloudflare, Supabase) : NON VÉRIFIÉ.

`.env.local` et `.dev.vars` existent en local et sont bien ignorés par Git. Aucune valeur n'a été lue pour ce rapport.

## 10. Performance

Front mesuré (Lighthouse 96–99, LCP 2,0–2,5 s, 171–180 Ko) mais sur des pages en état d'erreur, sans données. Aucune mesure sous charge : le script k6 et son workflow existent, n'ont jamais tourné, et le secret qu'ils exigent (`SUPABASE_SECRET_KEY` dans `staging`) est absent. Le poste de coût le plus exposé est le trafic sortant Supabase (sondage `get_stats` toutes les 60 s par onglet visible).

## 11. Surveillance et sauvegardes

Sentry : code prêt, inactif faute de DSN. UptimeRobot : rien. Workers Logs : activés, journal JSON propre (ni IP, ni pseudo). Alertes : aucune. Sauvegardes : aucune. Procédures d'incident et de rollback : absentes (procédures métier présentes).

## 12. Maturité et méthode d'avancement

Détail des 17 dimensions : [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) §2.

Avancement pondéré, chaque bloc étant noté sur ce qui est **prouvé**, pas sur ce qui est écrit :

| Bloc | Poids | Avancement | Contribution |
|---|---|---|---|
| Fonctionnalités et code | 30 % | 90 % (MVP complet, CI verte ; reste légal et v1.1) | 27 |
| Tests automatisés | 10 % | 85 % (manquent k6 exécuté et un moteur non Chromium) | 8,5 |
| CI/CD | 10 % | 80 % (rollback et prod jamais exécutés) | 8 |
| Environnement de production | 10 % | 40 % (projet et environnement GitHub créés ; jamais déployé, config non vérifiée) | 4 |
| Sécurité de configuration | 10 % | 40 % (revue écrite, aucune case cochée, pas de limite de débit) | 4 |
| Surveillance et alertes | 10 % | 15 % (code Sentry et logs seulement) | 1,5 |
| Sauvegarde et continuité | 10 % | 10 % (procédure décrite seulement) | 1 |
| Recette réelle (appareils, charge, fans) | 10 % | 10 % (grilles prêtes, rien d'exécuté) | 1 |
| **Total** | 100 % | | **≈ 55 %** |

En temps de travail, l'écart restant est court (6 à 8 jours-personne d'après la roadmap) parce qu'il s'agit surtout de configuration et de vérification.

## 13. Go / No-Go

Grille complète : [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) §3.

- Préparation de la production : **GO** (déjà engagée).
- Recette en préproduction : **GO** dès T-02 et T-03.
- Production contrôlée : **NO-GO** aujourd'hui.
- Ouverture publique : **NO-GO**, 15 critères bloquants ouverts sur 21 (grille §3).

## 14. Plan de transition

Sept phases, 25 tâches, calendrier du 30/11 à l'ouverture le 06–07/12 : [ROADMAP_PRODUCTION.md](ROADMAP_PRODUCTION.md).

## 15. Après la production

Modèle de branches existant conservé, workflow d'évolution en 17 étapes, procédures de hotfix par type d'incident, règles de migration, rollback par couche : [POST_PRODUCTION_WORKFLOW.md](POST_PRODUCTION_WORKFLOW.md).

## 16. Budget

**Décision du porteur (30/11) : 0 $.** Toutes les offres restent gratuites, Supabase compris, pour une durée de vie de moins d'un mois. Ce choix n'est acceptable qu'avec trois compensations : sauvegarde planifiée chiffrée et restauration testée (T-05), images servies par Cloudflare et non par Supabase Storage (T-26), contrôle quotidien des quotas (T-12). Une réserve éventuelle de 10 $ n'est pas dépensée d'avance : elle servirait à passer Workers en offre payante (5 $) si le quota journalier était atteint. Détail : [COST_ESTIMATE.md](COST_ESTIMATE.md).

## 17. Tâches prioritaires

| Ordre | ID | Tâche | Prio |
|---|---|---|---|
| 1 | T-05 | Sauvegarde planifiée chiffrée et restauration testée (indispensable avec l'offre gratuite) | P0 |
| 2 | T-02 | Porteur : identité légale, catalogue réel | P0 |
| 3 | T-03 | Revue de configuration §4.1–4.10 sur staging puis prod | P0 |
| 4 | T-06 | Sentry (DSN) et UptimeRobot, alertes testées | P0 |
| 5 | T-26 | Images du catalogue servies par Cloudflare (ou monogrammes) | P0 |
| 6 | T-08 | Rollback écrit et exécuté en staging | P0 |
| 7 | T-07 | Test de charge k6 (ajouter le secret staging) | P0 |
| 8 | T-01 | Recette réelle et matrice d'appareils | P0 |
| 9 | T-11 | Limitation de débit des écritures publiques | P1 |
| 10 | T-09 | Premier déploiement de production, campagne fermée | P0 |

## 18. Recommandations finales

1. Ne pas ouvrir sans sauvegarde restaurée une fois et sans alerte reçue une fois. Ce sont deux demi-journées.
2. Rester sur les offres gratuites (décision du 30/11), à condition de compenser ce qu'elles n'apportent pas : sauvegarde toutes les 6 h, images hors Supabase, coup d'œil quotidien aux quotas. Si un jour l'argent existe, Supabase Pro (25 $) est la première dépense à faire.
3. Faire le premier déploiement de production **campagne fermée**, un jour avant l'ouverture : au premier déploiement, le rollback automatique ne peut pas fonctionner.
4. Ne pas acheter de VPS, de compute supérieur ni de PITR sans mesure : le test de charge tranchera.
5. Ne rien ajouter au périmètre fonctionnel d'ici l'ouverture. La v1.1 attendra.
