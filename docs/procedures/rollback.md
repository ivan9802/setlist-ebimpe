# Retour arrière : Worker et migrations

Cette procédure sert à la mise en production de `develop` vers `main` de décembre 2026 : version en production `cf4b23e`, 11 migrations à appliquer (de `20261206000100` à `20261215000100`). Toute exécution en production demande l'accord écrit du porteur (CLAUDE.md).

État : **rédigée, pas encore répétée**. À répéter en préproduction avant la mise en production (section 4).

## 1. Principe

- **Les migrations ne s'annulent pas.** Elles ajoutent sans retirer (« étendre puis contracter »). L'ancien Worker continue de fonctionner sur le nouveau schéma : `submit_playlist` reste une enveloppe de la dernière version, et `get_catalog` et `get_stats` gardent leur forme.
- **On ramène le code** : le Worker, qui sert aussi le frontend statique, revient à la version précédente.
- **La base ne se « contracte » qu'en dernier recours**, après sauvegarde, par une **nouvelle** migration passée en revue. On ne modifie jamais une migration appliquée.

## 2. Ramener le Worker

Le workflow *Deploy* le fait seul si le smoke test échoue juste après le déploiement (`wrangler rollback`).

À la main, si un problème apparaît plus tard :

1. Avant tout, dans *Admin › Campagne*, **remettre les plafonds à 20 titres et 5 guests au plus** si on les avait relevés (DEF-29). L'ancien frontend lit les plafonds de la campagne, alors que l'ancien Worker refuse plus de 20 titres ou 5 guests : un plafond à 30 laisserait les fans composer une set-list qui serait refusée à l'envoi.
2. Revenir à la version précédente :
   ```bash
   npx wrangler deployments list             # repérer la version qui sert cf4b23e
   npx wrangler rollback <version-id> --message "Retour arrière : <raison>"
   ```
   Autre possibilité : *Cloudflare › Workers › tracklist › Deployments › Rollback*.
3. Vérifier :
   ```bash
   curl -s https://<domaine-de-production>/api/health   # "version":"cf4b23e"
   ```
   Puis ouvrir l'accueil, composer et envoyer une set-list de test **en préproduction seulement**.
4. Noter l'opération dans le journal d'incident : heure, version, raison.

Ce que voient les Ultras après un retour arrière :

- les votes, le casting libre et les nouvelles pages de confirmation disparaissent ;
- un vote en cours répond 404 ;
- les participations déjà enregistrées restent en base (`docs/procedures/defis.md`, « Déployer les défis de vote »).

## 3. Contracter la base (dernier recours)

À ne faire que si le retour arrière doit durer et que des données nouvelles gênent. Il faut d'abord une sauvegarde vérifiée (`restauration.md`), puis une migration nouvelle passée en revue.

- **Plafonds DEF-29 :** on peut remettre les anciennes bornes sans toucher aux set-lists déjà enregistrées, en déclarant les contraintes `not valid` :
  ```sql
  update public.campaign_settings set max_tracks = least(max_tracks, 20), max_guests = least(max_guests, 5);
  alter table public.campaign_settings
    add constraint campaign_settings_max_tracks_check check (max_tracks between 1 and 20),
    add constraint campaign_settings_max_guests_check check (max_guests between 0 and 5),
    drop constraint campaign_settings_max_tracks_range,
    drop constraint campaign_settings_max_guests_range;
  alter table public.playlists
    add constraint playlists_track_ids_check check (cardinality(track_ids) between 1 and 20) not valid,
    add constraint playlists_guest_ids_check check (cardinality(guest_ids) <= 5) not valid;
  ```
  Les set-lists de plus de 20 titres déjà envoyées restent valables et visibles. Seuls les nouveaux envois sont bornés.
- **Défis de vote :** suivre `docs/procedures/defis.md`, « Ramener la base ». Cette opération n'a pas été répétée.

## 4. Répétition en préproduction (à faire avant la mise en production)

1. Après la fusion dans `develop`, vérifier que `/api/health` de `hute-staging` sert le nouveau commit.
2. Lancer `npx wrangler deployments list --env staging`, puis `npx wrangler rollback <version précédente> --env staging`.
3. Vérifier `/api/health`, l'accueil, l'envoi d'une set-list et `/defis` : les votes ont disparu et aucune erreur ne s'affiche.
4. Redéployer la version courante (relancer le workflow *Deploy* sur `develop`) et revérifier.
5. Noter dans le tableau ci-dessous la date, les durées et les écarts constatés.

| Date | Environnement | Durée du retour | Écarts |
|---|---|---|---|
| — | préproduction | — | à faire |
