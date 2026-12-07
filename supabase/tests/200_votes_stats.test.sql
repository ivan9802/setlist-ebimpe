-- Défis de vote, sprint 4 : agrégations, seuil de publication (10 participations valides),
-- instantanés (refresh_stats incrémental = refresh_stats_full), votes exclus et en attente.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into public.tracks (id, title, track_type) overriding system value values
  (7301, 'Titre Stat Un', 'solo'), (7302, 'Titre Stat Deux', 'solo'), (7303, 'Titre Stat Trois', 'solo')
  on conflict (id) do update set is_active = true, title = excluded.title;
insert into public.challenges (id, title, description, kind, series_key, starts_at, ends_at)
  overriding system value values
  (981, 'Entrée stat', 'Quel titre ?', 'entrance_song', 'stats', now() - interval '1 hour', now() + interval '1 hour');
insert into public.challenge_options (challenge_id, position, track_id) values
  (981, 1, 7301), (981, 2, 7302), (981, 3, 7303);
update public.challenges set state = 'scheduled' where id = 981;

create temp table opt as
select position, id from public.challenge_options where challenge_id = 981;
create function pg_temp.vote(p_position integer, p_count integer) returns void language sql as $$
  insert into public.challenge_responses (challenge_id, option_id, idempotency_key)
  select 981, (select id from opt where position = p_position), gen_random_uuid()
  from generate_series(1, p_count)
$$;
create function pg_temp.options() returns jsonb language sql as $$
  select public.get_challenge_stats(981) -> 'options'
$$;

-- 9 votes : sous le seuil.
select pg_temp.vote(1, 4); select pg_temp.vote(2, 3); select pg_temp.vote(3, 2);
select is((public.get_challenge_stats(981) -> 'totals' ->> 'participations')::integer, 0,
  'avant refresh_stats, rien n''est publié (instantané, DEF-14)');
select private.refresh_stats();
select is((public.get_challenge_stats(981) -> 'totals' ->> 'participations')::integer, 9,
  '9 participations comptées après refresh_stats');
select is(jsonb_typeof(pg_temp.options()), 'null', 'sous 10 : aucune répartition publiée');
select is(
  (select (c ->> 'participations')::integer
   from jsonb_array_elements(public.get_challenges() -> 'active') c where (c ->> 'id')::integer = 981),
  9, 'get_challenges reprend le total de l''instantané');

-- 10e vote : seuil atteint.
select pg_temp.vote(1, 1);
select private.refresh_stats();
select is(jsonb_array_length(pg_temp.options()), 3, 'à 10 : les 3 options sont publiées');
select is(
  (select array_agg((o ->> 'responses')::integer order by (o ->> 'optionId')::integer) from jsonb_array_elements(pg_temp.options()) o),
  array[5, 3, 2], 'compteurs par option : 5, 3, 2'
);
select is(
  (select array_agg((o ->> 'percent')::numeric order by (o ->> 'optionId')::integer) from jsonb_array_elements(pg_temp.options()) o),
  array[50.0, 30.0, 20.0]::numeric[], 'pourcentages au dixième : 50, 30, 20'
);
select is(pg_temp.options() -> 0 ->> 'label', 'Titre Stat Un', 'libellé tiré du catalogue');

-- 11e vote : arrondi au dixième, somme à 100 ± 0,1.
select pg_temp.vote(1, 1);
select private.refresh_stats();
select is(
  (select array_agg((o ->> 'percent')::numeric order by (o ->> 'optionId')::integer) from jsonb_array_elements(pg_temp.options()) o),
  array[54.5, 27.3, 18.2]::numeric[], '6/11, 3/11, 2/11 arrondis au dixième'
);
select ok(
  abs((select sum((o ->> 'percent')::numeric) from jsonb_array_elements(pg_temp.options()) o) - 100) <= 0.1,
  'la somme des pourcentages reste à 100 ± 0,1'
);

-- Un vote exclu sort des compteurs ; le recalcul complet donne le même instantané.
-- Exclusion directe en SQL (admin_exclude_response exige une session admin, testé en 180).
update public.challenge_responses set status = 'excluded', excluded_at = now()
where id = (select max(id) from public.challenge_responses where challenge_id = 981);
select private.refresh_stats_full();
select is((public.get_challenge_stats(981) -> 'totals' ->> 'participations')::integer, 10,
  'après exclusion et recalcul complet : 10');
create temp table full_payload as select pg_temp.options() as o;
select pg_temp.vote(2, 1);
select private.refresh_stats();
select is((public.get_challenge_stats(981) -> 'totals' ->> 'participations')::integer, 11,
  'incrémental après recalcul complet : 11');
create temp table incr_payload as select pg_temp.options() as o;
select private.refresh_stats_full();
select is(pg_temp.options(), (select o from incr_payload),
  'refresh_stats incrémental et refresh_stats_full donnent la même répartition');
select isnt((select o from full_payload), (select o from incr_payload), 'le nouveau vote a bien changé la répartition');

-- Option sans vote : présente à 0.
update public.challenge_responses set status = 'excluded', excluded_at = now()
where challenge_id = 981 and option_id = (select id from opt where position = 3) and status = 'valid';
select pg_temp.vote(1, 2);
select private.refresh_stats_full();
select is(
  (select (o ->> 'responses')::integer from jsonb_array_elements(pg_temp.options()) o
   where (o ->> 'optionId')::integer = (select id from opt where position = 3)),
  0, 'une option sans vote reste listée, à 0'
);
select is(
  (select (o ->> 'percent')::numeric from jsonb_array_elements(pg_temp.options()) o
   where (o ->> 'optionId')::integer = (select id from opt where position = 3)),
  0.0, 'et à 0 %'
);

select * from finish();
rollback;
