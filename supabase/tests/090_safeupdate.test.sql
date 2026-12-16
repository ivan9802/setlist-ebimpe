-- Sur Supabase, les requêtes de l'API chargent pg-safeupdate, qui refuse tout DELETE ou UPDATE sans
-- WHERE, même dans une fonction SECURITY DEFINER. Ce test charge l'extension quand elle est
-- disponible (image Supabase de la CI) et rejoue les procédures admin comme l'écran les appelle.
-- Sans l'extension (base de test locale), il est sauté. Régression du 29/11 : exclusion impossible.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create temporary table safeupdate_state (loaded boolean);
do $$
begin
  execute 'load ''safeupdate''';
  insert into safeupdate_state values (true);
exception when others then
  insert into safeupdate_state values (false);
end;
$$;
grant select on safeupdate_state to authenticated;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000e1', 'admin-safeupdate@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000e1');
insert into public.tracks (id, title, track_type) overriding system value values (4101, 'Titre safeupdate', 'solo');
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version)
values ('SAFE000001', 'Fan', '{4101}', 'abababab-0000-4000-8000-000000000001', '1.0');
-- Défis (sprint 1 à 3) : un défi en cours avec une set-list, un brouillon daté à publier puis annuler.
insert into public.challenges (id, title, description, state, starts_at, ends_at) overriding system value values
  (951, 'Défi safeupdate', 'Consigne', 'scheduled', now() - interval '1 hour', now() + interval '23 hours'),
  (952, 'Brouillon safeupdate', 'Consigne', 'draft', now() + interval '3 days', now() + interval '4 days');
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version, challenge_id)
values ('SAFE000002', 'Fan du défi', '{4101}', 'abababab-0000-4000-8000-000000000002', '1.0', 951);

set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e1", "aal": "aal2"}';

select case when (select loaded from safeupdate_state) then collect_tap(
  throws_ok($$ delete from public.blocked_terms $$, '21000', null, 'safeupdate actif : un DELETE sans WHERE est refusé'),
  lives_ok(
    $$ select public.admin_set_playlist_status('SAFE000001', 'excluded', 'other', null) $$,
    'exclure une set-list depuis l''API'
  ),
  lives_ok($$ select public.admin_set_playlist_status('SAFE000001', 'valid') $$, 'la rétablir'),
  lives_ok($$ select public.admin_refresh_stats_full() $$, 'recalcul complet depuis l''API')
) else skip('pg-safeupdate indisponible sur cette base (il l''est sur l''image Supabase de la CI)', 4) end;

-- Fonctions des défis, une par une (l'ordre compte : publier avant d'annuler).
select case when (select loaded from safeupdate_state) then lives_ok(
  $$ select public.admin_save_challenge(951, 'Défi safeupdate corrigé', 'Consigne',
       (select starts_at from public.challenges where id = 951),
       (select ends_at from public.challenges where id = 951)) $$,
  'défis : corriger le titre d''un défi en cours depuis l''API'
) else skip('pg-safeupdate indisponible', 1) end;
select case when (select loaded from safeupdate_state) then lives_ok(
  $$ select public.admin_publish_challenge(952) $$, 'défis : publier depuis l''API'
) else skip('pg-safeupdate indisponible', 1) end;
select case when (select loaded from safeupdate_state) then lives_ok(
  $$ select public.admin_cancel_challenge(952) $$, 'défis : annuler depuis l''API'
) else skip('pg-safeupdate indisponible', 1) end;
select case when (select loaded from safeupdate_state) then lives_ok(
  $$ select public.admin_close_challenge(951) $$, 'défis : clôturer depuis l''API'
) else skip('pg-safeupdate indisponible', 1) end;
select case when (select loaded from safeupdate_state) then lives_ok(
  $$ select public.admin_set_playlist_status('SAFE000002', 'excluded', 'other', null) $$,
  'défis : exclure une set-list de défi (recalcul des tables des défis) depuis l''API'
) else skip('pg-safeupdate indisponible', 1) end;
select case when (select loaded from safeupdate_state) then lives_ok(
  $$ select public.admin_list_challenges() $$, 'défis : lister depuis l''API'
) else skip('pg-safeupdate indisponible', 1) end;

select * from finish();
rollback;
