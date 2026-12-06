-- Défis quotidiens, sprint 3 : résultats par défi, précalculés comme les résultats globaux
-- (ADR-004 étendu, contrats-defis.md §3.3, §3.4 et §5). Additive : get_stats et stats_snapshot ne
-- changent pas ; get_public_playlist gagne un champ « challenge » que les lecteurs actuels ignorent.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table public.challenge_track_stats (
  challenge_id smallint not null references public.challenges (id) on delete cascade,
  track_id smallint not null references public.tracks (id) on delete cascade,
  selections integer not null default 0,
  first_positions integer not null default 0,
  primary key (challenge_id, track_id)
);

create table public.challenge_stats_snapshot (
  challenge_id smallint primary key references public.challenges (id) on delete cascade,
  payload jsonb not null,
  computed_at timestamptz not null
);

-- Comme track_stats et stats_snapshot : lecture admin seulement, écritures par les fonctions.
alter table public.challenge_track_stats enable row level security;
alter table public.challenge_stats_snapshot enable row level security;
revoke all on public.challenge_track_stats, public.challenge_stats_snapshot
  from anon, authenticated, service_role;
grant select on public.challenge_track_stats, public.challenge_stats_snapshot to authenticated;
create policy challenge_track_stats_admin_select on public.challenge_track_stats
  for select to authenticated using (public.is_admin());
create policy challenge_stats_snapshot_admin_select on public.challenge_stats_snapshot
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------------------------
-- Calcul
-- ---------------------------------------------------------------------------------------------

-- Résultats d'un défi au format ChallengeStats (shared/api-types.ts), à partir des compteurs.
-- Classements à null sous 10 participations (RESULTS_THRESHOLD, décision DEF-3) ; tri RG-RES-05.
-- Lit les participations comptées : c'est le même périmètre que challenge_track_stats.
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
  end if;

  return jsonb_build_object(
    'challengeId', p_id,
    'computedAt', now(),
    'totals', jsonb_build_object('participations', v_participations, 'trackSelections', v_selections),
    'top', case when v_ranking is null then null
                else (select coalesce(jsonb_agg(e order by n), '[]'::jsonb)
                      from jsonb_array_elements(v_ranking) with ordinality as x(e, n)
                      where n <= 5) end,
    'ranking', v_ranking
  );
end;
$$;

create or replace function private.build_challenge_snapshot(p_id smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.challenge_stats_snapshot (challenge_id, payload, computed_at)
  values (p_id, private.challenge_stats_payload(p_id), now())
  on conflict (challenge_id) do update
    set payload = excluded.payload, computed_at = excluded.computed_at;
end;
$$;

-- Passage incrémental (pg_cron, chaque minute) : identique au précédent, plus les compteurs des
-- défis dans le même passage et sous le même verrou (42). Les défis touchés, et les défis publiés
-- qui n'ont pas encore d'instantané, reçoivent un instantané neuf.
create or replace function private.refresh_stats()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids bigint[];
  v_challenge smallint;
begin
  -- Deux calculs ne se chevauchent jamais ; si un calcul tourne, celui-ci s'arrête.
  if not pg_try_advisory_xact_lock(42) then
    return;
  end if;

  select coalesce(array_agg(id), '{}') into v_ids
  from (
    select id from public.playlists
    where counted = false and status = 'valid'
    order by id
    limit 5000
    for update skip locked
  ) as pending;

  if cardinality(v_ids) > 0 then
    insert into public.track_stats as ts (track_id, selections, first_positions)
    select x.track_id, count(*), count(*) filter (where x.position = 1)
    from public.playlists pl,
         unnest(pl.track_ids) with ordinality as x(track_id, position)
    where pl.id = any (v_ids)
    group by x.track_id
    on conflict (track_id) do update
      set selections = ts.selections + excluded.selections,
          first_positions = ts.first_positions + excluded.first_positions;

    insert into public.guest_stats as gs (guest_id, selections)
    select x.guest_id, count(*)
    from public.playlists pl,
         unnest(pl.guest_ids) as x(guest_id)
    where pl.id = any (v_ids)
    group by x.guest_id
    on conflict (guest_id) do update
      set selections = gs.selections + excluded.selections;

    insert into public.challenge_track_stats as cs (challenge_id, track_id, selections, first_positions)
    select pl.challenge_id, x.track_id, count(*), count(*) filter (where x.position = 1)
    from public.playlists pl,
         unnest(pl.track_ids) with ordinality as x(track_id, position)
    where pl.id = any (v_ids) and pl.challenge_id is not null
    group by pl.challenge_id, x.track_id
    on conflict (challenge_id, track_id) do update
      set selections = cs.selections + excluded.selections,
          first_positions = cs.first_positions + excluded.first_positions;

    update public.playlists set counted = true where id = any (v_ids);
  end if;

  perform private.build_stats_snapshot();

  for v_challenge in
    select distinct pl.challenge_id from public.playlists pl
    where pl.id = any (v_ids) and pl.challenge_id is not null
    union
    select c.id from public.challenges c
    where c.state = 'scheduled'
      and not exists (select 1 from public.challenge_stats_snapshot s where s.challenge_id = c.id)
  loop
    perform private.build_challenge_snapshot(v_challenge);
  end loop;
end;
$$;

-- Recalcul complet (exclusion, rétablissement, commande admin) : RG-MOD-03, défis compris.
create or replace function private.refresh_stats_full()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_challenge smallint;
begin
  -- Attend la fin d'un passage incrémental en cours plutôt que de l'abandonner.
  perform pg_advisory_xact_lock(42);

  -- « where true » : pg-safeupdate (requêtes de l'API) refuse un DELETE sans WHERE.
  delete from public.track_stats where true;
  delete from public.guest_stats where true;
  delete from public.challenge_track_stats where true;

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

  insert into public.challenge_track_stats (challenge_id, track_id, selections, first_positions)
  select pl.challenge_id, x.track_id, count(*), count(*) filter (where x.position = 1)
  from public.playlists pl,
       unnest(pl.track_ids) with ordinality as x(track_id, position)
  where pl.status = 'valid' and pl.challenge_id is not null
  group by pl.challenge_id, x.track_id;

  update public.playlists set counted = (status = 'valid') where counted is distinct from (status = 'valid');

  perform private.build_stats_snapshot();

  -- Défis publiés, et défis annulés ou brouillons qui auraient gardé un ancien instantané.
  for v_challenge in
    select c.id from public.challenges c where c.state = 'scheduled'
    union
    select s.challenge_id from public.challenge_stats_snapshot s
  loop
    perform private.build_challenge_snapshot(v_challenge);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Lectures publiques
-- ---------------------------------------------------------------------------------------------

-- ChallengeSummary : le nombre de participations vient de l'instantané (0 avant le premier calcul),
-- la lecture publique ne compte plus les set-lists (contrats-defis.md §5).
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

-- GET /api/challenges/:id/stats. null : défi inconnu, brouillon ou annulé. Un défi publié sans
-- instantané (entre la publication et le calcul suivant) a des résultats vides.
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
      'ranking', null
    )
  )
  from public.challenges c
  left join public.challenge_stats_snapshot s on s.challenge_id = c.id
  where p_id between 1 and 32767
    and c.id = p_id
    and c.state = 'scheduled'
$$;

-- RG-PUB-01 et 02, plus le défi auquel la set-list répond (null sans défi). Les titres restent
-- affichés même s'ils ont été désactivés depuis (RG-CAT-04).
create or replace function public.get_public_playlist(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'nickname', pl.nickname,
    'createdAt', pl.created_at,
    'tracks', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'position', x.position,
          'title', t.title,
          'projectName', p.name,
          'featuredArtists', t.featured_artists
        )
        order by x.position
      ), '[]'::jsonb)
      from unnest(pl.track_ids) with ordinality as x(track_id, position)
      join public.tracks t on t.id = x.track_id
      left join public.projects p on p.id = t.project_id
    ),
    'guests', (
      select coalesce(jsonb_agg(jsonb_build_object('name', g.artist_name) order by x.position), '[]'::jsonb)
      from unnest(pl.guest_ids) with ordinality as x(guest_id, position)
      join public.guests g on g.id = x.guest_id
    ),
    'challenge', (
      select jsonb_build_object('id', c.id, 'title', c.title)
      from public.challenges c
      where c.id = pl.challenge_id and c.state = 'scheduled'
    )
  )
  from public.playlists pl
  where p_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$'
    and pl.public_code = p_code
    and pl.status = 'valid'
$$;

-- Les défis déjà publiés reçoivent leur premier instantané (les participations du sprint 2 sont
-- intégrées par le prochain passage, ou ici si elles sont déjà comptées).
do $$
declare
  v_challenge smallint;
begin
  perform pg_advisory_xact_lock(42);
  insert into public.challenge_track_stats (challenge_id, track_id, selections, first_positions)
  select pl.challenge_id, x.track_id, count(*), count(*) filter (where x.position = 1)
  from public.playlists pl,
       unnest(pl.track_ids) with ordinality as x(track_id, position)
  where pl.status = 'valid' and pl.counted and pl.challenge_id is not null
  group by pl.challenge_id, x.track_id;
  for v_challenge in select c.id from public.challenges c where c.state = 'scheduled' loop
    perform private.build_challenge_snapshot(v_challenge);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------------------------------

revoke all on function private.challenge_stats_payload(smallint) from public;
revoke all on function private.build_challenge_snapshot(smallint) from public;
revoke all on function public.get_challenge_stats(integer) from public, anon, authenticated, service_role;
grant execute on function public.get_challenge_stats(integer) to anon, authenticated, service_role;
