# Préparation à la production : maturité et Go / No-Go

Rapport principal : [REPORT.md](REPORT.md). Tâches : [ROADMAP_PRODUCTION.md](ROADMAP_PRODUCTION.md).

## 1. Phase actuelle

| Phase | HUTE ? | Preuve |
|---|---|---|
| En développement | Non : le MVP est fonctionnellement complet | CHANGELOG, PR #37 « release v1.0.0 » |
| En stabilisation | **Oui, en fin de stabilisation** | Corrections de la veille (pg-safeupdate, import CSV), `develop` gelé (PR #37) |
| Peut commencer la préparation de production | **Oui, et elle a déjà commencé** | Projet `hute-prod` créé le 29/11, environnement GitHub `production` configuré avec approbation, job de production écrit |
| Peut entrer en recette | **Oui**, en préproduction | Staging déployé avec migrations et smoke test verts le 29/11 |
| Peut être déployé en production contrôlée | **Pas encore** : sauvegarde, surveillance, configuration distante et rollback non vérifiés | §3 |
| Peut être ouvert à tous | **Non** | §3 |

## 2. Maturité par dimension (sur 5)

1 rudimentaire · 2 en construction · 3 opérationnel mais incomplet · 4 prêt pour production contrôlée · 5 production mature, monitorée et éprouvée.

Aucune dimension n'atteint 5 : rien n'a encore tourné en production.

| # | Dimension | Niveau | Justification et preuves | Limite | Pour passer au niveau suivant |
|---|---|---|---|---|---|
| 1 | Architecture | 4 | 9 ADR, frontières nettes (ESLint), Worker minimal, statistiques précalculées, aucune dépendance superflue | Jamais éprouvée sous trafic réel | T-07, T-09 |
| 2 | Fonctionnalités | 3 | Parcours fan et admin complets ; 115 E2E, ~300 tests unitaires | Tous les E2E tournent sur données fictives ; aucune recette avec le vrai serveur | T-01, T-10 |
| 3 | Base de données | 4 | Contraintes strictes, idempotence, migrations « étendre puis contracter », 11 fichiers pgTAP | Pas de sauvegarde | T-05 |
| 4 | Sécurité | 3 | Code solide (validation trois niveaux, CSP stricte, secrets hors bundle, revue du 29/11) | Configuration distante non vérifiée ; pas de limitation de débit | T-03, T-11 |
| 5 | Authentification | 3 | TOTP obligatoire par `aal2` côté base, session dédiée | Réglages Auth distants inconnus ; mot de passe à 6 en local | T-03 |
| 6 | RLS | 4 | RLS sur 12/12 tables, droits figés par le test 080 en CI | Pas rejouée sur une base distante | T-03 (§4.10) |
| 7 | Performance | 3 | Lighthouse 96–99, 171 Ko transférés, budgets en CI | Mesures sur état d'erreur ; aucun test de charge exécuté | T-07, T-21 |
| 8 | Frontend | 4 | WCAG AA vérifié par axe, responsive 320–1 440 px testé, reduced-motion | Chromium seul en automatique ; aucun appareil réel | T-01, T-18 |
| 9 | API | 4 | Une seule écriture publique, gardes en flux, catalogue d'erreurs (ADR-008), délais 3 s / 5 s | Aucune limite de débit | T-11 |
| 10 | Cloudflare | 2 | Workers staging et prod séparés, en-têtes générés | Pas de domaine, pas de WAF, cache `/t/` sans effet, secrets prod non vérifiés, prod jamais déployée | T-03, T-09, T-11 |
| 11 | GitHub CI/CD | 4 | CI complète et bloquante, protections, approbation prod à 2 relecteurs, garde-fous de projet | Rollback jamais exécuté, environnement staging ouvert à toutes les branches, pas de tag | T-08, T-14 |
| 12 | Monitoring | 2 | Code Sentry prêt, Workers Logs actifs, `/api/health` | DSN absent partout, aucun UptimeRobot, aucune alerte | T-06 |
| 13 | Sauvegardes | 1 | Rien en place ; `backup.yml` prévu mais absent ; offre Supabase non vérifiée | — | T-04, T-05 |
| 14 | Tests | 3 | Unitaires, Worker, SQL, E2E + axe, script k6 | k6 jamais lancé, aucun test contre un vrai serveur | T-07, T-01 |
| 15 | Documentation | 4 | README, CHANGELOG, cadrage, architecture, ADR, procédures métier, recette, revue sécurité | `rollback.md` et procédure de restauration annoncées mais absentes | T-08, T-13 |
| 16 | Gestion des incidents | 1 | Procédures métier (exclusion, retrait, campagne) seulement | Aucun runbook, aucune alerte, aucune astreinte | T-13, T-06 |
| 17 | Préparation à la production | 2 | Environnements créés, pipeline écrit | Les critères CA-NF-03, CA-NF-07, CA-NF-09, CA-NF-11 sont ouverts | Tous les P0 |

**Lecture globale : 3 sur 5 pour le produit, 1 à 2 sur 5 pour l'exploitation.** La moyenne arithmétique (3,0) n'a pas de sens ici : les dimensions 13 et 16 sont bloquantes à elles seules.

## 3. Grille Go / No-Go

| Critère | État | Preuve | Bloquant ? | Action |
|---|---|---|---|---|
| Fonctionnalités essentielles opérationnelles | Implémentées, vérifiées sur données fictives | CI verte PR #37 | Oui jusqu'à T-01 | T-01 |
| Parcours critiques validés (dépôt réel, partage, admin TOTP) | NON VÉRIFIÉ sur vrai serveur | Recette §5 vide | **Oui** | T-01 |
| Bugs bloquants corrigés | Aucun bloquant connu dans le code | Revue sécurité §1, recette §4 | Non | — |
| Tests suffisamment documentés | Oui | `docs/recette/` | Non | — |
| Séparation staging / production vérifiée | Dans le dépôt et GitHub : oui. Dans les consoles : NON VÉRIFIÉ | `wrangler.toml`, API GitHub | **Oui** | T-03 |
| Sécurité vérifiée | Code : oui. Configuration distante : NON VÉRIFIÉ | Revue §4 non cochée | **Oui** | T-03 |
| RLS testées | En CI : oui. Sur base distante : non | Test 080 | **Oui** (rejeu §4.10) | T-03 |
| Secrets correctement protégés | Bundle et dépôt : oui. Secrets du Worker `hute` : NON VÉRIFIÉ | `check:secrets`, `.gitignore` | **Oui** | T-03 |
| Sauvegardes disponibles | Non | — | **Oui** | T-04, T-05 |
| Restauration testée | Non | CA-NF-09 ouvert | **Oui** | T-05 |
| Monitoring opérationnel | Non (DSN absent, pas de sonde) | Variables GitHub | **Oui** | T-06 |
| Alertes testées | Non | — | **Oui** | T-06 |
| Déploiement maîtrisé | Staging : oui. Prod : jamais exécuté | Runs `Deploy` | Oui jusqu'à T-09 | T-09 |
| Rollback documenté | Non (`rollback.md` absent) ; jamais exécuté | — | **Oui** | T-08 |
| Performances acceptables | Front : oui (Lighthouse). Sous charge : inconnu | Recette §3.1 | **Oui** | T-07 |
| Tests sur appareils réels | Non | Recette §5 | **Oui** | T-01 |
| Tests de charge documentés | Procédure oui, exécution non | `test-de-charge.md`, aucun run | **Oui** | T-07 |
| Domaine et configurations validés | Pas de domaine (choix assumé) ; Site URL Auth NON VÉRIFIÉ | ADR-001 | Non (domaine) / Oui (Site URL, dans T-03) | T-03 |
| Procédures d'incident | Non | — | Non pour la prod contrôlée, **oui pour l'ouverture** | T-13 |
| Mentions légales complètes | Non (« À fournir ») | `messages.legal.fr.ts` | **Oui pour l'ouverture** | T-02 |
| Limitation de débit | Non | ADR-001 | Non pour la prod contrôlée, oui pour l'ouverture (recommandé) | T-11 |

## 4. Décisions

- **Préparation de la production : GO.** Elle est déjà engagée et doit se poursuivre dès maintenant.
- **Recette en préproduction : GO**, dès que T-02 (catalogue) et T-03 (configuration staging) sont faits.
- **Production contrôlée (déploiement, campagne fermée) : NO-GO aujourd'hui**, GO dès que T-03, T-04, T-05, T-06, T-07 et T-08 sont faits et que T-01 ne révèle aucun bloquant.
- **Ouverture publique : NO-GO.** 15 critères bloquants ouverts sur 21 (§3). Ouverture possible vers le 06–07/12 si le calendrier de la roadmap tient.
