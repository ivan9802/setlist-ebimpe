-- Défis de vote, sprint 3 : admin_list_responses (admin seul, pas de donnée personnelle, ordre).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into public.guests (id, artist_name, is_active) overriding system value values
  (7111, 'Artiste Liste Un', true), (7112, 'Artiste Liste Deux', true)
  on conflict (id) do update set is_active = true;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000e1', 'admin-liste@exemple.ci'),
  ('00000000-0000-4000-8000-0000000000e2', 'curieux-liste@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000e1');

insert into public.challenges (id, title, description, kind, series_key, starts_at, ends_at)
  overriding system value values
  (971, 'Duel listé', 'Qui ?', 'guest_duel', 'liste', now() - interval '1 hour', now() + interval '1 hour');
insert into public.challenges (id, title, description, state, starts_at, ends_at)
  overriding system value values
  (972, 'Set-list listée', 'Compose', 'draft', now() + interval '5 days', now() + interval '6 days');
insert into public.challenge_options (challenge_id, position, guest_id) values (971, 1, 7111), (971, 2, 7112);
update public.challenges set state = 'scheduled' where id = 971;
insert into public.challenge_responses (challenge_id, option_id, idempotency_key)
select 971, o.id, gen_random_uuid() from public.challenge_options o where o.challenge_id = 971;

select ok(not has_function_privilege('anon', 'public.admin_list_responses(integer)', 'execute'),
  'anon ne liste pas les votes');

set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e2", "aal": "aal2"}';
select throws_ok($$ select public.admin_list_responses(971) $$, '42501', 'HUTE_FORBIDDEN',
  'un compte non admin ne liste pas les votes');

set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e1", "aal": "aal2"}';
select is(jsonb_array_length(public.admin_list_responses(971)), 2, 'l''admin voit les 2 votes');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.admin_list_responses(971) -> 0) k),
  array['createdAt', 'id', 'optionId', 'optionIds', 'status'],
  'ni clé d''idempotence ni donnée personnelle'
);
select ok(
  (public.admin_list_responses(971) -> 0 ->> 'id')::bigint > (public.admin_list_responses(971) -> 1 ->> 'id')::bigint,
  'les plus récents d''abord'
);
select throws_ok($$ select public.admin_list_responses(972) $$, 'P0001', 'HUTE_NOT_FOUND',
  'un défi de set-list n''a pas de votes à lister');
select throws_ok($$ select public.admin_list_responses(32000) $$, 'P0001', 'HUTE_NOT_FOUND',
  'défi inconnu');
select is(
  public.admin_exclude_response((public.admin_list_responses(971) -> 0 ->> 'id')::bigint) ->> 'status',
  'excluded', 'une participation listée peut être exclue'
);

select * from finish();
rollback;
