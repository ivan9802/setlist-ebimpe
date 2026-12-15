-- DEF-29 : plafonds de composition à 30 titres et 10 guests, limite réglée par l'admin dans ces
-- bornes, dépôt contrôlé par la base. Données de test créées ici (ids 2301+).
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into public.projects (id, name, project_type, is_active) overriding system value values
  (2301, 'Projet plafonds', 'album', true);
insert into public.tracks (id, project_id, title, track_type) overriding system value
select 2300 + i, 2301, 'Titre plafond ' || i, 'solo' from generate_series(1, 31) as i;
insert into public.guests (id, artist_name, is_active) overriding system value
select 2300 + i, 'Guest plafond ' || i, true from generate_series(1, 11) as i;

update public.campaign_settings
set is_open = true, opens_at = null, closes_at = null, notice_version = '1.0';

-- Bornes de la campagne.
select lives_ok(
  $$ update public.campaign_settings set max_tracks = 30, max_guests = 10 $$,
  'l''admin peut régler 30 titres et 10 guests'
);
select throws_ok(
  $$ update public.campaign_settings set max_tracks = 31 $$,
  '23514', null, 'au-delà de 30 titres : refusé par la base'
);
select throws_ok(
  $$ update public.campaign_settings set max_guests = 11 $$,
  '23514', null, 'au-delà de 10 guests : refusé par la base'
);
select is(
  (select column_default from information_schema.columns
   where table_schema = 'public' and table_name = 'campaign_settings' and column_name = 'max_tracks'),
  '20', 'valeur par défaut inchangée : 20 titres'
);

-- Dépôt au plafond.
set local role service_role;
select is(
  public.submit_playlist_v3('Ultra Plafond',
    (select array_agg((2300 + i)::smallint order by i) from generate_series(1, 30) as i),
    (select array_agg((2300 + i)::smallint order by i) from generate_series(1, 10) as i),
    '1.0', 'cccccccc-0000-4000-8000-000000002301', 120, null) ->> 'created',
  'true', '30 titres et 10 guests : déposée'
);
select throws_ok(
  $$ select public.submit_playlist_v3('Ultra Trop',
       (select array_agg((2300 + i)::smallint order by i) from generate_series(1, 31) as i),
       '{}', '1.0', 'cccccccc-0000-4000-8000-000000002302', 120, null) $$,
  'P0001', 'HUTE_TRACKS_INVALID', '31 titres : refusé'
);
select throws_ok(
  $$ select public.submit_playlist_v3('Ultra Trop',
       '{2301}', (select array_agg((2300 + i)::smallint order by i) from generate_series(1, 11) as i),
       '1.0', 'cccccccc-0000-4000-8000-000000002303', 120, null) $$,
  'P0001', 'HUTE_GUESTS_INVALID', '11 guests : refusé'
);
reset role;

-- Baisser la limite ne touche pas une set-list déjà déposée.
update public.campaign_settings set max_tracks = 20, max_guests = 5;
select is(
  (select cardinality(track_ids) from public.playlists
   where idempotency_key = 'cccccccc-0000-4000-8000-000000002301'),
  30, 'limite rabaissée à 20 : la set-list de 30 titres reste intacte'
);
set local role service_role;
select throws_ok(
  $$ select public.submit_playlist_v3('Ultra Après',
       (select array_agg((2300 + i)::smallint order by i) from generate_series(1, 21) as i),
       '{}', '1.0', 'cccccccc-0000-4000-8000-000000002304', 120, null) $$,
  'P0001', 'HUTE_TRACKS_INVALID', 'limite rabaissée à 20 : un nouveau dépôt de 21 titres est refusé'
);
reset role;

select * from finish();
rollback;
