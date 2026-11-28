-- Sprint 1, 0004 : administration (architecture §5.4, RG-MOD-*, RG-CAT-04, plan §3 tâche 3.7).
-- Pas d'interface d'administration au lancement (D-6, D-7) : l'admin agit en SQL, depuis l'éditeur
-- Supabase (connexion directe), ou plus tard par l'API avec un JWT aal2. La vraie barrière est RLS.

-- Autorisation admin.
-- * Appel par l'API (rôle anon, authenticated ou service_role) : compte listé dans admin_users ET
--   session aal2 (TOTP), comme le prévoit l'architecture §5.4.1.
-- * Connexion SQL directe (éditeur Supabase, rôle postgres) : autorisée, elle exige déjà le mot de
--   passe de la base.
-- Le réglage `role` (fixé par PostgREST par SET ROLE) reste lisible dans une fonction SECURITY
-- DEFINER, contrairement à current_user : c'est lui qui dit qui appelle.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce(nullif(current_setting('role', true), ''), 'none') in ('anon', 'authenticated', 'service_role')
      then coalesce(current_setting('role', true) = 'authenticated'
                    and (auth.jwt() ->> 'aal') = 'aal2'
                    and exists (select 1 from public.admin_users a where a.user_id = auth.uid()), false)
    else true
  end
$$;

revoke all on function public.is_admin() from public, anon, authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Politiques RLS (§5.4.3). anon n'a aucune politique ni aucun droit de table.
-- ---------------------------------------------------------------------------------------------

create policy projects_admin_select on public.projects for select to authenticated using (public.is_admin());
create policy projects_admin_insert on public.projects for insert to authenticated with check (public.is_admin());
create policy projects_admin_update on public.projects for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy projects_admin_delete on public.projects for delete to authenticated using (public.is_admin());

create policy tracks_admin_select on public.tracks for select to authenticated using (public.is_admin());
create policy tracks_admin_insert on public.tracks for insert to authenticated with check (public.is_admin());
create policy tracks_admin_update on public.tracks for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy tracks_admin_delete on public.tracks for delete to authenticated using (public.is_admin());

create policy guests_admin_select on public.guests for select to authenticated using (public.is_admin());
create policy guests_admin_insert on public.guests for insert to authenticated with check (public.is_admin());
create policy guests_admin_update on public.guests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy guests_admin_delete on public.guests for delete to authenticated using (public.is_admin());

create policy campaign_admin_select on public.campaign_settings for select to authenticated using (public.is_admin());
create policy campaign_admin_update on public.campaign_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Lecture seule : le statut ne change que par admin_set_playlist_status.
create policy playlists_admin_select on public.playlists for select to authenticated using (public.is_admin());

create policy track_stats_admin_select on public.track_stats for select to authenticated using (public.is_admin());
create policy guest_stats_admin_select on public.guest_stats for select to authenticated using (public.is_admin());
create policy stats_snapshot_admin_select on public.stats_snapshot for select to authenticated using (public.is_admin());
create policy share_counters_admin_select on public.share_counters for select to authenticated using (public.is_admin());

create policy blocked_terms_admin_select on public.blocked_terms for select to authenticated using (public.is_admin());
create policy blocked_terms_admin_insert on public.blocked_terms for insert to authenticated with check (public.is_admin());
create policy blocked_terms_admin_delete on public.blocked_terms for delete to authenticated using (public.is_admin());

create policy admin_actions_admin_select on public.admin_actions for select to authenticated using (public.is_admin());

create policy admin_users_own_select on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- RG-CAT-04 : un morceau ou un guest déjà choisi ne se supprime pas, il se désactive.
-- ---------------------------------------------------------------------------------------------

create or replace function private.prevent_referenced_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'tracks' then
    if exists (select 1 from public.playlists where old.id = any (track_ids)) then
      raise exception 'HUTE_ITEM_REFERENCED' using errcode = 'P0001',
        detail = jsonb_build_object('table', 'tracks', 'id', old.id)::text;
    end if;
  elsif tg_table_name = 'guests' then
    if exists (select 1 from public.playlists where old.id = any (guest_ids)) then
      raise exception 'HUTE_ITEM_REFERENCED' using errcode = 'P0001',
        detail = jsonb_build_object('table', 'guests', 'id', old.id)::text;
    end if;
  end if;
  return old;
end;
$$;

create trigger tracks_prevent_referenced_delete before delete on public.tracks
  for each row execute function private.prevent_referenced_delete();
create trigger guests_prevent_referenced_delete before delete on public.guests
  for each row execute function private.prevent_referenced_delete();

-- RG-VAL-06 : une participation validée ne change jamais, seul son statut peut changer.
create or replace function private.playlists_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.public_code, new.nickname, new.track_ids, new.guest_ids, new.idempotency_key,
      new.notice_version, new.compose_duration_s, new.created_at)
     is distinct from
     (old.public_code, old.nickname, old.track_ids, old.guest_ids, old.idempotency_key,
      old.notice_version, old.compose_duration_s, old.created_at) then
    raise exception 'HUTE_PLAYLIST_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger playlists_guard_update before update on public.playlists
  for each row execute function private.playlists_guard_update();

-- ---------------------------------------------------------------------------------------------
-- Procédures de l'administrateur
-- ---------------------------------------------------------------------------------------------

create or replace function private.require_admin()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'HUTE_FORBIDDEN' using errcode = '42501';
  end if;
end;
$$;

-- Exclusion ou rétablissement d'une participation (RG-MOD-01 à 03, UC-16), journalisé et suivi
-- d'un recalcul complet. Renvoie { code, status }.
create or replace function public.admin_set_playlist_status(
  p_code text,
  p_status text,
  p_reason text default null,
  p_comment text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_previous text;
begin
  perform private.require_admin();

  if p_status not in ('valid', 'excluded') then
    raise exception 'HUTE_STATUS_INVALID' using errcode = 'P0001';
  end if;
  if p_status = 'excluded' and (p_reason is null or p_reason not in
      ('insulting', 'impersonation', 'automated', 'author_request', 'other')) then
    raise exception 'HUTE_REASON_INVALID' using errcode = 'P0001';
  end if;

  select id, status into v_id, v_previous from public.playlists where public_code = p_code for update;
  if not found then
    raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_status = 'excluded' then
    update public.playlists
    set status = 'excluded', excluded_reason = p_reason, excluded_comment = nullif(btrim(p_comment), ''),
        excluded_at = now()
    where id = v_id;
  else
    update public.playlists
    set status = 'valid', excluded_reason = null, excluded_comment = null, excluded_at = null
    where id = v_id;
  end if;

  insert into public.admin_actions (admin_id, action, target_table, target_id, details)
  values (
    auth.uid(),
    case when p_status = 'excluded' then 'playlist_exclude' else 'playlist_restore' end,
    'playlists',
    p_code,
    jsonb_build_object('from', v_previous, 'to', p_status, 'reason', p_reason,
                       'comment', nullif(btrim(p_comment), ''))
  );

  perform private.refresh_stats_full();
  return jsonb_build_object('code', p_code, 'status', p_status);
end;
$$;

create or replace function public.admin_refresh_stats_full()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  perform private.refresh_stats_full();
  insert into public.admin_actions (admin_id, action, target_table)
  values (auth.uid(), 'stats_refresh_full', 'stats_snapshot');
end;
$$;

-- Export paginé (par id croissant), transformé en CSV côté admin. Aucune donnée personnelle autre
-- que le pseudo (CA-NF-06).
create or replace function public.admin_export_playlists(p_after_id bigint default 0, p_limit integer default 1000)
returns table (
  id bigint,
  public_code text,
  nickname text,
  track_ids smallint[],
  guest_ids smallint[],
  status text,
  excluded_reason text,
  compose_duration_s smallint,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
    select pl.id, pl.public_code::text, pl.nickname::text, pl.track_ids, pl.guest_ids, pl.status,
           pl.excluded_reason, pl.compose_duration_s, pl.created_at
    from public.playlists pl
    where pl.id > coalesce(p_after_id, 0)
    order by pl.id
    limit least(greatest(coalesce(p_limit, 1000), 1), 5000);
end;
$$;

revoke all on function private.prevent_referenced_delete() from public;
revoke all on function private.playlists_guard_update() from public;
revoke all on function private.require_admin() from public;
revoke all on function public.admin_set_playlist_status(text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_refresh_stats_full() from public, anon, authenticated, service_role;
revoke all on function public.admin_export_playlists(bigint, integer) from public, anon, authenticated, service_role;

-- authenticated peut appeler ; chaque procédure vérifie is_admin() elle-même.
grant execute on function public.admin_set_playlist_status(text, text, text, text) to authenticated;
grant execute on function public.admin_refresh_stats_full() to authenticated;
grant execute on function public.admin_export_playlists(bigint, integer) to authenticated;
