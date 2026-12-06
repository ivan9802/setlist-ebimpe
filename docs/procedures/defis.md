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

## Vérifier

Chaque action figure dans l'écran *Journal* (filtre « Défis ») :

```sql
select created_at, action, target_id, details -> 'changes' as changements, details ->> 'origin' as origine
from public.admin_actions where target_table = 'challenges' order by id desc limit 20;
```
