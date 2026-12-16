-- Sprint G5 : le duo rêvé (ADR-012). submit_playlist_v3 (règles des duos, v2 et v1 inchangées,
-- idempotence), immuabilité, duos dans get_stats égaux au calcul direct (seuil, exclusion),
-- titre du duo dans get_public_playlist, droits. Appels en service_role, comme le Worker.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

delete from public.playlists;
insert into public.tracks (id, title, track_type) overriding system value values
  (9001, 'Tribune Nord G5', 'solo'), (9002, 'Avant-scène G5', 'solo'), (9003, 'Zénith G5', 'solo')
  on conflict (id) do update set is_active = true;
insert into public.guests (id, artist_name) overriding system value values
  (901, 'Kadja G5'), (902, 'Albinny G5'), (903, 'Bamby G5')
  on conflict (id) do update set is_active = true;
update public.campaign_settings
set is_open = true, opens_at = null, closes_at = null, max_tracks = 20, max_guests = 5, notice_version = '1.0';
-- Aucun défi actif : le rattachement automatique ne joue pas ici.
update public.challenges set state = 'cancelled', cancelled_at = now()
where state = 'scheduled' and starts_at <= now() and now() < ends_at;

set local role service_role;

-- ---------------------------------------------------------------------------------------------
-- submit_playlist_v3
-- ---------------------------------------------------------------------------------------------
select is(
  public.submit_playlist_v3('Ultra duo', '{9001,9002}', '{901,902}', '1.0',
                            'cccccccc-0000-4000-8000-000000000001', 60, null, '{9001,NULL}') ->> 'created',
  'true', 'v3 : un duo sur deux guests, accepté'
);
reset role;
select is(
  (select duo_track_ids from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000001'),
  '{9001,NULL}'::smallint[], 'v3 : duos alignés sur les guests'
);
set local role service_role;
select is(
  public.submit_playlist_v3('Ultra même titre', '{9001}', '{901,902}', '1.0',
                            'cccccccc-0000-4000-8000-000000000002', null, null, '{9001,9001}') ->> 'created',
  'true', 'v3 : deux guests sur le même titre, accepté'
);
select is(
  public.submit_playlist_v3('Ultra sans choix', '{9001}', '{901}', '1.0',
                            'cccccccc-0000-4000-8000-000000000003', null, null, '{NULL}') ->> 'created',
  'true', 'v3 : aucun titre choisi, accepté'
);
reset role;
select is(
  (select duo_track_ids from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000003'),
  null::smallint[], 'v3 : aucun titre choisi, stocké null'
);
set local role service_role;
select is(
  public.submit_playlist_v2('Ultra v2', '{9002}', '{903}', '1.0',
                            'cccccccc-0000-4000-8000-000000000004', null, null) ->> 'created',
  'true', 'v2 : même contrat, toujours acceptée'
);
reset role;
select is(
  (select duo_track_ids from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000004'),
  null::smallint[], 'v2 : sans duo'
);
set local role service_role;
select is(
  public.submit_playlist('Ultra v1', '{9002}', '{}', '1.0', 'cccccccc-0000-4000-8000-000000000005', 30) ->> 'created',
  'true', 'v1 : même contrat, toujours acceptée'
);
select throws_ok(
  $$ select public.submit_playlist_v3('Ultra hors liste', '{9001}', '{901}', '1.0',
       'cccccccc-0000-4000-8000-000000000006', null, null, '{9003}') $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'v3 : titre absent de la set-list, refusé'
);
select throws_ok(
  $$ select public.submit_playlist_v3('Ultra décalé', '{9001}', '{901,902}', '1.0',
       'cccccccc-0000-4000-8000-000000000007', null, null, '{9001}') $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'v3 : duos non alignés sur les guests, refusé'
);
select throws_ok(
  $$ select public.submit_playlist_v3('Ultra sans guest', '{9001}', '{}', '1.0',
       'cccccccc-0000-4000-8000-000000000008', null, null, '{9001}') $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'v3 : un duo sans guest, refusé'
);
reset role;
create temp table code_duo as
  select public_code from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000001';
grant select on code_duo to service_role;
set local role service_role;
select is(
  public.submit_playlist_v3('Ultra duo', '{9003}', '{903}', '1.0',
                            'cccccccc-0000-4000-8000-000000000001', 60, null, '{9003}'),
  jsonb_build_object('code', (select public_code from code_duo),
                     'created', false),
  'v3 : clé connue, même code, rien ne change (RG-VAL-03)'
);
reset role;

-- ---------------------------------------------------------------------------------------------
-- Immuabilité et cohérence
-- ---------------------------------------------------------------------------------------------
select throws_ok(
  $$ update public.playlists set duo_track_ids = '{9002,NULL}'
     where idempotency_key = 'cccccccc-0000-4000-8000-000000000001' $$,
  'P0001', 'HUTE_PLAYLIST_IMMUTABLE', 'les duos d''une set-list ne changent jamais (RG-VAL-06)'
);
select throws_ok(
  $$ insert into public.playlists (public_code, nickname, track_ids, guest_ids, duo_track_ids, idempotency_key, notice_version)
     values ('DXXA000099', 'Incohérent', '{9001}', '{901}', '{9001,9001}', 'cccccccc-0000-4000-8000-000000000099', '1.0') $$,
  '23514', null, 'contrainte : autant de duos que de guests'
);

-- ---------------------------------------------------------------------------------------------
-- Statistiques
-- ---------------------------------------------------------------------------------------------
select private.refresh_stats();
select is(public.get_stats() -> 'duos', 'null'::jsonb, 'sous 10 participations : duos à null');

-- 8 set-lists de plus : Kadja sur Zénith 5 fois, Bamby sur Avant-scène 3 fois.
insert into public.playlists (public_code, nickname, track_ids, guest_ids, duo_track_ids, idempotency_key, notice_version)
select 'DXXA' || lpad(i::text, 6, '0'), 'Ultra ' || i, '{9002,9003}',
       case when i <= 5 then '{901}'::smallint[] else '{903}'::smallint[] end,
       case when i <= 5 then '{9003}'::smallint[] else '{9002}'::smallint[] end,
       ('cccccccc-1000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '1.0'
from generate_series(1, 8) as i;

create function pg_temp.direct_duos() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('guestId', r.guest_id, 'trackId', r.track_id, 'selections', r.n)
                            order by r.n desc, r.title_search, r.guest_sort, r.guest_id, r.track_id), '[]'::jsonb)
  from (
    select x.guest_id, x.track_id, count(*)::int as n, t.title_search,
           lower(private.immutable_unaccent(g.artist_name)) as guest_sort
    from public.playlists pl, unnest(pl.guest_ids, pl.duo_track_ids) as x(guest_id, track_id)
    join public.guests g on g.id = x.guest_id
    join public.tracks t on t.id = x.track_id
    where pl.status = 'valid' and pl.duo_track_ids is not null and x.track_id is not null
    group by x.guest_id, x.track_id, t.title_search, g.artist_name
    order by n desc, t.title_search, guest_sort, x.guest_id, x.track_id
    limit 10
  ) as r
$$;
create function pg_temp.published_duos() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('guestId', (e ->> 'guestId')::int, 'trackId', (e ->> 'trackId')::int,
                                               'selections', (e ->> 'selections')::int) order by n), '[]'::jsonb)
  from jsonb_array_elements(public.get_stats() -> 'duos') with ordinality as x(e, n)
$$;

select private.refresh_stats();
select is(pg_temp.published_duos(), pg_temp.direct_duos(), 'duos publiés égaux au calcul direct, ordre compris');
select is(
  (public.get_stats() -> 'duos' -> 0) - 'selections',
  jsonb_build_object('guestId', 901, 'guestName', 'Kadja G5', 'trackId', 9003, 'title', 'Zénith G5'),
  'premier duo : Kadja G5 sur Zénith G5, avec les noms'
);
select is((public.get_stats() -> 'duos' -> 0 ->> 'selections')::int, 5, 'premier duo : 5 demandes');
select is(
  (select count(*)::int from jsonb_array_elements(public.get_stats() -> 'duos') e where (e ->> 'guestId')::int = 902),
  1, 'Albinny G5 sur Tribune Nord G5 : la seconde moitié du tableau aligné compte'
);

update public.playlists set status = 'excluded', excluded_reason = 'other', excluded_at = now()
where public_code in ('DXXA000001', 'DXXA000002');
select private.refresh_stats_full();
select is(pg_temp.published_duos(), pg_temp.direct_duos(), 'exclusion : duos égaux au calcul direct après recalcul');
select is((public.get_stats() -> 'duos' -> 0 ->> 'selections')::int, 3, 'exclusion : les duos exclus ne comptent plus');

-- ---------------------------------------------------------------------------------------------
-- Lecture publique et droits
-- ---------------------------------------------------------------------------------------------
grant select on code_duo to anon;
set local role anon;
select is(
  public.get_public_playlist((select public_code from code_duo)) -> 'guests',
  '[{"name": "Kadja G5", "duoTrackTitle": "Tribune Nord G5"}, {"name": "Albinny G5"}]'::jsonb,
  'page publique : le titre du duo de chaque guest, rien sans duo'
);
select throws_ok(
  $$ select public.submit_playlist_v3('Intrus', '{9001}', '{}', '1.0',
       'cccccccc-0000-4000-8000-000000000010', null, null, null) $$,
  '42501', null, 'anon : v3 refusée (Worker seulement)'
);
reset role;

select * from finish();
rollback;
