-- Défis quotidiens, sprint 1 : procédures de l'administrateur (ADR-010, contrats-defis.md §4).
-- Chacune vérifie require_admin() (compte admin + session aal2) puis écrit dans challenges ; le
-- déclencheur audit_row journalise chaque écriture dans admin_actions (RG-MOD-02).
--
-- Règles de modification :
-- * brouillon, ou défi programmé pas encore ouvert : tout se modifie ;
-- * défi actif : titre et consigne seulement (correction d'une faute), les dates sont figées ;
--   pour l'arrêter avant l'heure, on le clôture ;
-- * défi terminé ou annulé : plus rien ne change.

-- Défi au format AdminChallenge (shared/admin-contracts.ts).
create or replace function private.challenge_admin_json(p_challenge public.challenges)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_challenge.id,
    'title', p_challenge.title,
    'description', p_challenge.description,
    'state', p_challenge.state,
    'status', private.challenge_status(p_challenge),
    'startsAt', p_challenge.starts_at,
    'endsAt', p_challenge.ends_at,
    'createdAt', p_challenge.created_at,
    'participations', (
      select jsonb_build_object(
        'valid', count(*) filter (where pl.status = 'valid'),
        'excluded', count(*) filter (where pl.status = 'excluded')
      )
      from public.playlists pl
      where pl.challenge_id = p_challenge.id
    )
  )
$$;

-- Saisie : longueurs après nettoyage des espaces, fin après le début. Les dates ne sont exigées
-- que pour un défi publié. Même règle que challengeInputIssues (shared/challenges.ts).
create or replace function private.challenge_check_input(
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_for_publish boolean
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_field text;
begin
  if p_title is null or char_length(btrim(p_title)) not between 3 and 80 then
    v_field := 'title';
  elsif p_description is null or char_length(btrim(p_description)) not between 1 and 400 then
    v_field := 'description';
  elsif p_for_publish and p_starts_at is null then
    v_field := 'startsAt';
  elsif p_for_publish and p_ends_at is null then
    v_field := 'endsAt';
  elsif p_starts_at is not null and p_ends_at is not null and p_ends_at <= p_starts_at then
    v_field := 'endsAt';
  end if;
  if v_field is not null then
    raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', v_field)::text;
  end if;
end;
$$;

-- Liste complète, la plus récente d'abord (brouillons sans date classés par création).
create or replace function public.admin_list_challenges()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(private.challenge_admin_json(c)
                     order by coalesce(c.starts_at, c.created_at) desc, c.id desc)
    from public.challenges c
  ), '[]'::jsonb);
end;
$$;

-- Création (p_id null, brouillon) ou modification. Un défi programmé reste programmé : ses
-- nouvelles dates sont soumises à la contrainte de non-chevauchement.
create or replace function public.admin_save_challenge(
  p_id integer,
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.challenges;
  v_status text;
begin
  perform private.require_admin();

  if p_id is null then
    perform private.challenge_check_input(p_title, p_description, p_starts_at, p_ends_at, false);
    insert into public.challenges (title, description, starts_at, ends_at)
    values (btrim(p_title), btrim(p_description), p_starts_at, p_ends_at)
    returning * into v_row;
    return private.challenge_admin_json(v_row);
  end if;

  select * into v_row from public.challenges where id = p_id for update;
  if not found then
    raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
  end if;
  v_status := private.challenge_status(v_row);

  if v_status in ('completed', 'cancelled') then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001';
  end if;

  if v_status = 'active' then
    if (p_starts_at, p_ends_at) is distinct from (v_row.starts_at, v_row.ends_at) then
      raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'startsAt')::text;
    end if;
    perform private.challenge_check_input(p_title, p_description, p_starts_at, p_ends_at, true);
  elsif v_status = 'scheduled' then
    perform private.challenge_check_input(p_title, p_description, p_starts_at, p_ends_at, true);
    if p_ends_at <= now() then
      raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'endsAt')::text;
    end if;
  else
    perform private.challenge_check_input(p_title, p_description, p_starts_at, p_ends_at, false);
  end if;

  begin
    update public.challenges
    set title = btrim(p_title), description = btrim(p_description),
        starts_at = p_starts_at, ends_at = p_ends_at
    where id = p_id
    returning * into v_row;
  exception
    when exclusion_violation then
      raise exception 'HUTE_CHALLENGE_OVERLAP' using errcode = 'P0001';
  end;
  return private.challenge_admin_json(v_row);
end;
$$;

-- Brouillon → programmé. Dates exigées, fin dans le futur, pas de chevauchement. Un début déjà
-- passé ouvre le défi aussitôt.
create or replace function public.admin_publish_challenge(p_id integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.challenges;
begin
  perform private.require_admin();

  select * into v_row from public.challenges where id = p_id for update;
  if not found then
    raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_row.state <> 'draft' then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001';
  end if;
  perform private.challenge_check_input(v_row.title, v_row.description, v_row.starts_at, v_row.ends_at, true);
  if v_row.ends_at <= now() then
    raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'endsAt')::text;
  end if;

  begin
    update public.challenges set state = 'scheduled' where id = p_id returning * into v_row;
  exception
    when exclusion_violation then
      raise exception 'HUTE_CHALLENGE_OVERLAP' using errcode = 'P0001';
  end;
  return private.challenge_admin_json(v_row);
end;
$$;

-- Défi actif : la fin est ramenée à maintenant. Les participations déjà reçues restent rattachées.
create or replace function public.admin_close_challenge(p_id integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.challenges;
begin
  perform private.require_admin();

  select * into v_row from public.challenges where id = p_id for update;
  if not found then
    raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if private.challenge_status(v_row) <> 'active' then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001';
  end if;

  -- Un défi ouvert dans la même transaction ne peut pas finir à son instant de début (contrainte).
  update public.challenges set ends_at = greatest(now(), starts_at + interval '1 millisecond')
  where id = p_id returning * into v_row;
  return private.challenge_admin_json(v_row);
end;
$$;

-- Brouillon ou défi programmé → annulé, seulement s'il n'a reçu aucune participation (sinon on
-- le clôture : ses participations et ses résultats restent cohérents). Un défi annulé disparaît
-- du public et libère son créneau.
create or replace function public.admin_cancel_challenge(p_id integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.challenges;
begin
  perform private.require_admin();

  select * into v_row from public.challenges where id = p_id for update;
  if not found then
    raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if private.challenge_status(v_row) in ('completed', 'cancelled') then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.playlists pl where pl.challenge_id = p_id) then
    raise exception 'HUTE_CHALLENGE_HAS_ENTRIES' using errcode = 'P0001';
  end if;

  update public.challenges set state = 'cancelled', cancelled_at = now() where id = p_id
  returning * into v_row;
  return private.challenge_admin_json(v_row);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Droits : authenticated peut appeler, chaque procédure vérifie is_admin() elle-même.
-- ---------------------------------------------------------------------------------------------

revoke all on function private.challenge_admin_json(public.challenges) from public;
revoke all on function private.challenge_check_input(text, text, timestamptz, timestamptz, boolean) from public;
revoke all on function public.admin_list_challenges() from public, anon, authenticated, service_role;
revoke all on function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_publish_challenge(integer) from public, anon, authenticated, service_role;
revoke all on function public.admin_close_challenge(integer) from public, anon, authenticated, service_role;
revoke all on function public.admin_cancel_challenge(integer) from public, anon, authenticated, service_role;

grant execute on function public.admin_list_challenges() to authenticated;
grant execute on function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz)
  to authenticated;
grant execute on function public.admin_publish_challenge(integer) to authenticated;
grant execute on function public.admin_close_challenge(integer) to authenticated;
grant execute on function public.admin_cancel_challenge(integer) to authenticated;
