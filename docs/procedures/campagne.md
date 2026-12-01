# Ouverture et clôture de la campagne (UC-15)

> **Règles** : RG-CAM-01 à 04, CA-11.
> **Où** : interface d'administration, écran *Campagne*. En secours (et du 17 au 22/12, D-6) : Supabase → **SQL Editor**, selon [`admin-console-sql.md`](admin-console-sql.md).
> **Testé** : `supabase/tests/060_procedures.test.sql`.

Une seule ligne de réglages (`campaign_settings`, `id = 1`). La campagne est **ouverte** si `is_open` est vrai **et** si l'instant présent est dans la fenêtre `opens_at` / `closes_at`, quand elle est renseignée. Le site relit l'état à chaque chargement ; la base le revérifie à chaque soumission (une soumission arrivée après la clôture est refusée, CA-11).

## 0. État actuel

```sql
select campaign_name, event_label, event_date, is_open, opens_at, closes_at,
       max_tracks, max_guests, notice_version,
       public.get_catalog() -> 'campaign' ->> 'isOpen' as ouverte_maintenant
from public.campaign_settings;
```

`ouverte_maintenant` est ce que voient les fans.

## 1. Préparer (avant l'ouverture)

Renseigner le vrai libellé, la date de l'événement et la version de la notice de confidentialité publiée :

```sql
update public.campaign_settings
set campaign_name = 'HIMRA ULTRA TRACKLIST EXPERIENCE',
    event_label = 'JJ.MM · Stade d''Ebimpé',
    event_date = '2026-12-26',
    notice_version = '1.0';
```

Changer `notice_version` après l'ouverture oblige les fans en cours de composition à relire la notice (`HUTE_NOTICE_OUTDATED`) : ne le faire que si la notice change vraiment.

## 2. Ouvrir maintenant

```sql
update public.campaign_settings set is_open = true, opens_at = null;
```

## 3. Programmer l'ouverture et la clôture

Les heures sont en UTC (Abidjan = UTC, pas de décalage). `is_open` doit être vrai pour que la programmation s'applique.

```sql
update public.campaign_settings
set is_open = true,
    opens_at = '2026-12-17 08:00:00+00',
    closes_at = '2026-12-25 23:59:00+00';
```

## 4. Clôturer maintenant

Une action manuelle l'emporte sur la programmation (RG-CAM-03) :

```sql
update public.campaign_settings set is_open = false;
```

Les fans voient la campagne close au prochain chargement ; une soumission envoyée après cet instant est refusée avec le message de clôture.

## 5. Rouvrir après une clôture

```sql
update public.campaign_settings set is_open = true, closes_at = null;
```

## 6. Vérifier

Relancer la requête du §0, puis le journal :

```sql
select created_at, details -> 'changes' as changements, details ->> 'origin' as origine
from public.admin_actions where target_table = 'campaign_settings'
order by id desc limit 5;
```
