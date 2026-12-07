-- Sprint G5 : le duo rêvé (ADR-012). Pour chaque guest choisi, le fan peut dire sur quel titre de
-- sa set-list il le veut. Additive : submit_playlist_v2 et submit_playlist gardent leur contrat
-- (enveloppes de la v3), get_stats et get_public_playlist gagnent des champs que les lecteurs
-- actuels ignorent. Les fonctions reprises ci-dessous sont identiques à leur dernière version,
-- plus les duos.

-- ---------------------------------------------------------------------------------------------
-- Colonne et table
-- ---------------------------------------------------------------------------------------------

alter table public.playlists
  add column duo_track_ids smallint[]
  constraint playlists_duo_track_ids_check
    check (duo_track_ids is null or cardinality(duo_track_ids) = cardinality(guest_ids));

comment on column public.playlists.duo_track_ids is
  'ADR-012 : titre voulu pour chaque guest, aligné sur guest_ids (null = pas de duo).';

create table public.duo_stats (
  guest_id smallint not null references public.guests (id) on delete cascade,
  track_id smallint not null references public.tracks (id) on delete cascade,
  selections integer not null default 0,
  primary key (guest_id, track_id)
);

-- Comme guest_stats : lecture admin seulement, écritures par les fonctions.
alter table public.duo_stats enable row level security;
revoke all on public.duo_stats from anon, authenticated, service_role;
grant select on public.duo_stats to authenticated;
create policy duo_stats_admin_select on public.duo_stats
  for select to authenticated using (public.is_admin());

-- RG-VAL-06 : les duos rejoignent la liste des champs qui ne changent jamais.
create or replace function private.playlists_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.public_code, new.nickname, new.track_ids, new.guest_ids, new.idempotency_key,
      new.notice_version, new.compose_duration_s, new.created_at, new.challenge_id, new.duo_track_ids)
     is distinct from
     (old.public_code, old.nickname, old.track_ids, old.guest_ids, old.idempotency_key,
      old.notice_version, old.compose_duration_s, old.created_at, old.challenge_id, old.duo_track_ids) then
    raise exception 'HUTE_PLAYLIST_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Soumission
-- ---------------------------------------------------------------------------------------------

-- La v2 plus p_duo_track_ids (ADR-012) ; mêmes contrôles, dans le même ordre.
create or replace function public.submit_playlist_v3(
  p_nickname text,
  p_track_ids smallint[],
  p_guest_ids smallint[],
  p_notice_version text,
  p_idempotency_key uuid,
  p_compose_duration_s integer,
  p_challenge_id integer,
  p_duo_track_ids smallint[] default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_settings public.campaign_settings;
  v_challenge public.challenges;
  v_challenge_id smallint;
  v_nickname text;
  v_issue text;
  v_guest_ids smallint[] := coalesce(p_guest_ids, '{}');
  v_duo_track_ids smallint[];
  v_bad_tracks smallint[];
  v_bad_guests smallint[];
  v_duration smallint;
  v_code text;
  v_attempt integer := 0;
begin
  if p_idempotency_key is null then
    raise exception 'HUTE_IDEMPOTENCY_INVALID' using errcode = 'P0001';
  end if;

  -- RG-VAL-03 : une répétition renvoie le code déjà attribué, même si la campagne ou le défi a
  -- fermé entre-temps (CA-13). Le défi n'est jamais vérifié pour une clé connue.
  select pl.public_code into v_code
  from public.playlists pl
  where pl.idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('code', v_code, 'created', false);
  end if;

  -- 1. Campagne ouverte (RG-CAM-01), lue sous verrou partagé.
  select * into v_settings from public.campaign_settings where id = 1 for share;
  if not found or not private.campaign_is_open(v_settings) then
    raise exception 'HUTE_CLOSED' using errcode = 'P0001';
  end if;

  -- 1 bis. Défi (ADR-011), lu sous verrou partagé : une clôture concurrente attend la fin de
  -- l'insertion. Défi demandé : il doit être actif à cet instant. Aucun défi demandé : rattachement
  -- au défi actif s'il y en a un (décision DEF-2 : sinon, participation sans défi).
  if p_challenge_id is not null then
    select * into v_challenge from public.challenges where id = p_challenge_id for share;
    if not found or private.challenge_status(v_challenge) <> 'active' then
      raise exception 'HUTE_CHALLENGE_CLOSED' using errcode = 'P0001';
    end if;
    v_challenge_id := v_challenge.id;
  else
    select c.id into v_challenge_id
    from public.challenges c
    where c.state = 'scheduled' and c.starts_at <= now() and now() < c.ends_at
    for share;
  end if;

  -- 2. Pseudo : format (RG-PSE-02, 03, 07) puis termes interdits (RG-PSE-05).
  v_nickname := private.normalize_nickname(p_nickname);
  v_issue := private.nickname_issue(v_nickname);
  if v_issue is not null then
    raise exception 'HUTE_NICKNAME_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'nickname', 'issue', v_issue)::text;
  end if;
  if private.nickname_is_blocked(v_nickname) then
    raise exception 'HUTE_NICKNAME_BLOCKED' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'nickname')::text;
  end if;

  -- 3. Tableaux : taille réglée par l'admin, sans doublon ni valeur vide.
  if p_track_ids is null
     or cardinality(p_track_ids) < 1
     or cardinality(p_track_ids) > v_settings.max_tracks
     or array_position(p_track_ids, null) is not null
     or cardinality(p_track_ids) <> (select count(distinct x) from unnest(p_track_ids) as x) then
    raise exception 'HUTE_TRACKS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'trackIds')::text;
  end if;
  if cardinality(v_guest_ids) > v_settings.max_guests
     or array_position(v_guest_ids, null) is not null
     or cardinality(v_guest_ids) <> (select count(distinct x) from unnest(v_guest_ids) as x) then
    raise exception 'HUTE_GUESTS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'guestIds')::text;
  end if;

  -- 3 bis. Duos (ADR-012) : tableau aligné sur les guests, un titre au plus par guest, pris dans
  -- la set-list. Aucun duo choisi : null, comme les set-lists d'avant.
  if exists (select 1 from unnest(p_duo_track_ids) as d where d is not null) then
    if cardinality(p_duo_track_ids) <> cardinality(v_guest_ids)
       or exists (select 1 from unnest(p_duo_track_ids) as d
                  where d is not null and not d = any (p_track_ids)) then
      raise exception 'HUTE_GUESTS_INVALID' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'guestIds', 'issue', 'duos')::text;
    end if;
    v_duo_track_ids := p_duo_track_ids;
  end if;

  -- 4. Éléments existants et actifs à cet instant (RG-CAT-01, RG-GST-04).
  select coalesce(array_agg(x order by x), '{}') into v_bad_tracks
  from unnest(p_track_ids) as x
  where not private.track_is_available(x);
  select coalesce(array_agg(x order by x), '{}') into v_bad_guests
  from unnest(v_guest_ids) as x
  where not exists (select 1 from public.guests g where g.id = x and g.is_active);
  if cardinality(v_bad_tracks) > 0 or cardinality(v_bad_guests) > 0 then
    raise exception 'HUTE_INACTIVE_ITEMS' using errcode = 'P0001',
      detail = jsonb_build_object('trackIds', to_jsonb(v_bad_tracks), 'guestIds', to_jsonb(v_bad_guests))::text;
  end if;

  -- 5. Version de la notice acceptée.
  if p_notice_version is distinct from v_settings.notice_version then
    raise exception 'HUTE_NOTICE_OUTDATED' using errcode = 'P0001';
  end if;

  -- D-2 : arrondie à 5 s ; hors de 0 à 3 600, la mesure est abandonnée.
  if p_compose_duration_s between 0 and 3600 then
    v_duration := least(3600, round(p_compose_duration_s / 5.0) * 5);
  end if;

  -- 6 et 7. Insertion ; 3 tentatives si le code public tiré existe déjà.
  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.playlists (
        public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version,
        compose_duration_s, challenge_id, duo_track_ids
      )
      values (
        private.gen_public_code(), v_nickname, p_track_ids, v_guest_ids, p_idempotency_key,
        p_notice_version, v_duration, v_challenge_id, v_duo_track_ids
      )
      on conflict (idempotency_key) do nothing
      returning public_code into v_code;

      if v_code is null then
        -- Une requête concurrente avec la même clé vient d'être enregistrée.
        select pl.public_code into v_code from public.playlists pl where pl.idempotency_key = p_idempotency_key;
        return jsonb_build_object('code', v_code, 'created', false);
      end if;
      return jsonb_build_object('code', v_code, 'created', true);
    exception
      when unique_violation then
        if v_attempt >= 3 then
          raise;
        end if;
    end;
  end loop;
end;
$$;

-- Contrat v2 inchangé (7 arguments, { code, created }) : la v3 sans duo. Retirée après un
-- déploiement complet du frontend, comme la v1.
create or replace function public.submit_playlist_v2(
  p_nickname text,
  p_track_ids smallint[],
  p_guest_ids smallint[],
  p_notice_version text,
  p_idempotency_key uuid,
  p_compose_duration_s integer,
  p_challenge_id integer
)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select public.submit_playlist_v3(
    p_nickname, p_track_ids, p_guest_ids, p_notice_version, p_idempotency_key,
    p_compose_duration_s, p_challenge_id, null
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Statistiques
-- ---------------------------------------------------------------------------------------------

create or replace function private.build_stats_snapshot()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_participations integer;
  v_selections integer;
  v_payload jsonb;
begin
  select count(*) into v_participations from public.playlists where status = 'valid' and counted;
  select coalesce(sum(selections), 0) into v_selections from public.track_stats;

  v_payload := jsonb_build_object(
    'computedAt', now(),
    'totals', jsonb_build_object('participations', v_participations, 'trackSelections', v_selections),
    'topTracks', null,
    'topOpeners', null,
    'guests', null,
    'duos', null,
    'byProject', null
  );

  if v_participations >= 10 then
    v_payload := v_payload || jsonb_build_object(
      'topTracks', (
        select coalesce(jsonb_agg(
          jsonb_build_object('trackId', r.id, 'title', r.title, 'selections', r.selections,
                             'firstPositions', r.first_positions)
          order by r.selections desc, r.first_positions desc, r.title_search, r.id
        ), '[]'::jsonb)
        from (
          select t.id, t.title, t.title_search, s.selections, s.first_positions
          from public.track_stats s
          join public.tracks t on t.id = s.track_id
          where s.selections > 0
          order by s.selections desc, s.first_positions desc, t.title_search, t.id
          limit 10
        ) as r
      ),
      'topOpeners', (
        select coalesce(jsonb_agg(jsonb_build_object('trackId', r.id, 'title', r.title, 'firstPositions', r.first_positions)
                                  order by r.first_positions desc, r.selections desc, r.title_search, r.id), '[]'::jsonb)
        from (
          select t.id, t.title, t.title_search, s.first_positions, s.selections
          from public.track_stats s
          join public.tracks t on t.id = s.track_id
          where s.first_positions > 0
          order by s.first_positions desc, s.selections desc, t.title_search, t.id
          limit 5
        ) as r
      ),
      'guests', (
        select coalesce(jsonb_agg(
          jsonb_build_object(
            'guestId', g.id,
            'name', g.artist_name,
            'selections', s.selections,
            'percent', round(s.selections * 100.0 / v_participations, 1)
          )
          order by s.selections desc, lower(private.immutable_unaccent(g.artist_name)), g.id
        ), '[]'::jsonb)
        from public.guest_stats s
        join public.guests g on g.id = s.guest_id
        where s.selections > 0
      ),
      -- ADR-012 : les 10 duos les plus demandés ; même tri que les titres, puis le nom du guest.
      'duos', (
        select coalesce(jsonb_agg(
          jsonb_build_object('guestId', r.guest_id, 'guestName', r.artist_name,
                             'trackId', r.track_id, 'title', r.title, 'selections', r.selections)
          order by r.selections desc, r.title_search, r.guest_sort, r.guest_id, r.track_id
        ), '[]'::jsonb)
        from (
          select d.guest_id, d.track_id, d.selections, g.artist_name, t.title, t.title_search,
                 lower(private.immutable_unaccent(g.artist_name)) as guest_sort
          from public.duo_stats d
          join public.guests g on g.id = d.guest_id
          join public.tracks t on t.id = d.track_id
          where d.selections > 0
          order by d.selections desc, t.title_search, guest_sort, d.guest_id, d.track_id
          limit 10
        ) as r
      )
    );
  end if;

  if v_participations >= 50 then
    v_payload := v_payload || jsonb_build_object(
      'byProject', (
        select coalesce(jsonb_agg(
          jsonb_build_object('projectId', r.project_id, 'name', r.name, 'selections', r.selections)
          order by r.selections desc, r.sort_name
        ), '[]'::jsonb)
        from (
          -- RG-CAT-02 : un morceau sans projet est classé « Hors projet ».
          select t.project_id, coalesce(p.name, 'Hors projet') as name,
                 lower(private.immutable_unaccent(coalesce(p.name, 'Hors projet'))) as sort_name,
                 sum(s.selections)::integer as selections
          from public.track_stats s
          join public.tracks t on t.id = s.track_id
          left join public.projects p on p.id = t.project_id
          where s.selections > 0
          group by t.project_id, p.name
        ) as r
      )
    );
  end if;

  insert into public.stats_snapshot (id, payload, computed_at)
  values (1, v_payload, now())
  on conflict (id) do update set payload = excluded.payload, computed_at = excluded.computed_at;
end;
$$;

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

    insert into public.duo_stats as ds (guest_id, track_id, selections)
    select x.guest_id, x.track_id, count(*)
    from public.playlists pl,
         unnest(pl.guest_ids, pl.duo_track_ids) as x(guest_id, track_id)
    where pl.id = any (v_ids) and pl.duo_track_ids is not null and x.track_id is not null
    group by x.guest_id, x.track_id
    on conflict (guest_id, track_id) do update
      set selections = ds.selections + excluded.selections;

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
  delete from public.duo_stats where true;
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

  insert into public.duo_stats (guest_id, track_id, selections)
  select x.guest_id, x.track_id, count(*)
  from public.playlists pl,
       unnest(pl.guest_ids, pl.duo_track_ids) as x(guest_id, track_id)
  where pl.status = 'valid' and pl.duo_track_ids is not null and x.track_id is not null
  group by x.guest_id, x.track_id;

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
-- Lecture publique : le titre du duo de chaque guest (absent sans duo)
-- ---------------------------------------------------------------------------------------------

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
      -- duoTrackTitle seulement quand il y a un duo : une set-list sans duo reste identique.
      select coalesce(jsonb_agg(jsonb_build_object('name', g.artist_name)
                                || case when t.title is null then '{}'::jsonb
                                        else jsonb_build_object('duoTrackTitle', t.title) end
                                order by x.position), '[]'::jsonb)
      from unnest(pl.guest_ids) with ordinality as x(guest_id, position)
      join public.guests g on g.id = x.guest_id
      left join public.tracks t on t.id = pl.duo_track_ids[x.position::integer]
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

-- L'instantané publié gagne « duos » tout de suite.
do $$
begin
  perform pg_advisory_xact_lock(42);
  perform private.build_stats_snapshot();
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Droits : la v3 comme la v2 (Worker seulement) ; create or replace garde ceux des autres.
-- ---------------------------------------------------------------------------------------------

revoke all on function public.submit_playlist_v3(text, smallint[], smallint[], text, uuid, integer, integer, smallint[])
  from public, anon, authenticated, service_role;
grant execute on function public.submit_playlist_v3(text, smallint[], smallint[], text, uuid, integer, integer, smallint[])
  to service_role;
