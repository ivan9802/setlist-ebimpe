# Analyse des écarts

Rapport principal : [REPORT.md](REPORT.md). Tâches correspondantes : [ROADMAP_PRODUCTION.md](ROADMAP_PRODUCTION.md).

Statuts : **COMPLET ET VÉRIFIÉ** (preuve d'exécution), **IMPLÉMENTÉ MAIS NON VÉRIFIÉ** (code ou config présents, jamais vus fonctionner sur un environnement réel), **PARTIEL**, **NON IMPLÉMENTÉ**, **NON VÉRIFIÉ** (inaccessible à l'audit), **NON APPLICABLE**.

« Vérifié » veut dire ici : prouvé par une exécution visible (CI verte, run de déploiement, test). Un fichier de configuration n'est jamais une preuve de fonctionnement.

## 1. Matrice

### Supabase

| Élément | État actuel | Cible | Écart | Risque | Prio | Action |
|---|---|---|---|---|---|---|
| Offre Supabase | Projets `hute-prod` et `hute-staging` dans la même organisation (CLI, 30/11). **Décision du 30/11 : rester en Free** (budget nul) | Free avec compensations (T-05, T-12, T-26) | Offre réelle inconnue | Gratuit : pas de sauvegarde exploitable, pause après inactivité, 5 Go de trafic sortant | P0 | T-04 |
| Schéma, contraintes, migrations | COMPLET ET VÉRIFIÉ : 10 migrations, appliquées en préproduction par `deploy.yml` (run du 29/11) | Idem | Aucun | — | — | — |
| RLS sur les 12 tables | COMPLET ET VÉRIFIÉ en local/CI (`supabase/tests/080_revue_droits.test.sql` fige les droits de chaque rôle) | Vérifiée aussi sur l'environnement déployé | Rejeu manuel sur staging et prod non fait (revue §4.10) | Écart entre base locale et base distante | P0 | T-03 |
| Fonctions SECURITY DEFINER | COMPLET ET VÉRIFIÉ : `search_path = ''` partout, `revoke` par défaut, droits par défaut retirés (`20261129000200`) | Idem | Aucun | — | — | — |
| `is_admin()` | IMPLÉMENTÉ ET TESTÉ (pgTAP) : renvoie `true` pour tout rôle hors `anon/authenticated/service_role` (connexion SQL directe) | Idem, documenté | Comportement voulu mais à connaître | Tout rôle PostgreSQL privilégié est admin | P3 | Documenter |
| Auth admin (TOTP, inscriptions fermées, mot de passe) | NON VÉRIFIÉ sur staging et prod. Local : inscriptions fermées, mot de passe 6 caractères (`supabase/config.toml:184`) | Revue §4.1 à 4.6 cochée | Cases toutes vides dans `docs/recette/revue-securite.md` | Prise de contrôle de l'admin | P0 | T-03 |
| Storage `catalogue` | IMPLÉMENTÉ MAIS NON VÉRIFIÉ : seau public, 500 Ko, WebP/JPEG/PNG, écriture admin (test 100) | Idem | Pas de test distant | Faible | P2 | — |
| pg_cron `refresh_stats` | IMPLÉMENTÉ, testé en local (040, 090). En préproduction : NON VÉRIFIÉ | Vérifié sous charge | Pas de test de charge | Statistiques figées si le job échoue | P0 | T-07 |
| Index | COMPLET pour les accès publics. Recherche admin par pseudo en `ilike '%…%'` : l'index `lower(nickname)` ne sert pas | Idem | Mineur, côté admin seulement | Lenteur de la recherche admin au-delà de ~50 000 lignes | P3 | Index trigram si besoin |
| Pagination | COMPLET : export par curseur (`admin_export_playlists`, 5 000 max), statistiques précalculées | Idem | Aucun | — | — | — |
| Pooling / Supavisor | NON APPLICABLE : aucune connexion directe, tout passe par PostgREST | — | — | — | — | — |
| Realtime, Edge Functions | NON APPLICABLE (non utilisés, choix ADR-004) | — | — | — | — | — |
| Sauvegardes | NON IMPLÉMENTÉ : `backup.yml` prévu (architecture §11.4) mais absent ; offre NON VÉRIFIÉE | Sauvegarde quotidienne + copie hors Supabase | Total | Perte des participations | P0 | T-04, T-05 |
| Restauration testée | NON IMPLÉMENTÉ (CA-NF-09 ouvert) | Une restauration réussie | Total | Sauvegarde inutilisable le jour J | P0 | T-05 |
| Anti-pause (offre gratuite) | NON IMPLÉMENTÉ : `keepalive.yml` prévu, absent | Sans objet pendant la campagne (activité continue) ; export final avant la fin | Aucun pendant la campagne | Pause après la campagne, sans conséquence si l'export est fait | P2 | T-23 |

### Cloudflare

| Élément | État actuel | Cible | Écart | Risque | Prio | Action |
|---|---|---|---|---|---|---|
| Worker staging distinct | COMPLET ET VÉRIFIÉ (`wrangler.toml [env.staging]`, déploiement et smoke test verts le 29/11) | Idem | Aucun | — | — | — |
| Worker production | NON DÉPLOYÉ (vérifié le 30/11 : `GET /api/health` → 404 Cloudflare, sans en-têtes du Worker). Configuration prête dans `wrangler.toml` et `deploy.yml` | Déployé, smoke test vert | Premier déploiement à faire | Au premier déploiement, le rollback automatique est impossible (aucune version précédente) | P0 | T-09 |
| Secrets du Worker `hute` | NON VÉRIFIÉ (posés à la main par `wrangler secret put`) | Posés, du bon projet | Inconnu | Sans eux, `/api/submit` répond « indisponible » | P0 | T-03 |
| Turnstile | IMPLÉMENTÉ ET TESTÉ en unitaire (action, hostname, délai 3 s, refus si injoignable). Widget réel : NON VÉRIFIÉ | Un widget par environnement, testé sur téléphone | Pas de test réel | Fans bloqués dans les navigateurs intégrés | P0 | T-01 |
| Limitation de débit | NON IMPLÉMENTÉ. Accepté dans ADR-001 car indisponible sans domaine | `/api/submit` et `increment_share` limités | Total | Remplissage de la base par un robot qui résout Turnstile ; compteurs de partage gonflés ; consommation du quota de 100 000 requêtes | P1 | T-11 |
| WAF | NON APPLICABLE sans zone (pas de domaine) | Règles gérées si domaine | Dépend du domaine | — | P2 | T-17 |
| Cache | Statique : COMPLET (`/assets/*`, `/fonts/*` immuables, `_headers` généré). `/t/:code` : cache 60 s via `caches.default`, **sans effet sur `*.workers.dev`** | Cache effectif ou supprimé | Code mort en l'état | Chaque aperçu WhatsApp coûte un appel base | P2 | T-17 |
| HTTPS / HSTS / en-têtes | IMPLÉMENTÉ (`shared/security-headers.ts`, 140 tests E2E). Staging : **COMPLET ET VÉRIFIÉ** le 30/11. `/api/health` porte les en-têtes de l'API ; `/` porte HSTS (1 an), la CSP complète sans `unsafe-inline` (Supabase staging et Turnstile seulement), nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP, `noindex`. Prod : à refaire après le premier déploiement | Même contrôle sur prod | Contrôle manuel | Faible | P1 | T-09 |
| Observabilité Workers | IMPLÉMENTÉ (`observability.enabled`, journal JSON sans IP ni pseudo) | Lu et filtré au moins une fois | Jamais consulté en situation | Diagnostic lent | P1 | T-06 |
| DNS, domaine personnalisé | NON IMPLÉMENTÉ (choix assumé : `*.workers.dev`) | Optionnel | — | Lien peu mémorisable, pas de WAF | P2 | T-17 |
| Contrôle « Workers Builds » | En échec sur les PR, cause non lue (recette §7.2) | Corrigé ou déconnecté | Non résolu | Un vrai échec de build passerait inaperçu | P1 | T-15 |

### GitHub et CI/CD

| Élément | État actuel | Cible | Écart | Risque | Prio | Action |
|---|---|---|---|---|---|---|
| Lint, format, types, tests, build, budgets, secrets, `npm audit` | COMPLET ET VÉRIFIÉ (`ci.yml`, contrôles verts sur PR #37) | Idem | Aucun | — | — | — |
| Tests SQL en CI | COMPLET ET VÉRIFIÉ | Idem | Aucun | — | — | — |
| E2E + axe | COMPLET ET VÉRIFIÉ sur données fictives, Chromium seul | + un moteur non Chromium | Firefox/WebKit absents | Régression Safari non détectée | P2 | T-18 |
| Protection `main` / `develop` | COMPLET ET VÉRIFIÉ (API GitHub) | Idem | Aucun | — | — | — |
| Approbation production | COMPLET ET VÉRIFIÉ (2 relecteurs, auto-approbation interdite, `main` seulement) | Idem | Aucun | — | — | — |
| Environnement `staging` | PARTIEL : secrets présents, aucune restriction de branche | Limité à `develop` + branches de PR | Secrets utilisables par tout workflow de toute branche | Fuite du jeton Cloudflare de staging par une branche de contributeur | P1 | T-14 |
| Migrations en déploiement | COMPLET ET VÉRIFIÉ en staging ; prod : dry-run puis push | + sauvegarde juste avant | Pas de sauvegarde préalable | Migration fautive sans retour arrière | P1 | T-05 |
| Rollback Worker | IMPLÉMENTÉ MAIS NON VÉRIFIÉ (`wrangler rollback` si smoke test KO) | Testé une fois en staging | Jamais exécuté | Rollback qui échoue le jour J | P0 | T-08 |
| Procédure de rollback | NON IMPLÉMENTÉ : `docs/procedures/rollback.md` annoncé (architecture §11.3) mais absent | Écrite | Total | Improvisation pendant un incident | P1 | T-08 |
| Tags et releases | NON IMPLÉMENTÉ (aucun tag ; prévu par CONTRIBUTING.md) | `v1.0.0` à la première release | — | Traçabilité faible | P2 | T-16 |
| Mises à jour de dépendances | NON IMPLÉMENTÉ (pas de Dependabot ni Renovate) | Alertes de sécurité au moins | — | Faille connue non vue | P2 | T-19 |

### Surveillance et continuité

| Élément | État actuel | Cible | Écart | Risque | Prio | Action |
|---|---|---|---|---|---|---|
| Sentry | IMPLÉMENTÉ (init tardive, `beforeSend`, sans PII) mais **inactif** : `VITE_SENTRY_DSN` absent des deux environnements GitHub | Actif, alerte configurée | DSN et projet Sentry | Erreurs des fans invisibles | P0 | T-06 |
| UptimeRobot | NON IMPLÉMENTÉ (aucune trace) | 3 sondes, alertes | Total | Panne découverte par les fans | P0 | T-06 |
| Alertes testées | NON IMPLÉMENTÉ | Une alerte reçue volontairement | Total | — | P0 | T-06 |
| Suivi des quotas | PARTIEL : rappel des quotas dans le tableau de bord admin (liens consoles) | Seuils surveillés pendant la campagne | Pas d'alerte | Quota atteint en plein pic | P1 | T-12 |
| Procédure d'incident | NON IMPLÉMENTÉ (procédures métier seulement : campagne, exclusion, retrait, console SQL, images, test de charge) | Runbook incident | Total | — | P1 | T-13 |

### Sécurité applicative

| Élément | État actuel | Prio |
|---|---|---|
| Validation des entrées | COMPLET ET VÉRIFIÉ : trois niveaux (front, Zod dans le Worker, SQL), tests unitaires, Worker et pgTAP | — |
| Injection SQL | COMPLET : aucune concaténation, RPC paramétrées, filtre admin échappé (`likeEscape`) | — |
| XSS | COMPLET : React, balises OG échappées (`escapeHtml`), CSP sans `unsafe-inline` | — |
| CSRF | COMPLET : pas de cookie de session public, contrôle `Origin` sur `/api/submit`, admin en jeton Bearer | — |
| Export CSV | COMPLET : cellules neutralisées contre les formules | — |
| Secrets dans le bundle | COMPLET ET VÉRIFIÉ (`check:secrets` en CI) | — |
| Fichiers `.env.local` / `.dev.vars` | Présents en local, **ignorés par Git** (vérifié par `git check-ignore`) | — |
| Dépôt public | Les références de projets Supabase sont visibles (`wrangler.toml`, README) : ce ne sont pas des secrets | — |
| Mentions légales | PARTIEL : éditeur, directeur de publication, adresses des hébergeurs marqués « À fournir » (`src/lib/messages.legal.fr.ts`) | P0 |

## 2. Synthèse des écarts

Le code et la chaîne de contrôle sont au niveau d'une production. Les écarts sont presque tous **opérationnels** : configuration distante jamais vérifiée, surveillance absente, sauvegarde absente, tests jamais lancés sur le vrai serveur. Aucun n'impose de réécrire du code, sauf la limitation de débit (T-11).
