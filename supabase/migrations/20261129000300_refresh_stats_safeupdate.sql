-- Correctif : exclure ou rétablir une set-list depuis l'écran admin échouait sur Supabase hébergé
-- (« L'opération a échoué », constaté en préproduction le 29/11).
--
-- Cause : les requêtes de l'API (PostgREST) chargent l'extension pg-safeupdate, qui refuse tout
-- DELETE ou UPDATE sans WHERE, y compris dans une fonction SECURITY DEFINER. Or le recalcul complet,
-- appelé par admin_set_playlist_status et admin_refresh_stats_full, vidait les tables de
-- statistiques par « delete from ... ; ». La tâche planifiée et la console SQL ne chargent pas
-- l'extension : le défaut n'apparaissait que depuis l'écran admin.
--
-- Même fonction, avec « where true ». Le test 080 interdit désormais tout DELETE ou UPDATE sans WHERE
-- dans les fonctions de public et private ; le test 090 rejoue l'exclusion avec safeupdate chargé.

create or replace function private.refresh_stats_full()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Attend la fin d'un passage incrémental en cours plutôt que de l'abandonner.
  perform pg_advisory_xact_lock(42);

  -- « where true » : pg-safeupdate (requêtes de l'API) refuse un DELETE sans WHERE.
  delete from public.track_stats where true;
  delete from public.guest_stats where true;

  insert into public.track_stats (track_id, selections, first_positions)
  select x.track_id, count(*), count(*) filter (where x.position = 1)
  from public.playlists pl,
       unnest(pl.track_ids) with ordinality as x(track_id, position)
  where pl.status = 'valid'
  group by x.track_id;

  insert into public.guest_stats (guest_id, selections)
  select x.guest_id, count(*)
  from public.playlists pl,
       unnest(pl.guest_ids) as x(guest_id)
  where pl.status = 'valid'
  group by x.guest_id;

  update public.playlists set counted = (status = 'valid') where counted is distinct from (status = 'valid');

  perform private.build_stats_snapshot();
end;
$$;
