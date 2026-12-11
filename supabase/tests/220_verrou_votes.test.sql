-- ANO-01 (docs/tests/ANOMALIES.md) : un vote et un recalcul complet ne s'interbloquent plus. Le
-- recalcul (recount_votes) prend le verrou 44 en exclusif, le vote en partagé. Deux sessions sont
-- nécessaires : la seconde passe par dblink. Si elle ne peut pas se connecter (droits, mot de
-- passe), les tests à deux sessions sont sautés, jamais comptés comme réussis.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create temporary table verrou_state (connected boolean);
do $$
declare
  v_conn text;
begin
  create extension if not exists dblink with schema extensions;
  -- Banc local (socket, confiance), puis base locale de la CLI Supabase (mot de passe par défaut).
  foreach v_conn in array array[
    format('host=%s port=%s dbname=%s user=%s',
           split_part(current_setting('unix_socket_directories'), ',', 1),
           current_setting('port'), current_database(), current_user),
    format('host=127.0.0.1 port=%s dbname=%s user=postgres password=postgres',
           current_setting('port'), current_database())
  ] loop
    begin
      perform extensions.dblink_connect('b', v_conn);
      insert into verrou_state values (true);
      return;
    exception when others then
      null;
    end;
  end loop;
  insert into verrou_state values (false);
exception when others then
  insert into verrou_state values (false);
end;
$$;

-- Toujours vérifiables : les deux fonctions prennent le verrou attendu.
select ok(
  pg_get_functiondef('public.submit_challenge_response_v2(integer, integer[], uuid)'::regprocedure)
    like '%pg_advisory_xact_lock_shared(44)%',
  'le vote prend le verrou 44 en partagé'
);
select ok(
  pg_get_functiondef('private.recount_votes()'::regprocedure) like '%pg_advisory_xact_lock(44)%',
  'le recalcul des votes prend le verrou 44 en exclusif'
);
select ok(
  pg_get_functiondef('private.refresh_stats_full()'::regprocedure) like '%private.recount_votes()%',
  'le recalcul complet passe toujours par recount_votes'
);

-- Session B : attente bornée, pour qu'un blocage se lise comme 55P03 au lieu de pendre le test.
select extensions.dblink_exec('b', 'set lock_timeout = ''300ms''')
where (select connected from verrou_state);

-- 1. Recalcul en cours (verrou exclusif tenu ici) : le vote de B attend, puis abandonne.
select pg_advisory_lock(44) where (select connected from verrou_state);
select case when (select connected from verrou_state) then throws_ok(
  $$ select * from extensions.dblink('b',
       'select public.submit_challenge_response_v2(32000, array[1], gen_random_uuid())::text')
       as t(r text) $$,
  '55P03', null, 'un vote attend la fin d''un recalcul complet en cours'
) else skip('seconde session dblink indisponible', 1) end;
select pg_advisory_unlock(44) where (select connected from verrou_state);

-- 2. Recalcul terminé : le vote de B reprend son cours (ici, défi inconnu, donc refusé).
select case when (select connected from verrou_state) then throws_ok(
  $$ select * from extensions.dblink('b',
       'select public.submit_challenge_response_v2(32000, array[1], gen_random_uuid())::text')
       as t(r text) $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'le verrou rendu, le vote n''attend plus'
) else skip('seconde session dblink indisponible', 1) end;

-- 3. Vote en cours dans B (verrou partagé tenu dans une transaction ouverte).
select extensions.dblink_exec('b', 'begin') where (select connected from verrou_state);
select * from extensions.dblink('b', 'select pg_advisory_xact_lock_shared(44)::text') as t(r text)
where (select connected from verrou_state);
set local lock_timeout = '300ms';

-- ... un autre vote ne l'attend pas ...
select case when (select connected from verrou_state) then throws_ok(
  $$ select public.submit_challenge_response_v2(32000, array[1], gen_random_uuid()) $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'deux votes simultanés ne s''attendent pas'
) else skip('seconde session dblink indisponible', 1) end;

-- ... mais le recalcul l'attend, au lieu d'effacer des compteurs qu'il est en train d'écrire.
select case when (select connected from verrou_state) then throws_ok(
  $$ select private.recount_votes() $$,
  '55P03', null, 'le recalcul attend la fin des votes en cours'
) else skip('seconde session dblink indisponible', 1) end;

reset lock_timeout;
select extensions.dblink_exec('b', 'rollback') where (select connected from verrou_state);
select extensions.dblink_disconnect('b') where (select connected from verrou_state);

select * from finish();
rollback;
