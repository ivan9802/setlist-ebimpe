-- Droits et RLS (ADR-002, architecture §5.4, CA-18, CA-NF-05).
-- anon n'a accès à aucune table et n'exécute que les 4 fonctions publiques ; submit_playlist est
-- réservée à service_role ; les données admin exigent admin_users ET une session aal2.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

-- RLS activée sur toutes les tables du schéma public.
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'RLS est activée sur toutes les tables de public'
);

-- anon : aucun droit sur aucune table.
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public'),
  0,
  'anon n''a aucun droit de table dans public'
);

-- anon : exactement les lectures publiques.
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') $$,
  array['get_catalog', 'get_stats', 'get_public_playlist', 'get_challenges', 'get_challenge_stats',
        'get_challenge_options'],
  'anon n''exécute que les lectures publiques (catalogue, résultats, set-list, défis, options d''un vote)'
);

select ok(
  not has_function_privilege('anon', 'public.submit_playlist(text, smallint[], smallint[], text, uuid, integer)', 'execute'),
  'anon ne peut pas appeler submit_playlist'
);
select ok(
  not has_function_privilege('authenticated', 'public.submit_playlist(text, smallint[], smallint[], text, uuid, integer)', 'execute'),
  'authenticated ne peut pas appeler submit_playlist'
);
select ok(
  has_function_privilege('service_role', 'public.submit_playlist(text, smallint[], smallint[], text, uuid, integer)', 'execute'),
  'service_role peut appeler submit_playlist'
);

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private'
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute'))),
  0,
  'aucune fonction de private n''est exécutable par anon ou authenticated'
);

-- Toutes les fonctions SECURITY DEFINER fixent leur search_path (architecture §5.2).
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0,
  'toutes les fonctions SECURITY DEFINER fixent search_path'
);

-- Données de test : un admin et un utilisateur ordinaire, une participation.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@test.invalid'),
  ('00000000-0000-4000-8000-0000000000b2', 'autre@test.invalid');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000a1');
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version)
values ('ABCDEFGH12', 'Testeur', '{1}', '11111111-1111-4111-8111-111111111111', '1.0');

-- ---------------------------------------------------------------------------------------------
-- anon (visiteur, clé publishable)
-- ---------------------------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';

select throws_ok('select * from public.playlists', '42501', null, 'anon : lecture de playlists refusée');
select throws_ok('select * from public.tracks', '42501', null, 'anon : lecture directe de tracks refusée');
select throws_ok('select * from public.blocked_terms', '42501', null, 'anon : lecture des termes interdits refusée');
select throws_ok('select * from public.campaign_settings', '42501', null, 'anon : lecture de campaign_settings refusée');
select throws_ok('select * from public.admin_actions', '42501', null, 'anon : lecture du journal refusée');
select throws_ok(
  $$ insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version)
     values ('ZZZZZZZZZZ', 'Pirate', '{1}', gen_random_uuid(), '1.0') $$,
  '42501', null, 'anon : écriture directe dans playlists refusée'
);
select throws_ok($$ update public.tracks set title = 'x' $$, '42501', null, 'anon : modification du catalogue refusée');
select throws_ok(
  $$ select public.submit_playlist('Fan', '{1}', '{}', '1.0', gen_random_uuid(), null) $$,
  '42501', null, 'anon : submit_playlist refusée'
);
select throws_ok($$ select public.admin_refresh_stats_full() $$, '42501', null, 'anon : procédure admin refusée');
select lives_ok($$ select public.get_catalog() $$, 'anon : get_catalog autorisée');
select lives_ok($$ select public.get_stats() $$, 'anon : get_stats autorisée');
select lives_ok($$ select public.get_public_playlist('ABCDEFGH12') $$, 'anon : get_public_playlist autorisée');
select throws_ok($$ select public.increment_share('whatsapp') $$, '42501', null,
  'anon : increment_share refusée (comptage par le Worker, POST /api/share)');
reset role;

-- ---------------------------------------------------------------------------------------------
-- authenticated sans être admin (inscriptions fermées, mais on vérifie quand même)
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000b2", "aal": "aal2"}';

select is(public.is_admin(), false, 'authenticated hors admin_users : is_admin faux');
select is((select count(*)::int from public.playlists), 0, 'authenticated hors admin : 0 participation visible');
select is((select count(*)::int from public.tracks), 0, 'authenticated hors admin : 0 morceau visible en direct');
select throws_ok(
  $$ insert into public.blocked_terms (term, match_mode) values ('test', 'word') $$,
  '42501', null, 'authenticated hors admin : ajout de terme refusé'
);
select throws_ok(
  $$ select public.admin_set_playlist_status('ABCDEFGH12', 'excluded', 'other', null) $$,
  '42501', 'HUTE_FORBIDDEN', 'authenticated hors admin : exclusion refusée'
);
select throws_ok(
  $$ select * from public.admin_export_playlists(0, 10) $$,
  '42501', 'HUTE_FORBIDDEN', 'authenticated hors admin : export refusé'
);
select is((select count(*)::int from public.admin_users), 0, 'authenticated hors admin : admin_users vide pour lui');
reset role;

-- ---------------------------------------------------------------------------------------------
-- Admin connecté sans TOTP (aal1) : CA-18
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000a1", "aal": "aal1"}';

select is(public.is_admin(), false, 'admin en aal1 : is_admin faux');
select is((select count(*)::int from public.playlists), 0, 'admin en aal1 : 0 participation visible');
select throws_ok(
  $$ select public.admin_set_playlist_status('ABCDEFGH12', 'excluded', 'other', null) $$,
  '42501', 'HUTE_FORBIDDEN', 'admin en aal1 : exclusion refusée'
);
select is((select count(*)::int from public.admin_users), 1, 'admin en aal1 : voit sa propre ligne admin_users');
reset role;

-- ---------------------------------------------------------------------------------------------
-- Admin en aal2
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000a1", "aal": "aal2"}';

select is(public.is_admin(), true, 'admin en aal2 : is_admin vrai');
select is((select count(*)::int from public.playlists where public_code = 'ABCDEFGH12'), 1, 'admin en aal2 : voit les participations');
select lives_ok(
  $$ insert into public.tracks (title, track_type) values ('Titre ajouté par l''admin', 'solo') $$,
  'admin en aal2 : ajoute un morceau'
);
select lives_ok(
  $$ insert into public.blocked_terms (term, match_mode, category) values ('motdetest', 'word', 'test') $$,
  'admin en aal2 : ajoute un terme interdit'
);
select lives_ok($$ update public.campaign_settings set is_open = false $$, 'admin en aal2 : ferme la campagne');
select throws_ok(
  $$ update public.playlists set nickname = 'Autre' $$,
  '42501', null, 'admin en aal2 : pas de modification directe des participations'
);
select lives_ok(
  $$ select * from public.admin_export_playlists(0, 10) $$,
  'admin en aal2 : export autorisé'
);
reset role;

-- ---------------------------------------------------------------------------------------------
-- service_role (Worker) n'est pas admin
-- ---------------------------------------------------------------------------------------------
set local role service_role;
set local request.jwt.claims = '{"role": "service_role"}';
select is(public.is_admin(), false, 'service_role : is_admin faux');
select throws_ok(
  $$ select public.admin_refresh_stats_full() $$,
  '42501', null, 'service_role : procédure admin refusée'
);
reset role;

-- Connexion SQL directe (éditeur Supabase) : les procédures de l'admin sont utilisables.
reset request.jwt.claims;
select is(public.is_admin(), true, 'connexion SQL directe : is_admin vrai');

select * from finish();
rollback;
