-- docs/procedures/guests-liste.md : les requêtes « Vérifier », « Agir » et « Contrôler » sont
-- rejouées telles qu'elles sont écrites (texte généré à partir de la même source).
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

delete from public.playlists;
update public.guests set is_active = true;
insert into public.guests (id, artist_name, category, display_order, is_active) overriding system value values
  (801, 'Guest d''avant', 'Rap', 1, true),
  (802, '  ninho (AVEC no pain no gain) ', null, 9, true),
  (803, 'Kadja', 'Afro', 4, false),
  (804, 'Gazo', 'France', 24, true)
  on conflict (id) do update set artist_name = excluded.artist_name, category = excluded.category,
    display_order = excluded.display_order, is_active = excluded.is_active;
insert into public.playlists (public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version)
select 'GSTC000001', 'Avant la liste', array[(select min(id) from public.tracks)], '{801}',
       'ffffffff-0000-4000-8000-000000000001', '1.0';

create temp table journal_avant as select count(*) as n from public.admin_actions;
create temp table vue as with liste (artist_name, category, display_order) as (values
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
select is((select count(*)::int from vue where effet = '1. à créer'), 57 - 3,
  'vérifier : les guests absents de la base sont « à créer »');
select is((select effet from vue where id = 801), '2. à retirer', 'vérifier : un guest hors liste est « à retirer »');
select is((select effet from vue where id = 803), '3. à remettre', 'vérifier : un guest inactif de la liste est « à remettre »');
select is((select setlists::int from vue where id = 801), 1, 'vérifier : nombre de set-lists qui le contiennent');
select is((select count(*) from public.admin_actions), (select n from journal_avant),
  'vérifier : aucune écriture');

create temp table effet as with liste (artist_name, category, display_order) as (values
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
select is((select crees::int from effet), 57 - 3, 'agir : création des guests manquants');
select results_eq(
  $$ select artist_name from public.guests where is_active order by display_order $$,
  $$ select artist_name from (values ('Philipayne'), ('Albinny'), ('SLAI'), ('Enfant Noir'), ('AsapJo'), ('Ismaël Isaac'), ('Suspect 95'), ('Kadja'), ('J-Haine'), ('Tchaikabo'), ('Jojo le Barbu'), ('Team 2 Poy'), ('Widgunz'), ('Jr La Melo'), ('Famous Freaky'), ('3xdavs & JR'), ('Fireman'), ('Izi Life'), ('YoungPro'), ('OZAKI & Blitza'), ('SK 07'), ('DMC SOUTH'), ('LEVELSANTANA'), ('Gazo'), ('Ninho (avec No Pain No Gain)'), ('La Fouine'), ('Leto'), ('Kodes'), ('Kerchak'), ('La Mano 1.9'), ('La Rvfleuze'), ('Genezio'), ('Le Juiice'), ('Tiitof'), ('Liim''s'), ('Black M'), ('Dehmo & Hache-P'), ('døpelym'), ('Lil Berete'), ('Saamou'), ('Jeune Morty'), ('Diane DDDD'), ('KAGE & Lamoula$'), ('Booskap'), ('Minz'), ('Zlatan & BabyDaiz'), ('Stonebwoy'), ('Jay Bahd'), ('Kwaku DMC, Reggie, O''Kenneth & Beeztrap KOTM'), ('ElGrandeToto'), ('Abra Cadabra'), ('M24'), ('Ivorian Doll'), ('Sheff G'), ('elyslime!'), ('Joe Young'), ('Bamby')) as v(artist_name) $$,
  'agir : les guests actifs sont exactement la liste, dans son ordre');
select is((select is_active from public.guests where id = 801), false,
  'agir : un guest hors liste est désactivé, pas supprimé (RG-CAT-04)');
select is((select guest_ids from public.playlists where public_code = 'GSTC000001'), '{801}'::smallint[],
  'agir : la set-list qui le contient est intacte');
select is((select artist_name || ' / ' || category from public.guests where id = 802),
  'Ninho (avec No Pain No Gain) / France', 'agir : reconnu malgré casse et espaces, même id, nom de la liste');
select is((select is_active from public.guests where id = 803), true, 'agir : un guest inactif de la liste est remis');
select ok(exists (select 1 from public.admin_actions where target_table = 'guests' and target_id = '801'),
  'agir : journalisé dans admin_actions');

select row_eq($Q$ with liste (artist_name, category, display_order) as (values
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
       (select count(*) from crees) as crees $Q$, row(0::bigint, 0::bigint, 0::bigint),
  'agir deux fois : plus rien ne change');

select * from finish();
rollback;
