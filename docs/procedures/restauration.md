# Sauvegarde et restauration

| | |
|---|---|
| **Pourquoi** | Avec l'offre gratuite de Supabase, il n'y a aucune sauvegarde côté Supabase. `backup.yml` est la seule protection des participations (audit de production, T-05 ; architecture §11.4) |
| **Quoi** | Les données du schéma `public` (set-lists, catalogue, guests, campagne, classements, termes interdits, journal). Le schéma vient des migrations du dépôt ; les comptes admin se recréent (`admin-console-sql.md` §1) |
| **Quand** | Toutes les 6 heures (production), et à la demande (préproduction ou production) |
| **Où** | Artefact GitHub `sauvegarde-<cible>-<date>` gardé **30 jours**, chiffré avec la clé publique GPG du porteur. Le dépôt est public : rien n'est jamais publié en clair |
| **Second filet** | Export CSV quotidien des set-lists depuis l'écran admin (**Set-lists → Exporter**), rangé hors ligne par le porteur |

## Mise en place (une fois)

1. **Porteur : créer la paire de clés GPG** sur son ordinateur (Windows : Gpg4win/Kleopatra ; macOS et Linux : `gpg`).
   ```sh
   gpg --quick-gen-key "Sauvegardes HUTE <adresse@exemple.ci>" default default 1y
   gpg --armor --export adresse@exemple.ci > cle-sauvegarde.asc
   ```
   Garder la clé privée **hors ligne** (clé USB, gestionnaire de mots de passe) avec sa phrase secrète. Sans elle, aucune sauvegarde n'est lisible, par personne.
2. **Verser la clé publique** dans le dépôt : `docs/securite/cle-sauvegarde.asc`, par une PR vers `develop`. Elle n'est pas secrète.
3. **Admin du dépôt : créer l'environnement GitHub `sauvegarde`** (Settings → Environments), **sans règle d'approbation** (sinon chaque sauvegarde planifiée attend un clic) :
   - secrets `SUPABASE_ACCESS_TOKEN` (jeton `sbp_…`) et `SUPABASE_DB_PASSWORD` (mot de passe de la base **hute-prod**) ;
   - variable `SUPABASE_PROJECT_REF` = `fqkbrbdgzqptydjsvygo`.

   La préproduction utilise l'environnement `staging`, qui contient déjà ces valeurs.
4. **Premier essai** : Actions → **Sauvegarde** → **Run workflow** → cible `staging`. Le job doit être vert, avec un artefact et le comptage des lignes par table dans « Summary ».

Le workflow refuse de tourner sans clé publique (jamais de copie en clair) et vérifie que le projet visé est bien celui de `wrangler.toml` pour la cible.

## Restaurer

À faire si des données sont perdues ou abîmées : migration fautive, suppression par erreur, incident Supabase.

1. **Fermer la campagne** (`campagne.md` §4) pour qu'aucune participation n'arrive pendant l'opération. Noter l'heure.
2. **Choisir la sauvegarde** : Actions → **Sauvegarde** → le dernier run vert **avant** l'incident → artefact `sauvegarde-…` (fichier zip). Il contient `donnees-….sql.gpg` et `comptage-….tsv`.
3. **Porteur : déchiffrer**, sur son ordinateur :
   ```sh
   gpg --decrypt donnees-production-AAAAMMJJTHHMMZ.sql.gpg > donnees.sql
   ```
4. **Se connecter à la base cible.** Supabase → projet → **Connect** → **Session pooler** (compatible IPv4) → copier l'adresse et y mettre le mot de passe de la base. `psql` 17 ou plus est nécessaire ; sans installation, avec Docker :
   ```sh
   docker run --rm -it -v "$PWD:/w" -w /w postgres:17 psql "postgresql://postgres.<ref>:<mot-de-passe>@<hôte>.pooler.supabase.com:5432/postgres"
   ```
5. **Vider puis recharger**, dans `psql`, depuis le dossier qui contient le dépôt et `donnees.sql` :
   ```
   \set ON_ERROR_STOP on
   begin;
   \i supabase/restauration/vider.sql
   \i donnees.sql
   commit;
   ```
   Vidage et chargement forment **une seule transaction** : en cas d'erreur, rien n'est vidé ni chargé, la base reste telle qu'avant (taper `rollback;` puis recommencer). Les comptes admin et l'authentification ne sont pas touchés.
6. **Vérifier** :
   ```
   \i supabase/restauration/comptage.sql
   ```
   Le résultat doit être **identique**, ligne pour ligne, au fichier `comptage-….tsv` de l'artefact. Puis ouvrir le site : résultats, une page `/t/:code` connue, l'écran admin.
7. **Rouvrir la campagne** si elle était ouverte, puis **effacer** `donnees.sql` (`shred -u donnees.sql`, ou suppression définitive) : il contient les pseudos en clair.
8. Noter l'incident dans Notion (BUGS & BLOCAGES) : cause, sauvegarde utilisée, participations perdues entre la sauvegarde et l'incident.

**Restauration dans un projet neuf** (projet Supabase perdu) : appliquer d'abord les migrations (`supabase db push`), puis les étapes 4 à 7, puis recréer le compte admin (`admin-console-sql.md` §1).

## Répétition

| Date | Où | Résultat |
|---|---|---|
| 30/11/2026 | Base locale (PostgreSQL 16, migrations du dépôt) : 300 set-lists, catalogue HIMRA réel (150 titres), exclusion, partages, terme interdit, journal | Mêmes commandes que `backup.yml` et cette fiche. Comptages identiques sur les 11 tables, données identiques à l'octet près après une nouvelle extraction, aucun texte clair dans le fichier chiffré, page publique et classement corrects, nouvelle set-list sans collision d'identifiant, compte admin conservé. Un chargement interrompu (fichier tronqué) ne vide rien. Vider et recharger : 0,2 s |
| À faire | Préproduction, avec la clé du porteur | Critère T-05 : restauration complète d'une sauvegarde de `staging`, comptages identiques, durée notée ici |
