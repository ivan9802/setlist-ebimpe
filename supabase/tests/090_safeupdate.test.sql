-- Sur Supabase, les requêtes de l'API chargent pg-safeupdate, qui refuse tout DELETE ou UPDATE sans
-- WHERE, même dans une fonction SECURITY DEFINER. Ce test charge l'extension quand elle est
-- disponible (image Supabase de la CI) et rejoue les procédures admin comme l'écran les appelle.
-- Sans l'extension (base de test locale), il est sauté. Régression du 29/11 : exclusion impossible.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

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

select * from finish();
rollback;
