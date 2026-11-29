# Opérations admin par console SQL

> **Quand** : du 17 au 22/12, tant que l'interface d'administration n'est pas en ligne (D-6), puis en secours.
> **Où** : Supabase → projet `hute-prod` (ou `hute-staging` pour s'entraîner) → **SQL Editor**.
> **Qui** : l'administrateur désigné. La connexion à l'éditeur SQL vaut droit d'admin (`is_admin()` vrai pour une connexion directe), il n'y a donc **pas de TOTP à saisir ici**.
> **Testé** : chaque requête de ce document est exécutée par `supabase/tests/060_procedures.test.sql`.

Les autres procédures renvoient ici pour les opérations courantes :

- ouvrir, programmer ou clôturer la campagne : [`campagne.md`](campagne.md) ;
- exclure ou rétablir une set-list : [`exclusion.md`](exclusion.md) ;
- traiter une demande de retrait : [`retrait.md`](retrait.md).

## Règles d'or

1. **Toujours vérifier avant d'agir** : lancer la requête « Vérifier » de chaque fiche avant la requête « Agir ».
2. **Une requête à la fois** : sélectionner la requête voulue, puis *Run selected*. Ne jamais lancer tout l'onglet.
3. **Ne jamais modifier directement `playlists`** : la base le refuse (`HUTE_PLAYLIST_IMMUTABLE`). Le statut d'une set-list ne change que par `admin_set_playlist_status`.
4. **Ne jamais supprimer un titre ou un guest déjà choisi** : la base le refuse (`HUTE_ITEM_REFERENCED`). On le **désactive**.
5. Tout est journalisé dans `admin_actions`, avec l'origine `sql`.

## 1. Créer le compte administrateur

À faire une fois par projet (`hute-staging`, puis `hute-prod`), par la personne qui gère le projet Supabase.

1. **Fermer les inscriptions publiques** : *Authentication → Sign In / Providers → Email* : décocher **Allow new users to sign up**. Vérifier aussi que **Confirm email** est actif.
2. **Créer l'utilisateur** : *Authentication → Users → Add user → Create new user*, avec l'adresse de l'admin et un mot de passe long (gestionnaire de mots de passe). Cocher **Auto Confirm User**.
3. **L'inscrire comme admin** (remplacer l'adresse) :

```sql
-- Agir : inscrire l'admin
insert into public.admin_users (user_id)
select id from auth.users where email = 'admin@exemple.ci'
on conflict (user_id) do nothing;

-- Vérifier : une ligne attendue
select a.user_id, u.email, a.created_at
from public.admin_users a
join auth.users u on u.id = a.user_id;
```

4. **TOTP** : à la première connexion sur l'interface d'administration, l'admin scanne le QR code avec son application d'authentification. Sans TOTP (session `aal1`), l'API refuse tout accès admin.

Retirer un admin : `delete from public.admin_users where user_id = (select id from auth.users where email = 'admin@exemple.ci');`

## 2. Termes interdits (UC-17)

Ils s'appliquent **aux nouvelles soumissions uniquement**, sans redéploiement. Une set-list déjà déposée se modère avec [`exclusion.md`](exclusion.md).

- `word` : le terme doit être un mot entier du pseudo (`con` bloque « Le_Con », pas « Confiance »).
- `substring` : le terme est cherché n'importe où dans le pseudo comprimé, séparateurs retirés (expressions, termes longs).

```sql
-- Vérifier : le pseudo serait-il refusé ? (remplacer le pseudo)
select private.nickname_is_blocked(private.normalize_nickname('Pseudo à tester'));

-- Vérifier : le terme existe-t-il déjà ?
select term, match_mode, category, term_squashed from public.blocked_terms where term = 'terme';

-- Agir : ajouter un terme
insert into public.blocked_terms (term, match_mode, category) values ('terme', 'word', 'injure');

-- Agir : retirer un terme
delete from public.blocked_terms where term = 'terme';
```

Avant d'ajouter un terme en `substring`, vérifier qu'il ne bloque aucun pseudo légitime de la liste de garde-fou (`docs/moderation/termes-interdits.md` §5).

## 3. Retirer ou remettre un titre, un guest, un projet

Un élément retiré disparaît du catalogue public tout de suite. Les set-lists qui le contiennent restent valides et l'affichent toujours (RG-CAT-04). Une soumission en cours qui le contient est refusée avec un message clair (`HUTE_INACTIVE_ITEMS`).

```sql
-- Vérifier : trouver l'élément
select id, title, is_active, project_id from public.tracks where title ilike '%titre%';
select id, artist_name, is_active from public.guests where artist_name ilike '%nom%';

-- Agir : retirer (remplacer l'identifiant)
update public.tracks set is_active = false where id = 12;
update public.guests set is_active = false where id = 3;
update public.projects set is_active = false where id = 2; -- retire aussi tous ses titres

-- Agir : remettre
update public.tracks set is_active = true where id = 12;
```

## 4. Recalculer les statistiques

Le calcul incrémental tourne chaque minute. Un recalcul complet suit déjà chaque exclusion. À lancer à la main seulement si les chiffres semblent faux (CA-16).

```sql
-- Vérifier : dernier calcul et totaux publiés
select computed_at, payload -> 'totals' as totals from public.stats_snapshot;

-- Vérifier : la tâche planifiée tourne (jobname hute-refresh-stats, toutes les minutes)
select jobname, schedule, active from cron.job where jobname = 'hute-refresh-stats';

-- Agir : recalcul complet
select private.refresh_stats_full();
```

## 5. Consulter le journal

```sql
select created_at, action, target_table, target_id, details ->> 'origin' as origine, details
from public.admin_actions
order by id desc
limit 50;
```

## 6. Vider les participations de test (avant l'ouverture seulement)

**À ne jamais lancer une fois la campagne ouverte** (RG-MOD-04). Sert à effacer les essais faits en production avant le 17/12.

```sql
-- Vérifier : la campagne doit être fermée et ne contenir que des essais
select is_open, opens_at, closes_at from public.campaign_settings;
select count(*) as participations, min(created_at), max(created_at) from public.playlists;

-- Agir : tout effacer, puis repartir de compteurs à zéro
begin;
delete from public.playlists;
delete from public.track_stats;
delete from public.guest_stats;
update public.share_counters set count = 0;
select private.build_stats_snapshot();
commit;
```

## 7. Suppression définitive, 12 mois après l'événement (RG-JUR-05)

Les set-lists sont supprimées, **seuls les agrégats sont conservés**. Après cette opération, ne plus lancer `refresh_stats_full()` : il recalculerait des compteurs vides.

```sql
-- Vérifier : date de l'événement et nombre de set-lists
select event_date from public.campaign_settings;
select count(*) from public.playlists;

-- Agir
begin;
select cron.unschedule('hute-refresh-stats');
delete from public.playlists;
commit;
```

Penser à purger aussi les sauvegardes chiffrées de plus de 12 mois (voir `restauration.md`).
