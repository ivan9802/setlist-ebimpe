# Modifier HUTE après la mise en production

Rapport principal : [REPORT.md](REPORT.md).

Le dépôt a déjà un modèle de branches et un pipeline adaptés (`CONTRIBUTING.md`, `ci.yml`, `deploy.yml`). Ce document ne propose pas d'en changer : il fixe le mode opératoire une fois les fans présents, et ajoute ce qui manque (rollback écrit, hotfix, gel, migrations risquées).

## 1. Branches (existant, conservé)

| Branche | Rôle | Fusion |
|---|---|---|
| `main` | Production. Chaque commit = une version déployée | PR depuis `develop` (release) ou `hotfix/*`, merge commit, 1 approbation + approbation de l'environnement `production` |
| `develop` | Intégration = préproduction (déployée automatiquement sur `hute-staging`) | PR, squash |
| `feat/*`, `fix/*` | Sujet court, depuis `develop` | PR vers `develop` |
| `chore/*`, `docs/*`, `ci/*` | Outillage, documentation | PR vers `develop` |
| `hotfix/*` | Correctif urgent, depuis `main` | PR vers `main`, puis PR `main` → `develop` |

`feature/frontend` et `feature/backend` (branches d'équipe) peuvent être supprimées après la release : pendant la campagne, une branche courte par sujet suffit et réduit les conflits.

## 2. Une évolution normale

1. **Besoin** : décrit en une phrase, avec le critère d'acceptation.
2. **Issue** GitHub, étiquetée `feat` ou `fix`, priorité.
3. **Branche** `feat/<sujet>` depuis `origin/develop`.
4. **Développement** avec ses tests (unitaires, SQL si la base change, E2E si un écran change).
5. `npm run ci`, `npm run db:test`, `npm run build:mock && npm run test:e2e` en local.
6. **Sécurité** : aucun secret ni donnée personnelle dans le diff ; toute nouvelle fonction SQL a son `revoke` et apparaît dans le test 080.
7. **PR vers `develop`** avec le modèle (`.github/pull_request_template.md`) et une entrée CHANGELOG.
8. **Revue** par une autre personne ; CI verte ; la version de prévisualisation (`pr-<n>`) est testée sur téléphone si l'interface change.
9. **Fusion** : déploiement automatique sur `hute-staging` (migrations, Worker, smoke test).
10. **Test** en préproduction : le scénario de l'issue, plus un parcours complet rapide.
11. **Recette validée** : une ligne dans l'issue (« testé sur staging le …, par … »).
12. **Release** : PR `develop` → `main` intitulée `release: vX.Y.Z`, avec le résumé du CHANGELOG et la liste des migrations.
13. **Approbation** de l'environnement `production` par un des deux relecteurs (pas l'auteur).
14. **Déploiement** automatique : migrations, build, Worker, smoke test.
15. **Vérification** : `/api/health` sert la nouvelle version, un dépôt réel en mode privé, Sentry sans nouvelle erreur.
16. **Surveillance** renforcée pendant 1 h ; **tag** `vX.Y.Z`.
17. **Rollback** si nécessaire (§5).

**Gel pendant la campagne** (architecture §11.2) : aucun déploiement non correctif dans les 48 h qui suivent une annonce attendue, ni la veille et le jour du concert.

## 3. Corrections urgentes

| Situation | Première action (< 5 min) | Ensuite |
|---|---|---|
| **Bug critique** (dépôt impossible, page blanche) | Si la dernière release est en cause : `wrangler rollback` (§5.2) | `hotfix/*` depuis `main`, test sur la version de prévisualisation, PR vers `main`, approbation, puis report sur `develop` |
| **Incident de sécurité** (fuite de clé, accès admin suspect) | Fermer la campagne (`docs/procedures/campagne.md`). Faire tourner la clé concernée : nouvelle clé secrète Supabase, `wrangler secret put`, révocation de l'ancienne ; jeton GitHub/Cloudflare révoqué | Lire `admin_actions` et les journaux Auth, évaluer les données touchées. Notification à l'ARTCI si des données personnelles sont concernées (loi 2013-450) |
| **Indisponibilité** | Identifier la couche : UptimeRobot dit laquelle des trois sondes tombe (`/`, `/api/health`, `get_stats`). Pages de statut Cloudflare et Supabase | Si c'est un quota : passage temporaire à l'offre payante concernée. Message aux fans sur les réseaux |
| **Régression** | Rollback du Worker | Correctif par `hotfix/*` avec test de non-régression |
| **Erreur de données** (participations fausses, classement faux) | Ne rien supprimer. Exclusion (`docs/procedures/exclusion.md`) plutôt que suppression ; `admin_refresh_stats_full()` pour recalculer | Si la donnée est perdue : restauration dans un projet temporaire, puis réimport ciblé (§5.4) |

Un hotfix passe quand même par la CI complète et l'approbation de production. Ce qui est raccourci, c'est la recette (le scénario du bug seulement), pas les contrôles.

## 4. Migrations PostgreSQL

Règles déjà posées (architecture §11.2) et à maintenir :

- **Versionnées** dans `supabase/migrations/`, jamais modifiées une fois fusionnées dans `develop`.
- **Étendre puis contracter** : on ajoute (colonne nullable, nouvelle fonction) dans la release N ; on retire seulement dans une release N+1, quand plus aucun code en production ne lit l'ancien objet. Ainsi le rollback du Worker reste toujours compatible avec le schéma.
- **Validées** : test pgTAP en CI, droits figés par le test 080, application réelle sur `hute-staging` par `deploy.yml`.
- **Sauvegarde juste avant** une migration risquée en production (dump manuel ou déclenchement du workflow de sauvegarde), à ajouter à la check-list de release.
- **Dry-run** affiché par le job de production (`supabase db push --dry-run`) : le relecteur le lit avant d'approuver.
- **Irréversibles** (suppression de colonne, transformation de données) : interdites pendant la campagne. Après la campagne, une migration corrective vers l'avant est écrite **avant** la migration risquée et décrite dans `docs/procedures/rollback.md`.
- **Pas de `DELETE` / `UPDATE` sans `WHERE`** dans les fonctions (pg-safeupdate, test 090).

## 5. Rollback

### 5.1. Quand

Smoke test en échec (automatique) ; taux d'erreurs Sentry qui monte après un déploiement ; dépôt impossible ; écran cassé sur un parcours critique. Si le doute dure plus de 10 minutes après un déploiement, on revient en arrière puis on analyse.

### 5.2. Front et Worker

Le front (assets) et le Worker sont publiés ensemble : `npx wrangler rollback` (prod) ou `--env staging` ramène la version précédente, assets compris, en moins d'une minute. Le job de production le fait déjà automatiquement si le smoke test échoue. **Exception : au tout premier déploiement il n'existe pas de version précédente.** Le repli est alors la fermeture de la campagne.

### 5.3. Migration SQL

On ne « dé-migre » pas. Grâce à « étendre puis contracter », l'ancien Worker fonctionne avec le nouveau schéma : le rollback du Worker suffit. Si la migration elle-même est fausse, on écrit une migration corrective vers l'avant, qui passe par le circuit hotfix.

### 5.4. Quand le rollback ne suffit pas

Données modifiées ou perdues. Procédure : restaurer la dernière sauvegarde **dans un projet temporaire** (jamais par-dessus la production), comparer, réimporter seulement les lignes manquantes ou fausses, recalculer les statistiques. Les participations reçues entre la sauvegarde et l'incident sont conservées puisque la production n'est pas écrasée.

## 6. Gestion des fonctionnalités

| Outil | Pertinence pour HUTE |
|---|---|
| Feature flags | Faible pendant la campagne : une seule campagne, un seul public. Le seul interrupteur utile existe déjà : ouvrir ou fermer la campagne (`campaign_settings`). Un drapeau dans `campaign_settings` suffira pour la carte story (v1.1) |
| Activation progressive / canary | Non justifiée au volume attendu. Les versions de prévisualisation par PR jouent le rôle de test avant diffusion |
| Tests utilisateurs | Oui : le test à 5 fans (recette §6) avant l'ouverture, puis l'observation des durées de composition dans le tableau de bord |
| Release notes | Oui : le CHANGELOG existe ; chaque release reprend sa section dans la release GitHub |
| Versioning | SemVer déjà adopté ; ajouter le tag à chaque release (aucun tag aujourd'hui) |
