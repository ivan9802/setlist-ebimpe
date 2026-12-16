-- Défis de vote, sprint 3 (ADR-014, ADR-016, docs/api/defis-votes.md §3) : liste des participations
-- d'un vote pour l'écran admin et l'export. Migration additive : rien n'est modifié.
-- Aucune donnée personnelle : identifiant, option, statut, date. Ni clé d'idempotence ni adresse.

create or replace function public.admin_list_responses(p_id integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if not exists (select 1 from public.challenges where id = p_id and kind <> 'setlist') then
    raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
  end if;
  -- shortcut: tout le défi en une réponse ; au-delà de ~100 000 votes, paginer par id.
  return coalesce(
    (select jsonb_agg(jsonb_build_object(
              'id', r.id,
              'optionId', r.option_id,
              'status', r.status,
              'createdAt', r.created_at)
            order by r.id desc)
     from public.challenge_responses r
     where r.challenge_id = p_id),
    '[]'::jsonb);
end;
$$;

revoke all on function public.admin_list_responses(integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_responses(integer) to authenticated;
