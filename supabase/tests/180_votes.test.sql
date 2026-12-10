-- Défis de vote, sprint 1 (ADR-013 à ADR-016) : séries et chevauchements, options verrouillées,
-- votes répétés et idempotence, défi clos, isolation des set-lists, seuil de 10, exclusion,
-- procédures admin et droits.
begin;
create extension if not exists pgtap with schema extensions;
select plan(72);

delete from public.playlists;
update public.campaign_settings
set is_open = true, opens_at = null, closes_at = null, max_tracks = 20, max_guests = 5, notice_version = '1.0';
insert into public.tracks (id, title, track_type) overriding system value values
  (7201, 'Entrée en scène', 'solo'), (7202, 'Tribune nord', 'solo'), (7203, 'Dernier couplet', 'solo')
  on conflict (id) do update set is_active = true;
insert into public.guests (id, artist_name, category, is_active) overriding system value values
  (7101, 'Artiste Vote Un', 'Rap', true), (7102, 'Artiste Vote Deux', 'Coupé-décalé', true),
  (7103, 'Artiste Retiré', null, false);
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000f1', 'admin-votes@exemple.ci'),
  ('00000000-0000-4000-8000-0000000000f2', 'curieux-votes@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000f1');

-- ---------------------------------------------------------------------------------------------
-- Schéma
-- ---------------------------------------------------------------------------------------------
select has_table('public', 'challenge_options', 'la table challenge_options existe');
select has_table('public', 'challenge_responses', 'la table challenge_responses existe');
select has_table('public', 'challenge_option_stats', 'la table challenge_option_stats existe');
select hasnt_column('public', 'challenge_responses', 'nickname', 'un vote ne porte aucun pseudo');

-- ---------------------------------------------------------------------------------------------
-- Séries et chevauchements (ADR-013), en SQL direct
-- ---------------------------------------------------------------------------------------------
insert into public.challenges (id, title, description, state, starts_at, ends_at) overriding system value values
  (961, 'Set-list du jour', 'Compose', 'scheduled', now() - interval '1 hour', now() + interval '1 hour');
insert into public.challenges (id, title, description, kind, starts_at, ends_at) overriding system value values
  (962, 'Duel du jour', 'Qui avec Himra ?', 'guest_duel', now() - interval '1 hour', now() + interval '1 hour'),
  (963, 'Chanson d''entrée', 'Quel titre pour entrer ?', 'entrance_song', now() - interval '1 hour', now() + interval '1 hour'),
  (964, 'Duel concurrent', 'Même série', 'guest_duel', now() - interval '1 hour', now() + interval '1 hour');
insert into public.challenges (id, title, description, kind, series_key, starts_at, ends_at) overriding system value values
  (965, 'Duel du soir', 'Autre série', 'guest_duel', 'duel-soir', now() - interval '1 hour', now() + interval '1 hour');
insert into public.challenges (id, title, description) overriding system value values
  (967, 'Set-list brouillon', 'Sans options');
insert into public.challenge_options (challenge_id, guest_id, position) values
  (962, 7101, 1), (962, 7102, 2), (964, 7101, 1), (964, 7103, 2), (965, 7101, 1), (965, 7102, 2);
insert into public.challenge_options (challenge_id, track_id, position) values
  (963, 7201, 1), (963, 7202, 2), (963, 7203, 3);

select is((select series_key from public.challenges where id = 962), 'guest_duel',
  'sans série, un défi prend son type pour série');
select lives_ok(
  $$ update public.challenges set state = 'scheduled' where id in (962, 963) $$,
  'un duel et une chanson d''entrée actifs en même temps que la set-list (séries différentes)'
);
select throws_ok(
  $$ update public.challenges set state = 'scheduled' where id = 964 $$,
  '23P01', null, 'deux duels de la même série ne se chevauchent pas'
);
select lives_ok(
  $$ update public.challenges set state = 'scheduled' where id = 965 $$,
  'un second duel est permis dans une autre série'
);
select throws_ok(
  $$ insert into public.challenges (title, description, state, starts_at, ends_at)
     values ('Set-list concurrente', 'Consigne', 'scheduled', now(), now() + interval '30 minutes') $$,
  '23P01', null, 'toujours une seule set-list active à la fois'
);
select throws_ok(
  $$ insert into public.challenges (title, description, series_key) values ('Set-list à part', 'Consigne', 'autre') $$,
  '23514', null, 'un défi setlist est toujours dans la série setlist'
);
select throws_ok(
  $$ update public.challenges set kind = 'entrance_song' where id = 962 $$,
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'le type d''un défi publié est figé'
);

-- ---------------------------------------------------------------------------------------------
-- Options verrouillées (ADR-015)
-- ---------------------------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.challenge_options (challenge_id, guest_id, position) values (962, 7103, 3) $$,
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'aucune option ajoutée à un défi publié'
);
select throws_ok(
  $$ delete from public.challenge_options where challenge_id = 962 and position = 2 $$,
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'aucune option supprimée d''un défi publié'
);
select throws_ok(
  $$ update public.challenge_options set guest_id = 7103 where challenge_id = 962 and position = 2 $$,
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'aucune option modifiée sur un défi publié'
);
select throws_ok(
  $$ insert into public.challenge_options (challenge_id, track_id, position) values (964, 7201, 3) $$,
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'un duel ne propose que des guests'
);
select throws_ok(
  $$ insert into public.challenge_options (challenge_id, track_id, position) values (967, 7201, 1) $$,
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'un défi setlist n''a pas d''options'
);
select throws_ok(
  $$ insert into public.challenge_options (challenge_id, guest_id, track_id, position) values (964, 7102, 7202, 3) $$,
  '23514', null, 'une option vise une seule cible'
);

-- ---------------------------------------------------------------------------------------------
-- Lectures publiques (anon)
-- ---------------------------------------------------------------------------------------------
set local role anon;
select is((public.get_challenges() -> 'current' ->> 'id')::integer, 961,
  'current reste le défi setlist actif');
select is(
  (select array_agg((e ->> 'id')::integer order by (e ->> 'id')::integer)
   from jsonb_array_elements(public.get_challenges() -> 'active') as e),
  array[961, 962, 963, 965], 'active liste les quatre défis actifs, tous types confondus'
);
select is(
  (select e ->> 'kind' from jsonb_array_elements(public.get_challenges() -> 'active') as e
   where (e ->> 'id')::integer = 963),
  'entrance_song', 'chaque résumé porte son type'
);
select is(
  (select array_agg(e ->> 'label' order by (e ->> 'position')::integer)
   from jsonb_array_elements(public.get_challenge_options(962) -> 'options') as e),
  array['Artiste Vote Un', 'Artiste Vote Deux'], 'options du duel, dans l''ordre, avec leur nom'
);
select is(public.get_challenge_options(963) -> 'options' -> 0 ->> 'label', 'Entrée en scène',
  'options de la chanson d''entrée : les titres du catalogue');
select ok(public.get_challenge_options(961) is null and public.get_challenge_options(967) is null
          and public.get_challenge_options(964) is null,
  'pas d''options publiques pour un défi setlist ou un brouillon');
select throws_ok($$ select * from public.challenge_responses $$, '42501', null,
  'anon ne lit pas les votes');
select ok(not has_function_privilege('anon', 'public.submit_challenge_response(integer, integer, uuid)', 'execute'),
  'anon ne peut pas voter sans le Worker');
reset role;
select ok(not has_function_privilege('authenticated', 'public.submit_challenge_response(integer, integer, uuid)', 'execute'),
  'authenticated ne peut pas voter sans le Worker');

-- ---------------------------------------------------------------------------------------------
-- Votes (service_role, comme le Worker)
-- ---------------------------------------------------------------------------------------------
create temp table ids as
select (select id from public.challenge_options where challenge_id = 962 and position = 1) as duel_a,
       (select id from public.challenge_options where challenge_id = 962 and position = 2) as duel_b,
       (select id from public.challenge_options where challenge_id = 963 and position = 1) as song_a,
       (select coalesce(sum(selections), 0) from public.track_stats) as track_sel,
       (select coalesce(sum(selections), 0) from public.guest_stats) as guest_sel;
grant select on ids to service_role;
set local role service_role;

select is(
  public.submit_challenge_response(962, (select duel_a from ids), 'cccccccc-0000-4000-8000-000000000001'),
  jsonb_build_object('optionId', (select duel_a from ids), 'created', true), 'un vote est enregistré'
);
select is(
  public.submit_challenge_response(962, (select duel_a from ids), 'cccccccc-0000-4000-8000-000000000001') ->> 'created',
  'false', 'la même requête répétée ne compte qu''une fois'
);
select is(
  (public.submit_challenge_response(962, (select duel_b from ids), 'cccccccc-0000-4000-8000-000000000001') ->> 'optionId')::integer,
  (select duel_a from ids), 'une clé connue renvoie l''option de la première requête'
);
select is(
  public.submit_challenge_response(962, (select duel_a from ids), 'cccccccc-0000-4000-8000-000000000002') ->> 'created',
  'true', 'une nouvelle clé est un nouveau vote, même option'
);
select throws_ok(
  format('select public.submit_challenge_response(962, %s, %L)', (select song_a from ids), 'cccccccc-0000-4000-8000-000000000003'),
  'P0001', 'HUTE_OPTION_INVALID', 'une option d''un autre défi est refusée'
);
select throws_ok(
  $$ select public.submit_challenge_response(961, 1, 'cccccccc-0000-4000-8000-000000000004') $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'on ne vote pas sur un défi setlist'
);
select throws_ok(
  $$ select public.submit_challenge_response(964, 1, 'cccccccc-0000-4000-8000-000000000005') $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'on ne vote pas sur un brouillon'
);
select throws_ok(
  $$ select public.submit_challenge_response(32000, 1, 'cccccccc-0000-4000-8000-000000000006') $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'on ne vote pas sur un défi inconnu'
);
select is(
  public.submit_challenge_response(963, (select song_a from ids), 'cccccccc-0000-4000-8000-000000000007') ->> 'created',
  'true', 'vote pour une chanson d''entrée'
);
select throws_ok(
  $$ select public.submit_playlist_v3('Ultra perdu', '{7201}', '{}', '1.0',
                                     'cccccccc-0000-4000-8000-000000000008', 30, 962) $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'une set-list ne peut pas viser un défi de vote'
);
select is(
  public.submit_playlist_v3('Ultra du jour', '{7201}', '{}', '1.0',
                            'cccccccc-0000-4000-8000-000000000009', 30, null) ->> 'created',
  'true', 'une set-list sans défi demandé est acceptée'
);
reset role;

select is((select challenge_id from public.playlists where idempotency_key = 'cccccccc-0000-4000-8000-000000000009'),
  961::smallint, 'rattachée au défi setlist, pas à un vote actif');
select is((select count(*)::integer from public.playlists), 1, 'les votes ne créent aucune set-list');
select is((select count(*)::integer from public.challenge_responses where challenge_id = 962), 2,
  'deux votes comptés pour le duel');

-- Clôture de la chanson d'entrée : nouveau vote refusé, répétition toujours acceptée.
update public.challenges set ends_at = now() where id = 963;
set local role service_role;
select throws_ok(
  format('select public.submit_challenge_response(963, %s, %L)', (select song_a from ids), 'cccccccc-0000-4000-8000-000000000010'),
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'aucun vote après la clôture'
);
select is(
  public.submit_challenge_response(963, (select song_a from ids), 'cccccccc-0000-4000-8000-000000000007') ->> 'created',
  'false', 'une répétition après la clôture renvoie le vote déjà enregistré'
);
reset role;

-- ---------------------------------------------------------------------------------------------
-- Statistiques : seuil de 10, isolation des set-lists (ADR-014)
-- ---------------------------------------------------------------------------------------------
-- DEF-18 : compteurs tenus par le vote lui-même, sans refresh_stats.
select public.submit_challenge_response(962,
         case when n <= 4 then (select duel_b from ids) else (select duel_a from ids) end,
         ('dddddddd-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid)
from generate_series(1, 7) as n;
select private.refresh_stats(); -- pour la set-list du jour seulement

select is((public.get_challenge_stats(962) -> 'totals' ->> 'participations')::integer, 9,
  '9 votes valides comptés');
select ok(public.get_challenge_stats(962) -> 'options' = 'null'::jsonb,
  'sous 10 votes, la répartition reste masquée');
select is((select coalesce(sum(selections), 0) from public.track_stats), (select track_sel from ids) + 1,
  'statistiques des titres : la set-list du jour seulement, aucun vote');
select is((select coalesce(sum(selections), 0) from public.guest_stats), (select guest_sel from ids),
  'les votes ne touchent pas les statistiques des guests');

select public.submit_challenge_response(962, (select duel_a from ids), 'dddddddd-0000-4000-8000-000000000099');

select is((public.get_challenge_stats(962) -> 'totals' ->> 'participations')::integer, 10,
  'au 10e vote, le total est à jour');
select is(
  (select array_agg((e ->> 'responses')::integer order by (e ->> 'optionId')::integer)
   from jsonb_array_elements(public.get_challenge_stats(962) -> 'options') as e),
  array[6, 4], 'répartition publiée à 10 votes : 6 et 4'
);
select is(
  (select array_agg((e ->> 'percent')::numeric order by (e ->> 'optionId')::integer)
   from jsonb_array_elements(public.get_challenge_stats(962) -> 'options') as e),
  array[60.0, 40.0]::numeric[], 'pourcentages des participations valides'
);
select is(
  (select (e ->> 'participations')::integer from jsonb_array_elements(public.get_challenges() -> 'active') as e
   where (e ->> 'id')::integer = 962),
  10, 'le résumé public lit le total dans les compteurs'
);
select private.refresh_stats_full();
select is(
  (select array_agg(responses order by option_id) from public.challenge_option_stats where challenge_id = 962),
  array[6, 4], 'le recalcul complet retrouve les mêmes compteurs'
);
select is((public.get_stats() -> 'totals' ->> 'participations')::integer, 1,
  'les résultats globaux ne comptent que la set-list, aucun vote');

-- ---------------------------------------------------------------------------------------------
-- Procédures admin
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000f2", "aal": "aal2"}';
select is((select count(*)::integer from public.challenge_responses), 0,
  'un compte non admin ne voit aucun vote (RLS)');
select throws_ok(
  $$ select public.admin_exclude_response(1) $$,
  '42501', 'HUTE_FORBIDDEN', 'seul l''admin exclut un vote'
);
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000f1", "aal": "aal2"}';

select is(
  public.admin_exclude_response(
    (select max(id) from public.challenge_responses where challenge_id = 962), 'Rafale suspecte') ->> 'status',
  'excluded', 'l''admin exclut un vote'
);
select is((public.get_challenge_stats(962) -> 'totals' ->> 'participations')::integer, 9,
  'le vote exclu sort aussitôt du total, sous le seuil à nouveau');
select is((select count(*)::integer from public.admin_actions where action = 'response_exclude'), 1,
  'l''exclusion est journalisée');

select throws_ok(
  $$ select public.admin_save_challenge(null, 'Duel de demain', 'Qui avec Himra ?', now() + interval '2 days',
                                       now() + interval '3 days', 'tracks', 'guest_duel') $$,
  'P0001', 'HUTE_CHALLENGE_INVALID', 'DEF-19 : on ne crée plus de duel, seulement des questions (poll)'
);
-- Un brouillon de duel d'avant le moteur reste modifiable : créé ici en SQL direct.
reset role;
create temp table duel_id (id integer);
with d as (
  insert into public.challenges (title, description, kind, starts_at, ends_at)
  values ('Duel de demain', 'Qui avec Himra ?', 'guest_duel', now() + interval '2 days', now() + interval '3 days')
  returning id)
insert into duel_id select id from d;
grant select on duel_id to authenticated;
set local role authenticated;
select throws_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from duel_id),
         '[{"guestId": 7101}, {"guestId": 7102}, {"guestId": 7103}]'),
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'pas plus de deux guests pour un duel'
);
select throws_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from duel_id), '[{"trackId": 7201}]'),
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'un duel n''accepte pas de titre'
);
select throws_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from duel_id), '[{"guestId": 7101}, {"guestId": 7101}]'),
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'pas deux fois le même guest'
);
select is(
  jsonb_array_length(public.admin_set_challenge_options((select id from duel_id),
                     '[{"guestId": 7101}, {"guestId": 7103}]') -> 'options'),
  2, 'deux options enregistrées sur le brouillon'
);
select throws_ok(
  format('select public.admin_publish_challenge(%s)', (select id from duel_id)),
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'un guest retiré du catalogue bloque la publication'
);
select is(
  public.admin_save_challenge((select id from duel_id), 'Duel de demain', 'Qui avec Himra ?',
                              now() + interval '2 days', now() + interval '3 days') ->> 'kind',
  'guest_duel', 'un appel sans type (admin d''avant les votes) garde le type du défi'
);
select lives_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from duel_id), '[{"guestId": 7101}, {"guestId": 7102}]'),
  'options corrigées'
);
select is(public.admin_publish_challenge((select id from duel_id)) ->> 'state', 'scheduled',
  'le duel complet se publie');
select throws_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from duel_id), '[{"guestId": 7102}, {"guestId": 7101}]'),
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'les options d''un défi publié sont verrouillées'
);
select throws_ok(
  format('select public.admin_save_challenge(%s, %L, %L, %L::timestamptz, %L::timestamptz, %L, %L)',
         (select id from duel_id), 'Duel de demain', 'Qui avec Himra ?', now() + interval '2 days',
         now() + interval '3 days', 'tracks', 'entrance_song'),
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'le type d''un défi publié ne change plus'
);
select throws_ok(
  $$ select public.admin_cancel_challenge(962) $$,
  'P0001', 'HUTE_CHALLENGE_HAS_ENTRIES', 'un vote qui a reçu des participations ne s''annule pas'
);
select throws_ok(
  $$ select public.admin_save_challenge(null, 'Set-list à part', 'Consigne', null, null, 'tracks', 'setlist', 'autre') $$,
  'P0001', 'HUTE_CHALLENGE_INVALID', 'la série d''un défi setlist est imposée'
);
select is(
  (select count(*)::integer from public.admin_actions
   where action = 'challenge_options' and target_id = (select id from duel_id)::text),
  2, 'chaque enregistrement d''options est journalisé'
);
reset role;

select throws_ok(
  $$ update public.challenge_responses set option_id = option_id + 1 where challenge_id = 962 $$,
  'P0001', 'HUTE_RESPONSE_IMMUTABLE', 'un vote enregistré ne change pas d''option'
);

select * from finish();
rollback;
