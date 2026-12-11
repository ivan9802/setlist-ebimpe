# Défis quotidiens : créer, publier, clôturer, annuler

> **Règles** : ADR-010, `docs/architecture/contrats-defis.md` §4.
> **Où** : interface d'administration, écran *Défis*. En secours : Supabase → **SQL Editor** (connexion directe, droits d'admin sans TOTP, comme [`admin-console-sql.md`](admin-console-sql.md)).
> **Testé** : `supabase/tests/120_defis.test.sql`.

« UN JOUR, UN DÉFI. LES ULTRAS DÉCIDENT. » Un défi a un titre (80 caractères au plus), une consigne (400 au plus), un début et une fin, en **heure d'Abidjan (GMT)**. Deux défis publiés ne peuvent pas se chevaucher : la base le refuse.

| État | Ce que voient les Ultras | Ce que l'admin peut faire |
|---|---|---|
| Brouillon | Rien | Tout modifier, publier, annuler |
| À venir | Le défi annoncé (à partir du sprint 2) | Tout modifier, annuler |
| En cours | Le défi du jour, leurs set-lists y sont rattachées | Corriger titre et consigne, clôturer ; annuler seulement sans set-list |
| Terminé | Les résultats du défi (à partir du sprint 3) | Rien |
| Annulé | Rien | Rien |

Un défi passe seul d'« À venir » à « En cours » puis à « Terminé » à l'heure prévue. Il n'y a rien à faire à minuit.

## 0. Liste et état

```sql
select c.id, c.title, c.state, private.challenge_status(c) as etat, c.starts_at, c.ends_at,
       (select count(*) from public.playlists pl where pl.challenge_id = c.id and pl.status = 'valid') as setlists
from public.challenges c
order by coalesce(c.starts_at, c.created_at) desc;
```

## 1. Créer puis publier

Dans l'écran *Défis* : **Nouveau défi**, puis **Publier** dans la liste. En console :

```sql
select public.admin_save_challenge(null, 'Le titre qui ouvre le concert',
  'Mets en premier le morceau qui doit lancer la soirée.',
  '2026-12-20 00:00+00', '2026-12-21 00:00+00');
select public.admin_publish_challenge(<id>);
```

Défi sur les guests (sprint G3) : cocher **Les guests** sous « Le défi porte sur », ou ajouter `'guests'` en sixième argument. Sans ce choix, le défi porte sur les titres. Le sujet se modifie jusqu'à l'ouverture, puis il est figé.

```sql
select public.admin_save_challenge(null, 'Un seul guest, lequel ?',
  'Garde un seul guest : celui que tu veux le plus voir sur scène.',
  '2026-12-22 00:00+00', '2026-12-23 00:00+00', 'guests');
```

Trois défis types sur les guests, à adapter (les guests restent des souhaits, RG-GST-05) :

| Titre | Consigne |
|---|---|
| Un seul guest, lequel ? | Garde un seul guest : celui que tu veux le plus voir sur scène. |
| Ton featuring de clôture | Choisis le guest qui doit monter sur scène pour le dernier titre. |
| Le casting complet | Remplis tes cinq places de guests : la scène idéale, sans compromis. |

`HUTE_CHALLENGE_OVERLAP` : le créneau chevauche un défi déjà publié. Choisir d'autres dates. Un défi qui commence à l'heure exacte où le précédent finit est accepté.

## 2. Corriger un défi en cours

Seuls le titre et la consigne changent. Les dates restent celles du défi :

```sql
select public.admin_save_challenge(c.id, c.title, 'Consigne corrigée.', c.starts_at, c.ends_at)
from public.challenges c where c.id = <id>;
```

## 3. Clôturer avant l'heure

Les set-lists déjà reçues restent rattachées au défi et comptées :

```sql
select public.admin_close_challenge(<id>);
```

## 4. Annuler

Possible tant que le défi n'a reçu aucune set-list. Il disparaît du site et libère son créneau. Sinon, `HUTE_CHALLENGE_HAS_ENTRIES` : le clôturer.

```sql
select public.admin_cancel_challenge(<id>);
```

## Déployer la participation aux défis (sprint 2)

Ordre imposé : la base d'abord, le Worker ensuite. Le Worker du sprint 2 appelle `submit_playlist_v2` : déployé avant la migration, toutes les soumissions échoueraient.

1. Préproduction : appliquer `20261207000100_submit_v2.sql`, lancer `supabase test db`, puis déployer le Worker `hute-staging` et vérifier `GET /api/challenges` et un dépôt avec un défi en cours.
2. Production, après revue, sauvegarde vérifiée et accord du porteur : migration, puis Worker `tracklist`.

Retour arrière : redéployer le Worker précédent suffit. Il appelle `submit_playlist` (6 arguments), toujours présente en enveloppe de la v2 ; la migration reste en place, sans effet visible. Ne pas supprimer `submit_playlist_v2` tant qu'un Worker l'appelle.

## Déployer les résultats par défi (sprint 3)

Même ordre : la base, puis le Worker. La migration `20261208000100_challenge_stats.sql` étend `refresh_stats` et `refresh_stats_full` et pose le premier instantané des défis déjà publiés (elle prend le verrou 42 : un passage de pg_cron en cours la fait attendre quelques secondes).

1. Préproduction : migration, `supabase test db`, puis Worker `hute-staging`. Vérifier `GET /api/challenges/<id>/stats`, la page `/defis/<id>` et l'aperçu de `/t/<code>` d'une set-list de défi.
2. Mesurer la durée d'un passage : `explain analyze select private.refresh_stats();` avec des participations en attente.
3. Production : après revue, sauvegarde vérifiée et accord du porteur.

Retour arrière : redéployer le Worker et le frontend précédents. La base peut rester : `get_stats` ne change pas, et l'ancien frontend ignore le champ `challenge` de la set-list publique.

Recalcul complet des résultats (défis compris), par exemple après une correction en base :

```sql
select public.admin_refresh_stats_full();
```

## Déployer les défis sur les guests (sprint G3)

Même ordre : la base, puis le frontend (le Worker ne change pas). La migration `20261209000100_guests_in_challenges.sql` :

- ajoute `challenges.focus` (`tracks` par défaut : les défis existants ne changent pas) ;
- remplace `admin_save_challenge` par une version à six arguments, le sixième (`p_focus`) facultatif : les appels à cinq arguments fonctionnent toujours ;
- ajoute `guests` aux résultats d'un défi et recalcule les instantanés existants (verrou 42).

1. Préproduction : migration, `supabase test db` (dont `150_defis_guests`), puis frontend. Vérifier `GET /api/challenges` (champ `focus`), `GET /api/challenges/<id>/stats` (champ `guests` dès 10 set-lists) et `/defis/<id>`.
2. Production : après revue, sauvegarde vérifiée et accord du porteur.

Retour arrière : redéployer le frontend précédent, qui ignore `focus` et `guests`. La base peut rester. S'il faut la ramener : recréer `admin_save_challenge` à cinq arguments depuis `20261206000200_challenges_admin.sql`, supprimer celle à six, puis `alter table public.challenges drop column focus;` et `select public.admin_refresh_stats_full();`.

## Déployer les défis de vote (sprints 1 à 4 des votes)

Même ordre : la base, puis le Worker (qui porte le frontend). Deux migrations, toutes deux additives :

- `20261211000100_votes.sql` : extension `btree_gist` (schéma `extensions`), `challenges.kind` et `series_key`, tables `challenge_options`, `challenge_responses` et `challenge_option_stats`, `submit_challenge_response`, `get_challenge_options`, `get_challenges` étendue (`active`, `upcoming`, `kind`), `refresh_stats` et `refresh_stats_full` étendues, procédures admin ;
- `20261212000100_votes_admin.sql` : `admin_list_responses`.

1. Préproduction : fusion dans `develop`. Le workflow *Deploy* applique les migrations (`supabase db push`), puis déploie `hute-staging` et lance le smoke test. Vérifier ensuite `GET /api/challenges` (champs `active` et `upcoming`), la recette des votes ([recette-defis.md](recette-defis.md), lignes V1 à V12) et le test de charge ([test-de-charge.md](test-de-charge.md), section *Votes*).
2. Mesurer un passage en préproduction, avec des votes en attente : `explain analyze select private.refresh_stats();`. Repère sur le banc local (PostgreSQL 17, machine chargée, 20 votes ouverts) : 3,5 ms sans rien à compter ; 0,8 s pour 1 800 votes en attente ; 2 à 3 s pour un lot plein de 5 000 (le plafond par passage) ; 1,4 s pour un recalcul complet de 118 800 votes. L'essentiel du temps va à la mise à jour de `counted` (entretien des index) : un passage reste très loin de la minute de pg_cron.
3. Production : après revue, sauvegarde vérifiée et accord écrit du porteur.

Retour arrière : redéployer le Worker précédent (`npx wrangler rollback --env staging`, ou le workflow *Deploy* sur le commit précédent). La base reste. Rejoué sur le banc local le 08/12/2026 : la suite pgTAP de `develop`, jouée sur le schéma des votes, passe entièrement, sauf deux inventaires de droits (`010`, `080`) qui découvrent les nouvelles fonctions et tables. C'est attendu, puisque le changement ne fait qu'ajouter. `current` et `next` ne désignent toujours que des défis `setlist`, et `submit_playlist` (v1 à v3) ne change pas.

Ce que voit un Ultra après un retour arrière :

- un vote en cours n'apparaît plus, et `POST /api/challenges/:id/responses` répond 404 ;
- un vote **terminé** apparaît dans l'historique de `/defis`, comme un défi de set-lists sans classement (« résultats à partir de 10 set-lists »). Un vote qui a reçu des participations ne s'annule pas (`HUTE_CHALLENGE_HAS_ENTRIES`) : l'écart reste visible jusqu'au redéploiement.

Ramener la base (contracter), seulement si le retour arrière doit durer et après sauvegarde : exporter `challenge_responses`, supprimer les défis de vote (`delete from public.challenges where kind <> 'setlist'`, après les tables qui en dépendent), puis rejouer depuis les migrations précédentes les définitions de `get_challenges`, `refresh_stats`, `refresh_stats_full`, `admin_save_challenge`, `admin_publish_challenge` et `admin_cancel_challenge`. Cette opération n'a pas été rejouée : elle se prépare en revue si on en a besoin.

## Déployer le verrou vote / recalcul (ANO-01)

Une migration, sans changement de schéma ni de Worker : `20261214000100_vote_recount_lock.sql` redéfinit `private.recount_votes` (verrou consultatif 44 exclusif) et `submit_challenge_response_v2` (même verrou, partagé). Un vote attend désormais la fin d'un recalcul complet (exclusion d'une set-list, `admin_refresh_stats_full`) au lieu de s'interbloquer avec lui ; les votes ne s'attendent pas entre eux et le passage pg_cron (verrou 42) ne les freine pas. Test : `supabase/tests/220_verrou_votes.test.sql` (deux sessions par `dblink`).

1. Préproduction : fusion dans `develop` (`supabase db push` par le workflow *Deploy*). Vérifier que `220_verrou_votes` n'est **pas** sauté en CI (lignes `# SKIP` dans la sortie de `supabase test db`) : s'il l'est, la seconde session n'a pas pu se connecter et seuls les 3 contrôles de définition ont tourné.
2. Production : après revue, sauvegarde vérifiée et accord écrit du porteur.

Retour arrière : rejouer depuis `20261213000100_defis_configurables.sql` les définitions de `private.recount_votes` et `submit_challenge_response_v2` dans une nouvelle migration. Le Worker ne change pas.

## Vérifier

Chaque action figure dans l'écran *Journal* (filtre « Défis ») :

```sql
select created_at, action, target_id, details -> 'changes' as changements, details ->> 'origin' as origine
from public.admin_actions where target_table = 'challenges' order by id desc limit 20;
```
