-- Revue finale des droits (ADR-002, architecture §6) : la liste exacte de ce que chaque rôle de l'API
-- peut faire. Une migration qui ouvre une table ou une fonction sans mettre à jour ce test échoue.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

-- Tables
select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[],
  'RLS active sur toutes les tables de public'
);
select is(
  (select coalesce(array_agg(distinct table_schema || '.' || table_name), '{}')
   from information_schema.role_table_grants
   where grantee = 'anon' and table_schema not in ('pg_catalog', 'information_schema')
     and table_schema in ('public', 'private', 'cron')),
  '{}'::text[],
  'anon : aucun droit sur aucune table'
);
select is(
  (select array_agg(table_name || ':' || privs order by table_name)
   from (select table_name, string_agg(privilege_type, ',' order by privilege_type) as privs
         from information_schema.role_table_grants
         where grantee = 'authenticated' and table_schema = 'public'
         group by table_name) g),
  array[
    'admin_actions:SELECT', 'admin_users:SELECT', 'blocked_terms:DELETE,INSERT,SELECT',
    'campaign_settings:SELECT,UPDATE', 'castings:SELECT', 'challenge_option_stats:SELECT', 'challenge_options:SELECT',
    'challenge_response_items:SELECT', 'challenge_responses:SELECT', 'challenge_stats_snapshot:SELECT',
    'challenge_track_stats:SELECT', 'challenge_vote_totals:SELECT', 'challenges:SELECT', 'duo_stats:SELECT', 'guest_stats:SELECT', 'guests:DELETE,INSERT,SELECT,UPDATE',
    'playlists:SELECT', 'projects:DELETE,INSERT,SELECT,UPDATE', 'share_counters:SELECT',
    'stats_snapshot:SELECT', 'track_stats:SELECT', 'tracks:DELETE,INSERT,SELECT,UPDATE'
  ],
  'authenticated : droits de table attendus (restreints à l''admin par les politiques)'
);
select is(
  (select coalesce(array_agg(tablename || '.' || policyname order by tablename, policyname), '{}')
   from pg_policies
   where schemaname = 'public'
     and (roles <> '{authenticated}' or coalesce(qual, '') !~ 'is_admin\(\)|auth\.uid\(\)'
          and coalesce(with_check, '') !~ 'is_admin\(\)')),
  '{}'::text[],
  'chaque politique vise authenticated et exige is_admin() (ou sa propre ligne admin_users)'
);
select is(
  (select coalesce(array_agg(policyname::text), '{}') from pg_policies
   where schemaname = 'public' and tablename = 'admin_users' and cmd <> 'SELECT'),
  '{}'::text[],
  'admin_users : aucune écriture par l''API (comptes créés en console SQL)'
);

-- Fonctions
select is(
  (select array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')),
  array['public.get_catalog', 'public.get_challenge_options', 'public.get_challenge_stats', 'public.get_challenges',
        'public.get_public_playlist', 'public.get_stats'],
  'anon : les 6 lectures publiques et rien d''autre (partages et votes passent par le Worker)'
);
select is(
  (select array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and has_function_privilege('authenticated', p.oid, 'execute')),
  array['public.admin_cancel_challenge', 'public.admin_challenge_results', 'public.admin_challenge_timeline',
        'public.admin_close_challenge', 'public.admin_dashboard',
        'public.admin_exclude_response', 'public.admin_export_playlists', 'public.admin_import_catalog',
        'public.admin_list_challenges', 'public.admin_list_responses', 'public.admin_publish_challenge', 'public.admin_refresh_stats_full',
        'public.admin_save_challenge', 'public.admin_set_challenge_options', 'public.admin_set_playlist_status',
        'public.get_catalog', 'public.get_challenge_options', 'public.get_challenge_stats', 'public.get_challenges',
        'public.get_public_playlist', 'public.get_stats', 'public.is_admin'],
  'authenticated : fonctions publiques, is_admin et procédures admin (qui vérifient is_admin)'
);
select is(
  (select array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and has_function_privilege('service_role', p.oid, 'execute')),
  array['public.get_catalog', 'public.get_challenge_options', 'public.get_challenge_stats', 'public.get_challenges',
        'public.get_public_playlist', 'public.get_stats', 'public.increment_share', 'public.is_admin',
        'public.submit_casting', 'public.submit_challenge_response', 'public.submit_challenge_response_v2', 'public.submit_playlist',
        'public.submit_playlist_v2',
        'public.submit_playlist_v3'],
  'service_role (Worker) : submit_playlist (v1, v2 et v3), casting, votes et lectures publiques, aucune procédure admin'
);
select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')),
  '{}'::text[],
  'toute fonction SECURITY DEFINER fixe son search_path'
);
select is(
  (select coalesce(array_agg(r order by r), '{}') from unnest(array['anon', 'authenticated', 'service_role']) r
   where has_schema_privilege(r, 'private', 'usage')),
  '{}'::text[],
  'schéma private inaccessible aux rôles de l''API'
);
select is(
  (select coalesce(array_agg(distinct n.nspname || '.' || p.proname order by n.nspname || '.' || p.proname), '{}')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
        regexp_split_to_table(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), ';') as stmt
   where n.nspname in ('public', 'private') and p.prolang = (select oid from pg_language where lanname = 'plpgsql')
     and stmt ~* '\m(delete\s+from|update)\s+(public|private)\.' and stmt !~* '\mwhere\M'),
  '{}'::text[],
  'aucun DELETE ni UPDATE sans WHERE dans les fonctions : pg-safeupdate les refuse via l''API'
);
select ok(
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname like 'admin\_%' and not p.prosecdef),
  'toutes les procédures admin_* sont SECURITY DEFINER (elles appellent require_admin)'
);

-- Droits par défaut (migration 20261129000200) : une table créée sans grant n'est pas exposée.
create table public.zz_oubli_de_revoke (id integer);
select ok(
  not has_table_privilege('anon', 'public.zz_oubli_de_revoke', 'select')
  and not has_table_privilege('authenticated', 'public.zz_oubli_de_revoke', 'insert'),
  'nouvelle table sans grant : fermée à anon et authenticated'
);
create function public.zz_oubli_de_revoke() returns integer language sql as $$ select 1 $$;
select is(
  (select coalesce(array_agg(grantee::text order by grantee), '{}') from information_schema.routine_privileges
   where routine_schema = 'public' and routine_name = 'zz_oubli_de_revoke'
     and grantee in ('anon', 'authenticated', 'service_role')),
  '{}'::text[],
  'nouvelle fonction sans grant : aucun droit accordé d''office aux rôles de l''API'
);

select * from finish();
rollback;
