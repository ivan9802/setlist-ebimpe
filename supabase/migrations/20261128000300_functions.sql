-- Sprint 1, 0003 : fonctions de lecture publiques, écriture d'une participation et statistiques
-- (architecture §5.3, ADR-003 à ADR-005, ADR-008). Les erreurs sont des codes HUTE_* avec un
-- détail JSON, jamais du texte pour l'humain (§5.5.2).

-- ---------------------------------------------------------------------------------------------
-- Outils internes
-- ---------------------------------------------------------------------------------------------

-- RG-CAM-03 : ouverte si is_open et si l'instant est dans la fenêtre programmée, quand elle existe.
create or replace function private.campaign_is_open(p_settings public.campaign_settings)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_settings.is_open
     and (p_settings.opens_at is null or now() >= p_settings.opens_at)
     and (p_settings.closes_at is null or now() < p_settings.closes_at)
$$;

-- RG-VAL-08 : 10 caractères Crockford base32 (sans I, L, O, U), tirés de gen_random_bytes.
create or replace function private.gen_public_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(
    substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(b.bytes, i) % 32) + 1, 1),
    '' order by i
  )
  from (select extensions.gen_random_bytes(10) as bytes) as b,
       generate_series(0, 9) as i
$$;

-- Un morceau est disponible s'il est actif et si son projet, quand il en a un, l'est aussi.
-- Même règle pour get_catalog et submit_playlist (RG-CAT-01).
create or replace function private.track_is_available(p_track_id smallint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.tracks t
    left join public.projects p on p.id = t.project_id
    where t.id = p_track_id
      and t.is_active
      and (t.project_id is null or p.is_active)
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Lectures publiques (anon et authenticated)
-- ---------------------------------------------------------------------------------------------

create or replace function public.get_catalog()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'campaign', (
      select jsonb_build_object(
        'name', c.campaign_name,
        'eventLabel', c.event_label,
        'isOpen', private.campaign_is_open(c),
        'closesAt', c.closes_at,
        'maxTracks', c.max_tracks,
        'maxGuests', c.max_guests,
        'noticeVersion', c.notice_version
      )
      from public.campaign_settings c
      where c.id = 1
    ),
    'projects', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'type', p.project_type,
          'year', p.release_year,
          'coverUrl', p.cover_url
        )
        order by p.display_order nulls last, p.id
      )
      from public.projects p
      where p.is_active
    ), '[]'::jsonb),
    'tracks', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'projectId', t.project_id,
          'title', t.title,
          'type', t.track_type,
          'featuredArtists', t.featured_artists,
          'year', t.release_year,
          'durationS', t.duration_seconds,
          'coverUrl', t.cover_url
        )
        order by t.display_order nulls last, t.id
      )
      from public.tracks t
      left join public.projects p on p.id = t.project_id
      where t.is_active and (t.project_id is null or p.is_active)
    ), '[]'::jsonb),
    'guests', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', g.id,
          'name', g.artist_name,
          'category', g.category,
          'description', g.description,
          'imageUrl', g.image_url
        )
        order by g.display_order nulls last, g.id
      )
      from public.guests g
      where g.is_active
    ), '[]'::jsonb)
  )
$$;

create or replace function public.get_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select s.payload from public.stats_snapshot s where s.id = 1
$$;

-- RG-PUB-01 et 02 : pseudo, titres ordonnés, guests et date ; null si inconnue ou exclue.
-- Les titres restent affichés même s'ils ont été désactivés depuis (RG-CAT-04).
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
    )
  )
  from public.playlists pl
  where p_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$'
    and pl.public_code = p_code
    and pl.status = 'valid'
$$;

-- RG-PAR-03 : comptage anonyme ; un canal hors liste est ignoré en silence.
create or replace function public.increment_share(p_channel text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.share_counters set count = count + 1 where channel = p_channel
$$;

-- ---------------------------------------------------------------------------------------------
-- Écriture d'une participation (service_role seulement : appelée par le Worker, ADR-005)
-- ---------------------------------------------------------------------------------------------

create or replace function public.submit_playlist(
  p_nickname text,
  p_track_ids smallint[],
  p_guest_ids smallint[],
  p_notice_version text,
  p_idempotency_key uuid,
  p_compose_duration_s integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_settings public.campaign_settings;
  v_nickname text;
  v_issue text;
  v_guest_ids smallint[] := coalesce(p_guest_ids, '{}');
  v_bad_tracks smallint[];
  v_bad_guests smallint[];
  v_duration smallint;
  v_code text;
  v_attempt integer := 0;
begin
  if p_idempotency_key is null then
    raise exception 'HUTE_IDEMPOTENCY_INVALID' using errcode = 'P0001';
  end if;

  -- RG-VAL-03 : une répétition (double appui, reprise après coupure) renvoie le code déjà
  -- attribué, même si la campagne a fermé ou qu'un choix a été désactivé entre-temps (CA-13).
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
        public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version, compose_duration_s
      )
      values (
        private.gen_public_code(), v_nickname, p_track_ids, v_guest_ids, p_idempotency_key,
        p_notice_version, v_duration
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

-- ---------------------------------------------------------------------------------------------
-- Statistiques (ADR-004)
-- ---------------------------------------------------------------------------------------------

-- Instantané au format Stats (shared/api-types.ts) ; seuils RG-RES-04, tri RG-RES-05.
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

-- Passage incrémental, chaque minute (pg_cron) : intègre les participations valides non comptées.
create or replace function private.refresh_stats()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids bigint[];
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

    update public.playlists set counted = true where id = any (v_ids);
  end if;

  perform private.build_stats_snapshot();
end;
$$;

-- Recalcul complet (exclusion, rétablissement, commande admin) : RG-MOD-03.
create or replace function private.refresh_stats_full()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Attend la fin d'un passage incrémental en cours plutôt que de l'abandonner.
  perform pg_advisory_xact_lock(42);

  delete from public.track_stats;
  delete from public.guest_stats;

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

-- Premier instantané, pour que get_stats réponde dès le déploiement.
select private.build_stats_snapshot();

-- Planification chaque minute (pg_cron est fourni par Supabase).
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('hute-refresh-stats', '* * * * *', 'select private.refresh_stats()');

-- ---------------------------------------------------------------------------------------------
-- Droits (ADR-002, ADR-005) : Supabase accorde EXECUTE à tous par défaut ; on referme tout, puis
-- on ouvre fonction par fonction.
-- ---------------------------------------------------------------------------------------------

revoke all on all functions in schema private from public, anon, authenticated, service_role;
revoke all on function public.get_catalog() from public, anon, authenticated, service_role;
revoke all on function public.get_stats() from public, anon, authenticated, service_role;
revoke all on function public.get_public_playlist(text) from public, anon, authenticated, service_role;
revoke all on function public.increment_share(text) from public, anon, authenticated, service_role;
revoke all on function public.submit_playlist(text, smallint[], smallint[], text, uuid, integer)
  from public, anon, authenticated, service_role;

grant execute on function public.get_catalog() to anon, authenticated, service_role;
grant execute on function public.get_stats() to anon, authenticated, service_role;
grant execute on function public.get_public_playlist(text) to anon, authenticated, service_role;
grant execute on function public.increment_share(text) to anon, authenticated, service_role;
grant execute on function public.submit_playlist(text, smallint[], smallint[], text, uuid, integer)
  to service_role;
