-- Sprint 1, 0005 : journal des modifications admin (architecture §5.3, RG-MOD-02).
-- Chaque écriture sur le catalogue, les guests, la campagne et les termes interdits est inscrite
-- dans admin_actions, qu'elle vienne de l'API (admin_id renseigné) ou de l'éditeur SQL (admin_id
-- vide, origine « sql »). Les participations sont journalisées par admin_set_playlist_status.

create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_target text;
  v_details jsonb;
begin
  v_target := coalesce(v_row ->> 'id', v_row ->> 'term');
  v_details := case tg_op
    when 'INSERT' then jsonb_build_object('new', to_jsonb(new))
    when 'DELETE' then jsonb_build_object('old', to_jsonb(old))
    else (
      select jsonb_build_object('changes', coalesce(jsonb_object_agg(n.key, jsonb_build_array(o.value, n.value)), '{}'::jsonb))
      from jsonb_each(to_jsonb(new)) as n
      join jsonb_each(to_jsonb(old)) as o on o.key = n.key
      where n.value is distinct from o.value and n.key not in ('updated_at', 'title_search')
    )
  end;
  v_details := v_details || jsonb_build_object(
    'origin',
    case when coalesce(nullif(current_setting('role', true), ''), 'none') in ('anon', 'authenticated', 'service_role')
      then 'api' else 'sql' end
  );

  insert into public.admin_actions (admin_id, action, target_table, target_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name, v_target, v_details);
  return null;
end;
$$;

revoke all on function private.audit_row() from public;

create trigger projects_audit after insert or update or delete on public.projects
  for each row execute function private.audit_row();
create trigger tracks_audit after insert or update or delete on public.tracks
  for each row execute function private.audit_row();
create trigger guests_audit after insert or update or delete on public.guests
  for each row execute function private.audit_row();
create trigger campaign_settings_audit after insert or update or delete on public.campaign_settings
  for each row execute function private.audit_row();
create trigger blocked_terms_audit after insert or update or delete on public.blocked_terms
  for each row execute function private.audit_row();
