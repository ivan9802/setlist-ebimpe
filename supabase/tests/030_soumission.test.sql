-- submit_playlist (architecture §5.3, ADR-003, ADR-005) : CA-07 à CA-13, RG-VAL-01 à 05, D-2.
-- Les appels sont faits en service_role, comme le Worker. Données de test créées ici (ids 1001+).
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- Catalogue de test.
insert into public.projects (id, name, project_type, is_active) overriding system value values
  (1001, 'Projet test actif', 'album', true),
  (1002, 'Projet test inactif', 'ep', false);
insert into public.tracks (id, project_id, title, track_type, is_active) overriding system value values
  (1001, 1001, 'Titre A', 'solo', true),
  (1002, 1001, 'Titre B', 'solo', true),
  (1003, 1001, 'Titre C', 'solo', true),
  (1004, null, 'Titre D hors projet', 'freestyle', true),
  (1005, 1001, 'Titre inactif', 'solo', false),
  (1006, 1002, 'Titre d''un projet inactif', 'solo', true);
insert into public.tracks (id, project_id, title, track_type) overriding system value
select 1100 + i, 1001, 'Titre série ' || i, 'solo' from generate_series(1, 21) as i;
insert into public.guests (id, artist_name, is_active) overriding system value values
  (1001, 'Guest test 1', true), (1002, 'Guest test 2', true), (1003, 'Guest test 3', true),
  (1004, 'Guest test 4', true), (1005, 'Guest test 5', true), (1006, 'Guest test 6', true),
  (1007, 'Guest test inactif', false);

update public.campaign_settings
set is_open = true, opens_at = null, closes_at = null, max_tracks = 20, max_guests = 5, notice_version = '1.0';

-- ---------------------------------------------------------------------------------------------
-- Cas nominal
-- ---------------------------------------------------------------------------------------------
set local role service_role;

select is(
  public.submit_playlist('  Ultra   Fan ', '{1002,1001,1004}', '{1003,1001}', '1.0',
                         'aaaaaaaa-0000-4000-8000-000000000001', 62) ->> 'created',
  'true',
  'participation valide : created = true'
);
select matches(
  (select public_code::text from public.playlists where idempotency_key = 'aaaaaaaa-0000-4000-8000-000000000001'),
  '^[0-9A-HJKMNP-TV-Z]{10}$',
  'code public au format Crockford base32 (RG-VAL-08)'
);

reset role;
select results_eq(
  $$ select nickname::text, track_ids, guest_ids, compose_duration_s::int, status, counted
     from public.playlists where idempotency_key = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  $$ values ('Ultra Fan', '{1002,1001,1004}'::smallint[], '{1003,1001}'::smallint[], 60, 'valid', false) $$,
  'pseudo normalisé, ordre des titres et des guests conservé, durée arrondie, pas encore comptée'
);
set local role service_role;

-- CA-12 et CA-13 : même clé, même code, une seule ligne.
select is(
  public.submit_playlist('Ultra Fan', '{1002,1001,1004}', '{1003,1001}', '1.0',
                         'aaaaaaaa-0000-4000-8000-000000000001', 62),
  jsonb_build_object(
    'code', (select public_code::text from public.playlists where idempotency_key = 'aaaaaaaa-0000-4000-8000-000000000001'),
    'created', false
  ),
  'même clé d''idempotence : même code, created = false'
);
reset role;
select is(
  (select count(*)::int from public.playlists where idempotency_key = 'aaaaaaaa-0000-4000-8000-000000000001'),
  1,
  'une seule ligne pour la clé répétée'
);
set local role service_role;

-- CA-09 : un pseudo déjà utilisé est accepté.
select is(
  public.submit_playlist('Ultra Fan', '{1001}', '{}', '1.0', 'aaaaaaaa-0000-4000-8000-000000000002', null) ->> 'created',
  'true',
  'pseudo déjà utilisé : nouvelle participation acceptée (RG-VAL-05)'
);

-- CA-07 : aucun guest.
select is(
  public.submit_playlist('Sans Guest', '{1003}', null, '1.0', 'aaaaaaaa-0000-4000-8000-000000000003', null) ->> 'created',
  'true',
  'aucun guest (null) : participation acceptée'
);
select is(
  public.submit_playlist('Cinq Guests', '{1003}', '{1001,1002,1003,1004,1005}', '1.0',
                         'aaaaaaaa-0000-4000-8000-000000000004', null) ->> 'created',
  'true',
  '5 guests : participation acceptée'
);
select is(
  public.submit_playlist('Vingt Titres', (select array_agg((1100 + i)::smallint) from generate_series(1, 20) i), '{}',
                         '1.0', 'aaaaaaaa-0000-4000-8000-000000000005', null) ->> 'created',
  'true',
  '20 titres : participation acceptée'
);

-- ---------------------------------------------------------------------------------------------
-- Refus (rien n'est enregistré)
-- ---------------------------------------------------------------------------------------------
select throws_ok(
  $$ select public.submit_playlist('A', '{1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000001', null) $$,
  'P0001', 'HUTE_NICKNAME_INVALID', 'pseudo de 1 caractère refusé (CA-08)'
);
select throws_ok(
  format($$ select public.submit_playlist(%L, '{1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000002', null) $$, repeat('a', 25)),
  'P0001', 'HUTE_NICKNAME_INVALID', 'pseudo de 25 caractères refusé (CA-08)'
);
select throws_ok(
  $$ select public.submit_playlist('     ', '{1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000003', null) $$,
  'P0001', 'HUTE_NICKNAME_INVALID', 'pseudo fait d''espaces refusé (CA-08)'
);
select throws_ok(
  $$ select public.submit_playlist('Le_Con', '{1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000004', null) $$,
  'P0001', 'HUTE_NICKNAME_BLOCKED', 'pseudo avec un terme interdit refusé (CA-08)'
);
select throws_ok(
  $$ select public.submit_playlist('Fan 0707070707', '{1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000005', null) $$,
  'P0001', 'HUTE_NICKNAME_INVALID', 'pseudo contenant un numéro refusé (RG-PSE-07)'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', (select array_agg((1100 + i)::smallint) from generate_series(1, 21) i), '{}',
                                   '1.0', 'bbbbbbbb-0000-4000-8000-000000000006', null) $$,
  'P0001', 'HUTE_TRACKS_INVALID', '21 titres refusés (CA-10)'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000007', null) $$,
  'P0001', 'HUTE_TRACKS_INVALID', 'aucun titre refusé'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001,1002,1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000008', null) $$,
  'P0001', 'HUTE_TRACKS_INVALID', 'titre en double refusé (CA-10)'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001,NULL}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000009', null) $$,
  'P0001', 'HUTE_TRACKS_INVALID', 'identifiant de titre vide refusé'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{1001,1002,1003,1004,1005,1006}', '1.0',
                                   'bbbbbbbb-0000-4000-8000-000000000010', null) $$,
  'P0001', 'HUTE_GUESTS_INVALID', '6 guests refusés (CA-06)'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{1001,1001}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000011', null) $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'guest en double refusé (RG-GST-02)'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001,1005}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000012', null) $$,
  'P0001', 'HUTE_INACTIVE_ITEMS', 'titre inactif refusé (CA-10)'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001,9999}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000013', null) $$,
  'P0001', 'HUTE_INACTIVE_ITEMS', 'titre inconnu refusé'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1006}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000014', null) $$,
  'P0001', 'HUTE_INACTIVE_ITEMS', 'titre d''un projet inactif refusé'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{1007}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000015', null) $$,
  'P0001', 'HUTE_INACTIVE_ITEMS', 'guest inactif refusé'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{}', '0.9', 'bbbbbbbb-0000-4000-8000-000000000016', null) $$,
  'P0001', 'HUTE_NOTICE_OUTDATED', 'version de notice dépassée refusée'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{}', '1.0', null, null) $$,
  'P0001', 'HUTE_IDEMPOTENCY_INVALID', 'clé d''idempotence absente refusée'
);

reset role;
select is(
  (select count(*)::int from public.playlists where idempotency_key::text like 'bbbbbbbb-%'),
  0,
  'aucune soumission refusée n''a été enregistrée (RG-VAL-02)'
);

-- Le détail de HUTE_INACTIVE_ITEMS liste les identifiants en cause (pour le message au fan).
create function pg_temp.error_detail(p_sql text) returns jsonb language plpgsql as $$
declare v_detail text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return v_detail::jsonb;
end;
$$;
select is(
  pg_temp.error_detail($$ select public.submit_playlist('Fan', '{1005,1001,9999}', '{1007,1001}', '1.0',
                                                     'bbbbbbbb-0000-4000-8000-000000000020', null) $$),
  '{"trackIds": [1005, 9999], "guestIds": [1007]}'::jsonb,
  'HUTE_INACTIVE_ITEMS détaille les titres et guests indisponibles'
);
select is(
  pg_temp.error_detail($$ select public.submit_playlist('A', '{1001}', '{}', '1.0',
                                                     'bbbbbbbb-0000-4000-8000-000000000021', null) $$),
  '{"field": "nickname", "issue": "too_short"}'::jsonb,
  'HUTE_NICKNAME_INVALID donne la règle enfreinte (clé de message)'
);

-- Limites réglées par l'admin (RG-TRK-02, RG-GST-01).
update public.campaign_settings set max_tracks = 3, max_guests = 1;
set local role service_role;
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001,1002,1003,1004}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000030', null) $$,
  'P0001', 'HUTE_TRACKS_INVALID', 'au-delà de max_tracks réglé par l''admin : refusé'
);
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{1001,1002}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000031', null) $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'au-delà de max_guests réglé par l''admin : refusé'
);
reset role;
update public.campaign_settings set max_tracks = 20, max_guests = 5;

-- CA-11 : campagne close, manuellement ou par programmation.
update public.campaign_settings set is_open = false;
set local role service_role;
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000040', null) $$,
  'P0001', 'HUTE_CLOSED', 'campagne fermée : refusée (CA-11)'
);
-- CA-13 : une reprise après coupure renvoie le code, même si la campagne a fermé entre-temps.
select is(
  public.submit_playlist('Ultra Fan', '{1002,1001,1004}', '{1003,1001}', '1.0',
                         'aaaaaaaa-0000-4000-8000-000000000001', 62) ->> 'created',
  'false',
  'reprise d''une soumission déjà enregistrée après la clôture : code renvoyé'
);
reset role;
update public.campaign_settings set is_open = true, closes_at = now() - interval '1 minute', opens_at = null;
set local role service_role;
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000041', null) $$,
  'P0001', 'HUTE_CLOSED', 'date de clôture passée : refusée'
);
reset role;
update public.campaign_settings set opens_at = now() + interval '1 hour', closes_at = now() + interval '2 hours';
set local role service_role;
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1001}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000042', null) $$,
  'P0001', 'HUTE_CLOSED', 'avant la date d''ouverture : refusée'
);
reset role;
update public.campaign_settings set opens_at = null, closes_at = null;

-- D-2 : durée arrondie à 5 s, abandonnée hors de 0 à 3 600.
set local role service_role;
select public.submit_playlist('Duree', '{1001}', '{}', '1.0', 'cccccccc-0000-4000-8000-000000000001', 63);
select public.submit_playlist('Duree', '{1001}', '{}', '1.0', 'cccccccc-0000-4000-8000-000000000002', 4000);
select public.submit_playlist('Duree', '{1001}', '{}', '1.0', 'cccccccc-0000-4000-8000-000000000003', -5);
select public.submit_playlist('Duree', '{1001}', '{}', '1.0', 'cccccccc-0000-4000-8000-000000000004', 3600);
reset role;
select is((select compose_duration_s::int from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000001'), 65, 'durée 63 s arrondie à 65 s');
select is((select compose_duration_s from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000002'), null, 'durée au-delà de 3 600 s abandonnée');
select is((select compose_duration_s from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000003'), null, 'durée négative abandonnée');
select is((select compose_duration_s::int from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000004'), 3600, 'durée de 3 600 s conservée');

select * from finish();
rollback;
