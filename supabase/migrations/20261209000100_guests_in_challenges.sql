-- Sprint G3 : des défis sur les guests (TASKS.md, contrats-defis.md §3.3 et §4).
-- 1. Un défi porte sur les titres (par défaut) ou sur les guests : colonne `focus`, réglée dans
--    l'admin, publiée dans ChallengeSummary. Le compositeur s'en sert pour mener à l'étape Guests.
-- 2. Les résultats d'un défi gagnent `guests` : la part des set-lists du défi qui ont choisi chaque
--    guest, à null sous le seuil de 10 participations (DEF-3), comme `ranking`.
-- Additive : un lecteur qui ignore `focus` et `guests` ne voit aucun changement. Les guests sont
-- comptés directement sur les set-lists comptées du défi (index playlists_challenge_idx), même
-- périmètre que le nombre de participations : pas de table de compteurs de plus, et
-- refresh_stats / refresh_stats_full ne changent pas.

-- ---------------------------------------------------------------------------------------------
-- Colonne
-- ---------------------------------------------------------------------------------------------

alter table public.challenges
  add column focus text not null default 'tracks'
  constraint challenges_focus_check check (focus in ('tracks', 'guests'));

comment on column public.challenges.focus is
  'Sur quoi porte le défi : tracks (titres) ou guests. Oriente le compositeur, ne change pas le dépôt.';

-- ---------------------------------------------------------------------------------------------
-- JSON admin et public
-- ---------------------------------------------------------------------------------------------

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
    'focus', p_challenge.focus,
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

create or replace function private.challenge_public_json(p_challenge public.challenges)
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
    'focus', p_challenge.focus,
    'startsAt', p_challenge.starts_at,
    'endsAt', p_challenge.ends_at,
    'status', private.challenge_status(p_challenge),
    'participations', coalesce((
      select (s.payload -> 'totals' ->> 'participations')::integer
      from public.challenge_stats_snapshot s
      where s.challenge_id = p_challenge.id
    ), 0)
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- admin_save_challenge : p_focus en plus, facultatif (un appel à 5 arguments garde 'tracks')
-- ---------------------------------------------------------------------------------------------

drop function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz);

-- Mêmes règles qu'avant ; le sujet suit les dates : libre sur un brouillon ou un défi à venir,
-- figé sur un défi en cours (les Ultras ont déjà commencé à répondre).
create or replace function public.admin_save_challenge(
  p_id integer,
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_focus text default 'tracks'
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
  v_focus text := coalesce(p_focus, 'tracks');
begin
  perform private.require_admin();

  if v_focus not in ('tracks', 'guests') then
    raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'focus')::text;
  end if;

  if p_id is null then
    perform private.challenge_check_input(p_title, p_description, p_starts_at, p_ends_at, false);
    insert into public.challenges (title, description, starts_at, ends_at, focus)
    values (btrim(p_title), btrim(p_description), p_starts_at, p_ends_at, v_focus)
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
    if v_focus is distinct from v_row.focus then
      raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'focus')::text;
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
        starts_at = p_starts_at, ends_at = p_ends_at, focus = v_focus
    where id = p_id
    returning * into v_row;
  exception
    when exclusion_violation then
      raise exception 'HUTE_CHALLENGE_OVERLAP' using errcode = 'P0001';
  end;
  return private.challenge_admin_json(v_row);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Résultats d'un défi : guests
-- ---------------------------------------------------------------------------------------------

-- Comme au sprint 3, plus `guests` : chaque guest choisi au moins une fois dans une set-list
-- comptée du défi, avec sa part des participations ; même forme que Stats.guests, même tri
-- (sélections, nom sans accent, id). null sous 10 participations.
create or replace function private.challenge_stats_payload(p_id smallint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_participations integer;
  v_selections integer;
  v_ranking jsonb;
  v_guests jsonb;
begin
  select count(*) into v_participations
  from public.playlists pl
  where pl.challenge_id = p_id and pl.status = 'valid' and pl.counted;
  select coalesce(sum(s.selections), 0) into v_selections
  from public.challenge_track_stats s where s.challenge_id = p_id;

  if v_participations >= 10 then
    select coalesce(jsonb_agg(
             jsonb_build_object('trackId', r.id, 'title', r.title, 'selections', r.selections,
                                'firstPositions', r.first_positions)
             order by r.selections desc, r.first_positions desc, r.title_search, r.id
           ), '[]'::jsonb)
    into v_ranking
    from (
      select t.id, t.title, t.title_search, s.selections, s.first_positions
      from public.challenge_track_stats s
      join public.tracks t on t.id = s.track_id
      where s.challenge_id = p_id and s.selections > 0
      order by s.selections desc, s.first_positions desc, t.title_search, t.id
      limit 20
    ) as r;

    select coalesce(jsonb_agg(
             jsonb_build_object('guestId', g.id, 'name', g.artist_name, 'selections', c.selections,
                                'percent', round(c.selections * 100.0 / v_participations, 1))
             order by c.selections desc, lower(private.immutable_unaccent(g.artist_name)), g.id
           ), '[]'::jsonb)
    into v_guests
    from (
      select x.guest_id, count(*)::integer as selections
      from public.playlists pl,
           unnest(pl.guest_ids) as x(guest_id)
      where pl.challenge_id = p_id and pl.status = 'valid' and pl.counted
      group by x.guest_id
    ) as c
    join public.guests g on g.id = c.guest_id;
  end if;

  return jsonb_build_object(
    'challengeId', p_id,
    'computedAt', now(),
    'totals', jsonb_build_object('participations', v_participations, 'trackSelections', v_selections),
    'top', case when v_ranking is null then null
                else (select coalesce(jsonb_agg(e order by n), '[]'::jsonb)
                      from jsonb_array_elements(v_ranking) with ordinality as x(e, n)
                      where n <= 5) end,
    'ranking', v_ranking,
    'guests', v_guests
  );
end;
$$;

create or replace function public.get_challenge_stats(p_id integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    s.payload,
    jsonb_build_object(
      'challengeId', c.id,
      'computedAt', now(),
      'totals', jsonb_build_object('participations', 0, 'trackSelections', 0),
      'top', null,
      'ranking', null,
      'guests', null
    )
  )
  from public.challenges c
  left join public.challenge_stats_snapshot s on s.challenge_id = c.id
  where p_id between 1 and 32767
    and c.id = p_id
    and c.state = 'scheduled'
$$;

-- Les instantanés existants gagnent `guests` tout de suite, sans attendre une nouvelle set-list.
do $$
declare
  v_challenge smallint;
begin
  perform pg_advisory_xact_lock(42);
  for v_challenge in select s.challenge_id from public.challenge_stats_snapshot s loop
    perform private.build_challenge_snapshot(v_challenge);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Droits (create or replace garde ceux des fonctions existantes ; la nouvelle signature les reçoit)
-- ---------------------------------------------------------------------------------------------

revoke all on function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz, text)
  to authenticated;
