-- Moteur de défis configurables, sprint 1 (ADR-017 à ADR-019) : configurations (choix unique,
-- multiple fixe, multiple borné), bornes et doublons, option d'un autre défi, défi clos, clés
-- identiques et différentes, compteurs dans la transaction, exclusion et recalcul, verrouillage
-- après publication, procédures admin, droits, isolation des set-lists.
begin;
create extension if not exists pgtap with schema extensions;
select plan(71);

delete from public.playlists;
insert into public.tracks (id, title, track_type) overriding system value values
  (7401, 'Mélancolie Un', 'solo'), (7402, 'Mélancolie Deux', 'solo'), (7403, 'Mélancolie Trois', 'solo'),
  (7404, 'Mélancolie Quatre', 'solo'), (7405, 'Mélancolie Cinq', 'solo')
  on conflict (id) do update set is_active = true;
insert into public.guests (id, artist_name, category, is_active) overriding system value values
  (7411, 'Guest Moteur Un', 'Rap', true), (7412, 'Guest Moteur Deux', 'Rap', true),
  (7413, 'Guest Moteur Trois', 'Zouglou', true), (7414, 'Guest Moteur Quatre', 'Rap', true),
  (7415, 'Guest Moteur Cinq', 'Rap', true), (7416, 'Guest Moteur Six', 'Rap', true),
  (7417, 'Guest Moteur Retiré', 'Rap', false);
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000e1', 'admin-moteur@exemple.ci'),
  ('00000000-0000-4000-8000-0000000000e2', 'curieux-moteur@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000e1');
create temp table ch (name text primary key, id integer);
grant select, insert on ch to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Schéma et contraintes
-- ---------------------------------------------------------------------------------------------
select has_table('public', 'challenge_response_items', 'la table des sélections existe');
select has_table('public', 'challenge_vote_totals', 'la table des totaux existe');
select col_is_null('public', 'challenge_responses', 'option_id', 'option_id devient facultatif (étendre)');
select throws_ok(
  $$ insert into public.challenges (title, description, kind) values ('Sans source', 'Q', 'poll') $$,
  '23514', null, 'une question sans source est refusée'
);
select throws_ok(
  $$ insert into public.challenges (title, description, kind, answer_source, min_selections, max_selections)
     values ('Bornes', 'Q', 'poll', 'tracks', 3, 2) $$,
  '23514', null, 'le maximum ne descend pas sous le minimum'
);
select throws_ok(
  $$ insert into public.challenges (title, description, kind, answer_source, min_selections, max_selections)
     values ('Zéro', 'Q', 'poll', 'tracks', 0, 2) $$,
  '23514', null, 'le minimum vaut au moins 1'
);
select throws_ok(
  $$ insert into public.challenges (title, description, answer_source) values ('Set-list', 'Q', 'tracks') $$,
  '23514', null, 'un défi setlist n''a ni source ni bornes'
);
insert into public.challenges (title, description, kind, answer_source) values ('Défaut', 'Q', 'poll', 'guests');
select is(
  (select min_selections || '/' || max_selections from public.challenges where title = 'Défaut' limit 1),
  '1/1', 'sans bornes, une question est un choix unique'
);

-- ---------------------------------------------------------------------------------------------
-- Procédures admin : les trois configurations
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e1", "aal": "aal2"}';

insert into ch select 'entree', (public.admin_save_challenge(null, 'Chanson d''entrée', 'Quelle chanson pour l''entrée ?',
  now() + interval '1 day', now() + interval '2 days', 'tracks', 'poll', 'entree', 'tracks', 1, 1) ->> 'id')::integer;
insert into ch select 'melancolie', (public.admin_save_challenge(null, 'Trois sons mélancoliques', 'Choisis trois sons',
  now() + interval '1 day', now() + interval '2 days', 'tracks', 'poll', 'melancolie', 'tracks', 3, 3) ->> 'id')::integer;
insert into ch select 'guests', (public.admin_save_challenge(null, 'Tes guests', 'Choisis les guests',
  now() + interval '1 day', now() + interval '2 days', 'tracks', 'poll', 'guests', 'guests', 1, 5) ->> 'id')::integer;

select is(
  (select kind || '/' || answer_source || '/' || min_selections || '/' || max_selections || '/' || series_key
   from public.challenges where id = (select id from ch where name = 'melancolie')),
  'poll/tracks/3/3/melancolie', 'choix multiple fixe : 3 titres exactement'
);
select is(
  (select answer_source || '/' || min_selections || '/' || max_selections
   from public.challenges where id = (select id from ch where name = 'guests')),
  'guests/1/5', 'choix multiple borné : de 1 à 5 guests'
);
select throws_ok(
  $$ select public.admin_save_challenge(null, 'Sans source', 'Q', null, null, 'tracks', 'poll') $$,
  'P0001', 'HUTE_CHALLENGE_INVALID', 'une question sans source est refusée par la procédure'
);
select throws_ok(
  $$ select public.admin_save_challenge(null, 'Bornes', 'Q', null, null, 'tracks', 'poll', null, 'tracks', 4, 2) $$,
  'P0001', 'HUTE_CHALLENGE_INVALID', 'maximum sous le minimum refusé par la procédure'
);
select throws_ok(
  $$ select public.admin_save_challenge(null, 'Entrée', 'Q', null, null, 'tracks', 'entrance_song') $$,
  'P0001', 'HUTE_CHALLENGE_INVALID', 'DEF-19 : plus de création de chanson d''entrée figée'
);

select lives_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from ch where name = 'entree'),
         '[{"trackId": 7403}, {"trackId": 7401}, {"trackId": 7402}]'),
  'options de la chanson d''entrée, dans l''ordre de l''admin'
);
select is(
  (select array_agg(track_id order by position) from public.challenge_options
   where challenge_id = (select id from ch where name = 'entree')),
  array[7403, 7401, 7402]::smallint[], 'l''ordre reçu donne la position (réordonnancement)'
);
select throws_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from ch where name = 'entree'),
         '[{"guestId": 7411}, {"guestId": 7412}]'),
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'une question sur les titres refuse les guests'
);
select lives_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from ch where name = 'melancolie'),
         '[{"trackId": 7401}, {"trackId": 7402}]'),
  'deux titres seulement pour une question à trois choix'
);
select throws_ok(
  format('select public.admin_publish_challenge(%s)', (select id from ch where name = 'melancolie')),
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'moins d''options que le maximum : publication refusée'
);
select lives_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from ch where name = 'melancolie'),
         '[{"trackId": 7401}, {"trackId": 7402}, {"trackId": 7403}, {"trackId": 7404}, {"trackId": 7405}]'),
  'cinq titres pour la question à trois choix'
);
select lives_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from ch where name = 'guests'),
         '[{"guestId": 7411}, {"guestId": 7412}, {"guestId": 7413}, {"guestId": 7414}, {"guestId": 7415}, {"guestId": 7417}]'),
  'six guests dont un retiré'
);
select throws_ok(
  format('select public.admin_publish_challenge(%s)', (select id from ch where name = 'guests')),
  'P0001', 'HUTE_CHALLENGE_OPTIONS_INVALID', 'un guest retiré bloque la publication'
);
select lives_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from ch where name = 'guests'),
         '[{"guestId": 7411}, {"guestId": 7412}, {"guestId": 7413}, {"guestId": 7414}, {"guestId": 7415}, {"guestId": 7416}]'),
  'six guests actifs'
);
select is(
  public.admin_save_challenge((select id from ch where name = 'guests'), 'Tes guests', 'Choisis les guests',
    now() + interval '1 day', now() + interval '2 days') ->> 'maxSelections',
  '5', 'un appel sans configuration (admin d''avant le moteur) garde les bornes'
);
select is(public.admin_publish_challenge((select id from ch where name = 'entree')) ->> 'state', 'scheduled',
  'choix unique publié');
select is(public.admin_publish_challenge((select id from ch where name = 'melancolie')) ->> 'state', 'scheduled',
  'choix multiple fixe publié');
select is(public.admin_publish_challenge((select id from ch where name = 'guests')) ->> 'state', 'scheduled',
  'choix multiple borné publié');

-- Verrouillage après publication
select throws_ok(
  format('select public.admin_save_challenge(%s, %L, %L, %L::timestamptz, %L::timestamptz, %L, %L, %L, %L, %s, %s)',
         (select id from ch where name = 'melancolie'), 'Trois sons mélancoliques', 'Choisis trois sons',
         now() + interval '1 day', now() + interval '2 days', 'tracks', 'poll', 'melancolie', 'tracks', 2, 3),
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'les bornes d''un défi publié sont figées'
);
select throws_ok(
  format('select public.admin_set_challenge_options(%s, %L)', (select id from ch where name = 'melancolie'),
         '[{"trackId": 7401}, {"trackId": 7402}, {"trackId": 7403}]'),
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'les options d''un défi publié sont verrouillées'
);
reset role;
select throws_ok(
  format('update public.challenges set max_selections = 4 where id = %s', (select id from ch where name = 'melancolie')),
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'même en SQL direct, la configuration publiée ne change pas'
);

-- Ouverture des trois questions (dates avancées en SQL direct : un défi programmé peut changer de dates).
update public.challenges set starts_at = now() - interval '1 hour'
where id in (select id from ch where name in ('entree', 'melancolie', 'guests'));

-- ---------------------------------------------------------------------------------------------
-- Lectures publiques (anon)
-- ---------------------------------------------------------------------------------------------
create temp table opt as
select c.name, o.position, o.id from ch c join public.challenge_options o on o.challenge_id = c.id;
grant select on opt to anon, service_role, authenticated;
set local role anon;
select is(
  (select e ->> 'selectionMode' || '/' || (e ->> 'minSelections') || '/' || (e ->> 'maxSelections')
   from jsonb_array_elements(public.get_challenges() -> 'active') as e
   where (e ->> 'id')::integer = (select id from ch where name = 'melancolie')),
  'multiple/3/3', 'get_challenges : règle de sélection de chaque question'
);
select is(
  public.get_challenge_options((select id from ch where name = 'entree')) ->> 'selectionMode',
  'single', 'options : choix unique'
);
select is(
  public.get_challenge_options((select id from ch where name = 'guests')) ->> 'title',
  'Tes guests', 'options : titre de la question, la page n''a besoin que de cet appel'
);
reset role;

-- ---------------------------------------------------------------------------------------------
-- Participations (service_role, comme le Worker)
-- ---------------------------------------------------------------------------------------------
set local role service_role;
select is(
  public.submit_challenge_response_v2((select id from ch where name = 'melancolie'),
    array[(select id from opt where name = 'melancolie' and position = 4),
          (select id from opt where name = 'melancolie' and position = 1),
          (select id from opt where name = 'melancolie' and position = 2)],
    'eeeeeeee-0000-4000-8000-000000000001'),
  jsonb_build_object('optionIds', jsonb_build_array(
      (select id from opt where name = 'melancolie' and position = 1),
      (select id from opt where name = 'melancolie' and position = 2),
      (select id from opt where name = 'melancolie' and position = 4)),
    'created', true),
  'trois choix enregistrés, renvoyés dans l''ordre des options'
);
select throws_ok(
  format('select public.submit_challenge_response_v2(%s, array[%s, %s], %L)', (select id from ch where name = 'melancolie'),
         (select id from opt where name = 'melancolie' and position = 1), (select id from opt where name = 'melancolie' and position = 2),
         'eeeeeeee-0000-4000-8000-000000000002'),
  'P0001', 'HUTE_SELECTION_COUNT', 'sous le minimum : refusé'
);
select throws_ok(
  format('select public.submit_challenge_response_v2(%s, array[%s, %s, %s, %s], %L)', (select id from ch where name = 'melancolie'),
         (select id from opt where name = 'melancolie' and position = 1), (select id from opt where name = 'melancolie' and position = 2),
         (select id from opt where name = 'melancolie' and position = 3), (select id from opt where name = 'melancolie' and position = 4),
         'eeeeeeee-0000-4000-8000-000000000003'),
  'P0001', 'HUTE_SELECTION_COUNT', 'au-dessus du maximum : refusé'
);
select throws_ok(
  format('select public.submit_challenge_response_v2(%s, array[%s, %s, %s], %L)', (select id from ch where name = 'melancolie'),
         (select id from opt where name = 'melancolie' and position = 1), (select id from opt where name = 'melancolie' and position = 1),
         (select id from opt where name = 'melancolie' and position = 2), 'eeeeeeee-0000-4000-8000-000000000004'),
  'P0001', 'HUTE_OPTION_INVALID', 'la même option deux fois : refusé'
);
select throws_ok(
  format('select public.submit_challenge_response_v2(%s, array[%s, %s, %s], %L)', (select id from ch where name = 'melancolie'),
         (select id from opt where name = 'melancolie' and position = 1), (select id from opt where name = 'melancolie' and position = 2),
         (select id from opt where name = 'entree' and position = 1), 'eeeeeeee-0000-4000-8000-000000000005'),
  'P0001', 'HUTE_OPTION_INVALID', 'une option d''un autre défi : refusé'
);
select throws_ok(
  format('select public.submit_challenge_response_v2(%s, array[%s, %s, 2147483000], %L)', (select id from ch where name = 'melancolie'),
         (select id from opt where name = 'melancolie' and position = 1), (select id from opt where name = 'melancolie' and position = 2),
         'eeeeeeee-0000-4000-8000-000000000006'),
  'P0001', 'HUTE_OPTION_INVALID', 'une option inexistante : refusé'
);
select throws_ok(
  format('select public.submit_challenge_response_v2(%s, array[]::integer[], %L)', (select id from ch where name = 'guests'),
         'eeeeeeee-0000-4000-8000-000000000007'),
  'P0001', 'HUTE_SELECTION_COUNT', 'aucune option : refusé'
);
select is(
  public.submit_challenge_response_v2((select id from ch where name = 'melancolie'),
    array[(select id from opt where name = 'melancolie' and position = 5)],
    'eeeeeeee-0000-4000-8000-000000000001') ->> 'created',
  'false', 'même clé : la participation enregistrée est renvoyée, rien n''est créé'
);
select is(
  public.submit_challenge_response_v2((select id from ch where name = 'melancolie'),
    array[(select id from opt where name = 'melancolie' and position = 1),
          (select id from opt where name = 'melancolie' and position = 3),
          (select id from opt where name = 'melancolie' and position = 5)],
    'eeeeeeee-0000-4000-8000-000000000008') ->> 'created',
  'true', 'une nouvelle clé : nouvelle participation du même fan'
);
select is(
  public.submit_challenge_response_v2((select id from ch where name = 'guests'),
    (select array_agg(id order by position) from opt where name = 'guests' and position <= 5),
    'eeeeeeee-0000-4000-8000-000000000009') ->> 'created',
  'true', 'cinq guests choisis (maximum)'
);
select is(
  public.submit_challenge_response(
    (select id from ch where name = 'entree'), (select id from opt where name = 'entree' and position = 2),
    'eeeeeeee-0000-4000-8000-000000000010'),
  jsonb_build_object('optionId', (select id from opt where name = 'entree' and position = 2), 'created', true),
  'contrat historique : une option, même réponse qu''avant'
);
select throws_ok(
  format('select public.submit_challenge_response(%s, %s, %L)', (select id from ch where name = 'melancolie'),
         (select id from opt where name = 'melancolie' and position = 1), 'eeeeeeee-0000-4000-8000-000000000011'),
  'P0001', 'HUTE_SELECTION_COUNT', 'contrat historique : les bornes s''appliquent aussi'
);
reset role;

select is(
  (select participations || '/' || selections from public.challenge_vote_totals
   where challenge_id = (select id from ch where name = 'melancolie')),
  '2/6', 'deux participations, six sélections : le total ne se déduit pas des options'
);
select is(
  (select responses from public.challenge_option_stats
   where option_id = (select id from opt where name = 'melancolie' and position = 1)),
  2, 'compteur de l''option à jour dès le vote'
);
select is(
  (select count(*)::integer from public.challenge_responses
   where challenge_id in (select id from ch) and not counted), 0, 'aucune participation n''attend pg_cron'
);
select is((select count(*)::integer from public.playlists), 0, 'aucune participation ne crée de set-list');
select is((select coalesce(sum(selections), 0)::integer from public.guest_stats where guest_id between 7411 and 7417), 0,
  'les statistiques des guests ne bougent pas');
select throws_ok(
  $$ update public.challenge_response_items set option_id = option_id where true $$,
  'P0001', 'HUTE_RESPONSE_IMMUTABLE', 'une sélection ne change pas'
);
select throws_ok(
  $$ delete from public.challenge_response_items where true $$,
  'P0001', 'HUTE_RESPONSE_IMMUTABLE', 'une sélection ne disparaît pas'
);
select throws_ok(
  format('insert into public.challenge_response_items (response_id, challenge_id, option_id) values (%s, %s, %s)',
    (select max(id) from public.challenge_responses where challenge_id = (select id from ch where name = 'melancolie')),
    (select id from ch where name = 'melancolie'), (select id from opt where name = 'entree' and position = 1)),
  '23503', null, 'une sélection ne vise jamais l''option d''un autre défi (clé composite)'
);

-- ---------------------------------------------------------------------------------------------
-- Seuil, exclusion, recalcul
-- ---------------------------------------------------------------------------------------------
select public.submit_challenge_response_v2((select id from ch where name = 'melancolie'),
  array[(select id from opt where name = 'melancolie' and position = 1),
        (select id from opt where name = 'melancolie' and position = 2),
        (select id from opt where name = 'melancolie' and position = 3)], gen_random_uuid())
from generate_series(1, 8);
select is(
  (public.get_challenge_stats((select id from ch where name = 'melancolie')) -> 'totals' ->> 'participations')::integer,
  10, 'au 10e vote, le total public est à jour sans refresh_stats'
);
select is(
  (select (e ->> 'percent')::numeric from jsonb_array_elements(
     public.get_challenge_stats((select id from ch where name = 'melancolie')) -> 'options') as e
   where (e ->> 'optionId')::integer = (select id from opt where name = 'melancolie' and position = 1)),
  100.0, 'DEF-18 : part des participations (10 sur 10 ont choisi ce titre)'
);
select ok(
  (select sum((e ->> 'percent')::numeric) from jsonb_array_elements(
     public.get_challenge_stats((select id from ch where name = 'melancolie')) -> 'options') as e) > 100,
  'en choix multiple, la somme des pourcentages dépasse 100'
);

create temp table before_full as
select array_agg(option_id || ':' || responses order by option_id) as s
from public.challenge_option_stats where challenge_id in (select id from ch);
select private.refresh_stats_full();
select is(
  (select array_agg(option_id || ':' || responses order by option_id)
   from public.challenge_option_stats where challenge_id in (select id from ch)),
  (select s from before_full), 'compteurs du vote = recalcul complet'
);

set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e2", "aal": "aal2"}';
select throws_ok(
  format('select public.admin_challenge_results(%s)', (select id from ch where name = 'melancolie')),
  '42501', 'HUTE_FORBIDDEN', 'seul l''admin lit les résultats détaillés'
);
select is((select count(*)::integer from public.challenge_response_items), 0, 'RLS : un non-admin ne lit aucune sélection');
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e1", "aal": "aal2"}';
select is(
  public.admin_exclude_response(
    (select r.id from public.challenge_responses r where r.idempotency_key = 'eeeeeeee-0000-4000-8000-000000000001'),
    'Test') ->> 'status',
  'excluded', 'l''admin exclut une participation à trois choix'
);
select is(
  public.admin_challenge_results((select id from ch where name = 'melancolie')) -> 'totals',
  jsonb_build_object('participations', 9, 'excluded', 1, 'selections', 27),
  'exclusion : participation et ses trois sélections retirées aussitôt'
);
select is(
  (select array_agg(option_id || ':' || responses order by option_id)
   from public.challenge_option_stats where challenge_id = (select id from ch where name = 'melancolie')),
  (select array_agg(id || ':' || case position when 1 then 9 when 2 then 8 when 3 then 9 when 4 then 0 else 1 end
                    order by id)
   from opt where name = 'melancolie'),
  'compteurs par option après exclusion'
);
select ok(
  jsonb_array_length(public.admin_challenge_timeline((select id from ch where name = 'melancolie'))) >= 1,
  'évolution par heure disponible pour l''admin'
);
select is(
  (select jsonb_array_length(e -> 'optionIds')
   from jsonb_array_elements(public.admin_list_responses((select id from ch where name = 'melancolie'))) as e
   where (e ->> 'status') = 'excluded'),
  3, 'la liste admin donne les choix de chaque participation'
);
select is(
  (select details -> 'optionIds' from public.admin_actions where action = 'response_exclude' order by id desc limit 1),
  jsonb_build_array((select id from opt where name = 'melancolie' and position = 1),
                    (select id from opt where name = 'melancolie' and position = 2),
                    (select id from opt where name = 'melancolie' and position = 4)),
  'l''exclusion est journalisée avec les choix'
);
reset role;

create temp table after_excl as
select array_agg(option_id || ':' || responses order by option_id) as s,
       (select participations || '/' || excluded || '/' || selections from public.challenge_vote_totals
        where challenge_id = (select id from ch where name = 'melancolie')) as t
from public.challenge_option_stats where challenge_id in (select id from ch) and responses > 0;
select private.refresh_stats_full();
-- Un compteur décrémenté à 0 reste en ligne, le recalcul l'omet : les lectures valent 0 dans les deux cas.
select is(
  (select array_agg(option_id || ':' || responses order by option_id)
   from public.challenge_option_stats where challenge_id in (select id from ch) and responses > 0),
  (select s from after_excl), 'après exclusion, le recalcul complet retrouve les mêmes compteurs'
);
select is(
  (select participations || '/' || excluded || '/' || selections from public.challenge_vote_totals
   where challenge_id = (select id from ch where name = 'melancolie')),
  (select t from after_excl), 'et les mêmes totaux'
);

-- ---------------------------------------------------------------------------------------------
-- Défi clos, droits
-- ---------------------------------------------------------------------------------------------
update public.challenges set ends_at = now() where id = (select id from ch where name = 'entree');
set local role service_role;
select throws_ok(
  format('select public.submit_challenge_response_v2(%s, array[%s], %L)', (select id from ch where name = 'entree'),
         (select id from opt where name = 'entree' and position = 1), 'eeeeeeee-0000-4000-8000-000000000020'),
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'aucune participation après la clôture'
);
select is(
  public.submit_challenge_response_v2((select id from ch where name = 'entree'),
    array[(select id from opt where name = 'entree' and position = 1)],
    'eeeeeeee-0000-4000-8000-000000000010') ->> 'created',
  'false', 'une répétition après la clôture renvoie la participation enregistrée'
);
reset role;
select ok(not has_function_privilege('anon', 'public.submit_challenge_response_v2(integer, integer[], uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.submit_challenge_response_v2(integer, integer[], uuid)', 'execute'),
  'seul le Worker (service_role) dépose une participation');
select ok(not has_table_privilege('anon', 'public.challenge_vote_totals', 'select')
          and not has_table_privilege('authenticated', 'public.challenge_response_items', 'insert'),
  'aucune lecture publique des totaux, aucune écriture directe des sélections');
select ok(
  (public.get_challenge_stats((select id from ch where name = 'melancolie'))::text
   || public.get_challenges()::text) !~ 'idempotency|eeeeeeee',
  'aucune clé d''idempotence dans les lectures publiques'
);

select * from finish();
rollback;
