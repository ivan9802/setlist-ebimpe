# Liste des guests du 06/12/2026

Le porteur a fixé la liste des guests proposés aux fans : 57 artistes ou groupes. Cette fiche aligne la table `guests` sur cette liste, en suivant les règles de [admin-console-sql.md](admin-console-sql.md).

- Les guests absents de la liste sont **désactivés, jamais supprimés** (RG-CAT-04) : les set-lists qui les contiennent restent valides et les affichent toujours.
- Un guest déjà en base est reconnu par son nom, sans tenir compte des majuscules, des accents ni des espaces autour. Il garde son identifiant, donc ses statistiques ; son nom prend l'orthographe de la liste.
- La catégorie affichée sous le nom (sprint G2) devient la zone : « Côte d'Ivoire · Crew », « France », « Ghana »…
- Description et image restent celles déjà saisies. Les nouveaux guests n'en ont pas : *Admin › Guests* les signale « Sans description ». Une image ne s'ajoute que si son usage est autorisé (UC-14).
- Chaque ligne modifiée est journalisée dans `admin_actions` (origine `sql`).

**Ordre** : `hute-staging` d'abord, recette, puis `hute-prod` seulement avec l'accord écrit du porteur, après une sauvegarde vérifiée. **Testé** : `supabase/tests/160_guests_liste.test.sql` rejoue ces requêtes telles qu'elles sont écrites.

## 1. Vérifier (aucune écriture)

Lire le résultat avant d'agir. Une ligne « à créer » et une ligne « à retirer » qui désignent le même artiste sous deux orthographes (par exemple « Ninho » en base) : renommer d'abord le guest existant dans *Admin › Guests* pour garder ses statistiques, puis relancer cette requête.

```sql
with liste (artist_name, category, display_order) as (values
  ('Philipayne', 'Côte d''Ivoire · Crew', 1),
  ('Albinny', 'Côte d''Ivoire · Crew', 2),
  ('SLAI', 'Côte d''Ivoire · Crew', 3),
  ('Enfant Noir', 'Côte d''Ivoire · Crew', 4),
  ('AsapJo', 'Côte d''Ivoire · Crew', 5),
  ('Ismaël Isaac', 'Côte d''Ivoire', 6),
  ('Suspect 95', 'Côte d''Ivoire', 7),
  ('Kadja', 'Côte d''Ivoire', 8),
  ('J-Haine', 'Côte d''Ivoire', 9),
  ('Tchaikabo', 'Côte d''Ivoire', 10),
  ('Jojo le Barbu', 'Côte d''Ivoire', 11),
  ('Team 2 Poy', 'Côte d''Ivoire', 12),
  ('Widgunz', 'Côte d''Ivoire', 13),
  ('Jr La Melo', 'Côte d''Ivoire', 14),
  ('Famous Freaky', 'Côte d''Ivoire', 15),
  ('3xdavs & JR', 'Côte d''Ivoire', 16),
  ('Fireman', 'Côte d''Ivoire', 17),
  ('Izi Life', 'Côte d''Ivoire', 18),
  ('YoungPro', 'Côte d''Ivoire', 19),
  ('OZAKI & Blitza', 'Côte d''Ivoire', 20),
  ('SK 07', 'Côte d''Ivoire', 21),
  ('DMC SOUTH', 'Côte d''Ivoire', 22),
  ('LEVELSANTANA', 'Côte d''Ivoire', 23),
  ('Gazo', 'France', 24),
  ('Ninho (avec No Pain No Gain)', 'France', 25),
  ('La Fouine', 'France', 26),
  ('Leto', 'France', 27),
  ('Kodes', 'France', 28),
  ('Kerchak', 'France', 29),
  ('La Mano 1.9', 'France', 30),
  ('La Rvfleuze', 'France', 31),
  ('Genezio', 'France', 32),
  ('Le Juiice', 'France', 33),
  ('Tiitof', 'France', 34),
  ('Liim''s', 'France', 35),
  ('Black M', 'France', 36),
  ('Dehmo & Hache-P', 'France', 37),
  ('døpelym', 'France', 38),
  ('Lil Berete', 'France', 39),
  ('Saamou', 'France', 40),
  ('Jeune Morty', 'France', 41),
  ('Diane DDDD', 'France', 42),
  ('KAGE & Lamoula$', 'France', 43),
  ('Booskap', 'France', 44),
  ('Minz', 'Nigeria', 45),
  ('Zlatan & BabyDaiz', 'Nigeria', 46),
  ('Stonebwoy', 'Ghana', 47),
  ('Jay Bahd', 'Ghana', 48),
  ('Kwaku DMC, Reggie, O''Kenneth & Beeztrap KOTM', 'Ghana', 49),
  ('ElGrandeToto', 'Maroc', 50),
  ('Abra Cadabra', 'Royaume-Uni', 51),
  ('M24', 'Royaume-Uni', 52),
  ('Ivorian Doll', 'Royaume-Uni', 53),
  ('Sheff G', 'États-Unis', 54),
  ('elyslime!', 'États-Unis', 55),
  ('Joe Young', 'États-Unis', 56),
  ('Bamby', 'Guyane / Caraïbes', 57)
)
select coalesce(l.artist_name, g.artist_name) as guest,
       case when g.id is null then '1. à créer'
            when l.artist_name is null and g.is_active then '2. à retirer'
            when l.artist_name is null then '4. déjà retiré'
            when g.is_active then '3. gardé'
            else '3. à remettre' end as effet,
       g.id,
       (select count(*) from public.playlists p where g.id = any (p.guest_ids)) as setlists
from liste l
full join public.guests g on lower(private.immutable_unaccent(btrim(g.artist_name))) = lower(private.immutable_unaccent(btrim(l.artist_name)))
order by effet, guest;
```

## 2. Agir

Une seule instruction : tout passe ou rien ne change. La relancer ne change plus rien (0, 0, 0).

```sql
with liste (artist_name, category, display_order) as (values
  ('Philipayne', 'Côte d''Ivoire · Crew', 1),
  ('Albinny', 'Côte d''Ivoire · Crew', 2),
  ('SLAI', 'Côte d''Ivoire · Crew', 3),
  ('Enfant Noir', 'Côte d''Ivoire · Crew', 4),
  ('AsapJo', 'Côte d''Ivoire · Crew', 5),
  ('Ismaël Isaac', 'Côte d''Ivoire', 6),
  ('Suspect 95', 'Côte d''Ivoire', 7),
  ('Kadja', 'Côte d''Ivoire', 8),
  ('J-Haine', 'Côte d''Ivoire', 9),
  ('Tchaikabo', 'Côte d''Ivoire', 10),
  ('Jojo le Barbu', 'Côte d''Ivoire', 11),
  ('Team 2 Poy', 'Côte d''Ivoire', 12),
  ('Widgunz', 'Côte d''Ivoire', 13),
  ('Jr La Melo', 'Côte d''Ivoire', 14),
  ('Famous Freaky', 'Côte d''Ivoire', 15),
  ('3xdavs & JR', 'Côte d''Ivoire', 16),
  ('Fireman', 'Côte d''Ivoire', 17),
  ('Izi Life', 'Côte d''Ivoire', 18),
  ('YoungPro', 'Côte d''Ivoire', 19),
  ('OZAKI & Blitza', 'Côte d''Ivoire', 20),
  ('SK 07', 'Côte d''Ivoire', 21),
  ('DMC SOUTH', 'Côte d''Ivoire', 22),
  ('LEVELSANTANA', 'Côte d''Ivoire', 23),
  ('Gazo', 'France', 24),
  ('Ninho (avec No Pain No Gain)', 'France', 25),
  ('La Fouine', 'France', 26),
  ('Leto', 'France', 27),
  ('Kodes', 'France', 28),
  ('Kerchak', 'France', 29),
  ('La Mano 1.9', 'France', 30),
  ('La Rvfleuze', 'France', 31),
  ('Genezio', 'France', 32),
  ('Le Juiice', 'France', 33),
  ('Tiitof', 'France', 34),
  ('Liim''s', 'France', 35),
  ('Black M', 'France', 36),
  ('Dehmo & Hache-P', 'France', 37),
  ('døpelym', 'France', 38),
  ('Lil Berete', 'France', 39),
  ('Saamou', 'France', 40),
  ('Jeune Morty', 'France', 41),
  ('Diane DDDD', 'France', 42),
  ('KAGE & Lamoula$', 'France', 43),
  ('Booskap', 'France', 44),
  ('Minz', 'Nigeria', 45),
  ('Zlatan & BabyDaiz', 'Nigeria', 46),
  ('Stonebwoy', 'Ghana', 47),
  ('Jay Bahd', 'Ghana', 48),
  ('Kwaku DMC, Reggie, O''Kenneth & Beeztrap KOTM', 'Ghana', 49),
  ('ElGrandeToto', 'Maroc', 50),
  ('Abra Cadabra', 'Royaume-Uni', 51),
  ('M24', 'Royaume-Uni', 52),
  ('Ivorian Doll', 'Royaume-Uni', 53),
  ('Sheff G', 'États-Unis', 54),
  ('elyslime!', 'États-Unis', 55),
  ('Joe Young', 'États-Unis', 56),
  ('Bamby', 'Guyane / Caraïbes', 57)
),
retires as (
  update public.guests g set is_active = false
  where g.is_active
    and not exists (select 1 from liste l where lower(private.immutable_unaccent(btrim(l.artist_name))) = lower(private.immutable_unaccent(btrim(g.artist_name))))
  returning g.id
),
gardes as (
  update public.guests g
  set artist_name = l.artist_name, category = l.category,
      display_order = l.display_order, is_active = true
  from liste l
  where lower(private.immutable_unaccent(btrim(l.artist_name))) = lower(private.immutable_unaccent(btrim(g.artist_name)))
    and (g.artist_name, g.category, g.display_order, g.is_active)
        is distinct from (l.artist_name, l.category, l.display_order, true)
  returning g.id
),
crees as (
  insert into public.guests (artist_name, category, display_order)
  select l.artist_name, l.category, l.display_order
  from liste l
  where not exists (select 1 from public.guests g where lower(private.immutable_unaccent(btrim(g.artist_name))) = lower(private.immutable_unaccent(btrim(l.artist_name))))
  returning id
)
select (select count(*) from retires) as retires,
       (select count(*) from gardes) as mis_a_jour,
       (select count(*) from crees) as crees;
```

## 3. Contrôler

```sql
select count(*) filter (where is_active) as actifs, count(*) as total from public.guests;
```

`actifs` doit valoir 57. Le catalogue public se met à jour au plus tard à l'expiration du cache du Worker. Ouvrir ensuite `/composer/guests` sur un téléphone.

## Revenir en arrière

Le journal garde l'état d'avant de chaque ligne (`admin_actions.details -> 'old'`). Pour remettre un guest retiré par erreur : `update public.guests set is_active = true where id = <id>;` (§3 de [admin-console-sql.md](admin-console-sql.md)).
