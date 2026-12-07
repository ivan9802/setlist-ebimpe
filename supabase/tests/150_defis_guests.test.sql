-- Sprint G3 : des défis sur les guests. Colonne focus (admin, public), guests dans les résultats
-- d'un défi égaux au calcul direct, seuil de 10, exclusion corrigée au recalcul, droits.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

delete from public.playlists;
insert into public.tracks (id, title, track_type) overriding system value values
  (7001, 'Titre G3 un', 'solo'), (7002, 'Titre G3 deux', 'solo')
  on conflict (id) do update set is_active = true;
insert into public.guests (id, artist_name) overriding system value values
  (701, 'Zoé du défi'), (702, 'Alpha du défi'), (703, 'Élan du défi'), (704, 'Jamais choisi')
  on conflict (id) do update set is_active = true;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000f1', 'admin-g3@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000f1');

insert into public.challenges (id, title, description, state, starts_at, ends_at, focus) overriding system value values
  (951, 'Un seul guest, lequel ?', 'Consigne', 'scheduled', now() - interval '1 hour', now() + interval '23 hours', 'guests'),
  (952, 'Défi d''hier', 'Consigne', 'scheduled', now() - interval '2 days', now() - interval '1 day', 'tracks');
insert into public.challenges (id, title, description, state) overriding system value values
  (953, 'Brouillon G3', 'Consigne', 'draft');

-- ---------------------------------------------------------------------------------------------
-- Colonne focus
-- ---------------------------------------------------------------------------------------------
select has_column('public', 'challenges', 'focus', 'challenges.focus existe');
select col_default_is('public', 'challenges', 'focus', 'tracks', 'par défaut, un défi porte sur les titres');
select is((select focus from public.challenges where id = 953), 'tracks', 'brouillon sans sujet : tracks');
select throws_ok(
  $$ update public.challenges set focus = 'autre' where id = 953 $$,
  '23514', null, 'focus : seulement tracks ou guests'
);

-- ---------------------------------------------------------------------------------------------
-- Participations : 11 pour le défi guests, 2 pour celui d'hier
-- ---------------------------------------------------------------------------------------------
-- Défi 951 : Zoé dans les 11, Alpha dans 5, Élan dans 5 (égalité : Alpha avant Élan, par nom).
insert into public.playlists (public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version, challenge_id)
select 'GSTA' || lpad(i::text, 6, '0'), 'Ultra ' || i, '{7001,7002}',
       case when i <= 5 then '{701,702}'::smallint[]
            when i <= 10 then '{701,703}'::smallint[]
            else '{701}'::smallint[] end,
       ('dddddddd-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '1.0', 951
from generate_series(1, 11) as i;
insert into public.playlists (public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version, challenge_id)
values ('GSTB000001', 'Hier 1', '{7001}', '{702}', 'dddddddd-0000-4000-8000-100000000001', '1.0', 952),
       ('GSTB000002', 'Hier 2', '{7002}', '{}', 'dddddddd-0000-4000-8000-100000000002', '1.0', 952);

select private.refresh_stats();

create function pg_temp.direct_guests(p_id int) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('guestId', g.id, 'selections', c.n) order by c.n desc,
                   lower(private.immutable_unaccent(g.artist_name)), g.id)
  from (select x.guest_id, count(*)::int as n
        from public.playlists pl, unnest(pl.guest_ids) as x(guest_id)
        where pl.challenge_id = p_id and pl.status = 'valid'
        group by x.guest_id) c
  join public.guests g on g.id = c.guest_id
$$;
create function pg_temp.payload_guests(p_payload jsonb) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('guestId', (e ->> 'guestId')::int, 'selections', (e ->> 'selections')::int)
                   order by n)
  from jsonb_array_elements(p_payload -> 'guests') with ordinality as x(e, n)
$$;

select is(
  pg_temp.payload_guests(public.get_challenge_stats(951)), pg_temp.direct_guests(951),
  'guests du défi : égaux au calcul direct, ordre compris'
);
select is(
  (select array_agg((e ->> 'guestId')::int order by n)
   from jsonb_array_elements(public.get_challenge_stats(951) -> 'guests') with ordinality as x(e, n)),
  array[701, 702, 703],
  'tri : sélections, puis nom sans accent (Alpha avant Élan à égalité)'
);
select is(
  (select e ->> 'percent' from jsonb_array_elements(public.get_challenge_stats(951) -> 'guests') e
   where (e ->> 'guestId')::int = 701),
  '100.0', 'part : 11 set-lists sur 11'
);
select is(
  (select (e ->> 'percent')::numeric from jsonb_array_elements(public.get_challenge_stats(951) -> 'guests') e
   where (e ->> 'guestId')::int = 702),
  round(5 * 100.0 / 11, 1), 'part arrondie au dixième'
);
select is(
  (select count(*)::int from jsonb_array_elements(public.get_challenge_stats(951) -> 'guests') e
   where (e ->> 'guestId')::int = 704),
  0, 'un guest jamais choisi n''apparaît pas'
);
select is(public.get_challenge_stats(952) -> 'guests', 'null'::jsonb, 'sous 10 participations : guests à null');
select ok(public.get_challenge_stats(951) ? 'ranking', 'le classement des titres reste là');

-- ---------------------------------------------------------------------------------------------
-- Exclusion : corrigée au recalcul complet
-- ---------------------------------------------------------------------------------------------
update public.playlists
set status = 'excluded', excluded_reason = 'other', excluded_at = now()
where public_code = 'GSTA000010';
select private.refresh_stats_full();
select is(
  pg_temp.payload_guests(public.get_challenge_stats(951)), pg_temp.direct_guests(951),
  'exclusion : guests égaux au calcul direct après recalcul'
);
select is(
  (select (e ->> 'selections')::int from jsonb_array_elements(public.get_challenge_stats(951) -> 'guests') e
   where (e ->> 'guestId')::int = 703),
  4, 'exclusion : la set-list exclue ne compte plus pour Élan'
);
update public.playlists
set status = 'excluded', excluded_reason = 'other', excluded_at = now()
where public_code = 'GSTA000011';
select private.refresh_stats_full();
select is(public.get_challenge_stats(951) -> 'guests', 'null'::jsonb, 'retombé sous 10 : guests masqués');

-- ---------------------------------------------------------------------------------------------
-- Lectures publiques
-- ---------------------------------------------------------------------------------------------
set local role anon;
select is(
  (public.get_challenges() -> 'current' ->> 'focus'), 'guests',
  'get_challenges : le défi en cours dit qu''il porte sur les guests'
);
select is(
  (select h ->> 'focus' from jsonb_array_elements(public.get_challenges() -> 'history') h
   where (h ->> 'id')::int = 952),
  'tracks', 'get_challenges : historique avec focus'
);
select ok(public.get_challenge_stats(951) ? 'guests', 'anon lit les guests d''un défi');
select throws_ok(
  $$ select public.admin_save_challenge(null, 'Intrus', 'Consigne', null, null, 'guests') $$,
  '42501', null, 'anon : création refusée'
);
reset role;

-- ---------------------------------------------------------------------------------------------
-- Admin (session aal2)
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000f1", "aal": "aal2"}';

select is(
  (public.admin_save_challenge(null, 'Ton featuring de clôture', 'Le guest qui ferme la soirée.',
     null, null, 'guests')) ->> 'focus',
  'guests', 'création : un défi sur les guests'
);
select is(
  (public.admin_save_challenge(null, 'Défi classique', 'Cinq titres.', null, null)) ->> 'focus',
  'tracks', 'appel à 5 arguments (ancien client) : un défi sur les titres'
);
select throws_ok(
  $$ select public.admin_save_challenge(null, 'Défi bizarre', 'Consigne', null, null, 'public') $$,
  'P0001', 'HUTE_CHALLENGE_INVALID', 'sujet inconnu : refusé'
);
select is(
  (public.admin_save_challenge(953, 'Brouillon G3', 'Consigne', null, null, 'guests')) ->> 'focus',
  'guests', 'brouillon : le sujet se modifie'
);
select throws_ok(
  $$ select public.admin_save_challenge(951, 'Un seul guest, lequel ?', 'Consigne',
       (select starts_at from public.challenges where id = 951),
       (select ends_at from public.challenges where id = 951), 'tracks') $$,
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'défi en cours : le sujet est figé'
);
select is(
  (public.admin_save_challenge(951, 'Un seul guest, lequel ?', 'Consigne corrigée',
     (select starts_at from public.challenges where id = 951),
     (select ends_at from public.challenges where id = 951), 'guests')) ->> 'description',
  'Consigne corrigée', 'défi en cours : la consigne se corrige si le sujet ne change pas'
);
reset role;

select * from finish();
rollback;
