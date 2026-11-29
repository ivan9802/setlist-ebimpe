-- Lot 4 de l'administration : import CSV du catalogue (UC-13, RG-CAT-06, RG-CAT-07, CA-20) et
-- tableau de bord (UC-19, D-2, maquette A2). Architecture §5.3, « Fonctions admin ».

-- ---------------------------------------------------------------------------------------------
-- Import du catalogue
-- ---------------------------------------------------------------------------------------------
--
-- Le navigateur lit le CSV (papaparse, en-têtes en première ligne) et envoie les lignes telles
-- quelles : un tableau d'objets dont les clés sont les en-têtes du modèle
-- docs/admin/modele-import-catalogue.csv. Les valeurs sont des chaînes ; une cellule vide veut dire
-- « inconnu » (RG-CAT-07) : elle reste vide pour un nouvel élément et ne modifie pas un élément
-- existant. La clé facultative `_line` donne le numéro de ligne du fichier ; sinon la ligne N du
-- tableau est la ligne N + 1 du fichier (en-tête en ligne 1).
--
-- Correspondance : un projet est retrouvé par son nom, un morceau par son projet et son titre, sans
-- tenir compte de la casse ni des accents. Ce qui est trouvé est mis à jour, le reste est créé.
-- L'import ne renomme jamais : le nom d'un projet et le titre d'un morceau trouvés restent ceux de
-- la base (« eclate » dans le fichier ne remplace pas « Éclaté »).
--
-- Tout ou rien (RG-CAT-06) : la moindre erreur renvoie le rapport complet et n'écrit rien.
-- p_dry_run = true valide et compte sans rien écrire : c'est l'aperçu de la maquette A3b.
--
-- Réponse :
--   { ok: true,  dryRun, projects: { created, updated }, tracks: { created, updated, unchanged } }
--   { ok: false, errors: [ { line, field, issue, detail? } ] }   (200 erreurs au plus, par ligne)

create or replace function private.import_cell(p_row jsonb, p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(p_row ->> p_key), '')
$$;

create or replace function private.import_key(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(private.immutable_unaccent(btrim(p_value)))
$$;

create or replace function public.admin_import_catalog(p_payload jsonb, p_dry_run boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_columns constant text[] := array[
    'projet', 'type_projet', 'annee_projet', 'titre', 'type_titre', 'featuring', 'annee', 'duree_s',
    'ordre', 'pochette_url', 'actif', '_line'
  ];
  c_max_rows constant integer := 1000;
  v_rows jsonb;
  v_row jsonb;
  v_idx bigint;
  v_line integer;
  v_errors jsonb := '[]'::jsonb;
  v_parsed jsonb := '[]'::jsonb;
  v_projects jsonb := '{}'::jsonb;
  v_seen jsonb := '{}'::jsonb;
  v_key text;
  v_raw text;
  -- Valeurs d'une ligne
  v_project text;
  v_ptype text;
  v_pyear integer;
  v_title text;
  v_ttype text;
  v_feat text;
  v_year integer;
  v_dur integer;
  v_order integer;
  v_cover text;
  v_active boolean;
  v_pkey text;
  v_tkey text;
  v_row_ok boolean;
  -- Correspondance avec l'existant
  v_project_id smallint;
  v_project_entry jsonb;
  v_track public.tracks;
  v_track_id smallint;
  -- Comptes
  v_projects_created integer := 0;
  v_projects_updated integer := 0;
  v_tracks_created integer := 0;
  v_tracks_updated integer := 0;
  v_tracks_unchanged integer := 0;
  v_existing public.projects;
  v_result jsonb;
begin
  perform private.require_admin();

  v_rows := case jsonb_typeof(p_payload)
    when 'array' then p_payload
    when 'object' then p_payload -> 'rows'
  end;
  if v_rows is null or jsonb_typeof(v_rows) <> 'array' then
    raise exception 'HUTE_IMPORT_INVALID' using errcode = 'P0001';
  end if;
  if jsonb_array_length(v_rows) = 0 then
    return jsonb_build_object('ok', false, 'errors',
      jsonb_build_array(jsonb_build_object('line', null, 'field', null, 'issue', 'empty')));
  end if;
  if jsonb_array_length(v_rows) > c_max_rows then
    return jsonb_build_object('ok', false, 'errors',
      jsonb_build_array(jsonb_build_object('line', null, 'field', null, 'issue', 'too_many_rows',
                                           'detail', c_max_rows)));
  end if;

  -- Un seul import à la fois : deux imports simultanés créeraient deux fois le même projet.
  perform pg_advisory_xact_lock(43);

  -- Colonnes inconnues : une faute de frappe dans l'en-tête ferait ignorer toute une colonne.
  for v_key in
    select distinct k
    from jsonb_array_elements(v_rows) e, jsonb_object_keys(case when jsonb_typeof(e) = 'object' then e else '{}' end) k
    where k <> all (c_columns)
    order by k
  loop
    v_errors := v_errors || jsonb_build_object('line', 1, 'field', v_key, 'issue', 'unknown_column');
  end loop;

  -- Passe 1 : validation et correspondance, sans écrire.
  for v_row, v_idx in select e, i from jsonb_array_elements(v_rows) with ordinality as t(e, i) loop
    v_line := v_idx::integer + 1;
    if jsonb_typeof(v_row) <> 'object' then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', null, 'issue', 'invalid_row');
      continue;
    end if;
    if (v_row ->> '_line') ~ '^\d{1,6}$' then
      v_line := (v_row ->> '_line')::integer;
    end if;
    v_row_ok := true;

    -- Projet (facultatif : un morceau sans projet est « Hors projet », RG-CAT-02)
    v_project := private.import_cell(v_row, 'projet');
    if v_project is not null and char_length(v_project) > 120 then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'projet', 'issue', 'too_long', 'detail', 120);
      v_row_ok := false;
    end if;

    v_ptype := lower(private.import_cell(v_row, 'type_projet'));
    if v_ptype is not null and v_ptype not in ('album', 'ep', 'single', 'autre') then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'type_projet', 'issue', 'invalid_value');
      v_row_ok := false;
      v_ptype := null;
    end if;

    v_pyear := null;
    v_raw := private.import_cell(v_row, 'annee_projet');
    if v_raw is not null then
      if v_raw !~ '^\d{4}$' or v_raw::integer not between 1990 and 2100 then
        v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'annee_projet', 'issue', 'out_of_range');
        v_row_ok := false;
      else
        v_pyear := v_raw::integer;
      end if;
    end if;

    if v_project is null and (v_ptype is not null or v_pyear is not null) then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'projet', 'issue', 'required');
      v_row_ok := false;
    end if;

    -- Morceau
    v_title := private.import_cell(v_row, 'titre');
    if v_title is null then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'titre', 'issue', 'required');
      v_row_ok := false;
    elsif char_length(v_title) > 120 then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'titre', 'issue', 'too_long', 'detail', 120);
      v_row_ok := false;
    end if;

    v_ttype := lower(private.import_cell(v_row, 'type_titre'));
    if v_ttype is not null and v_ttype not in ('solo', 'collaboration', 'freestyle', 'autre') then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'type_titre', 'issue', 'invalid_value');
      v_row_ok := false;
      v_ttype := null;
    end if;

    v_feat := private.import_cell(v_row, 'featuring');
    if v_feat is not null and char_length(v_feat) > 160 then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'featuring', 'issue', 'too_long', 'detail', 160);
      v_row_ok := false;
    end if;

    v_year := null;
    v_raw := private.import_cell(v_row, 'annee');
    if v_raw is not null then
      if v_raw !~ '^\d{4}$' or v_raw::integer not between 1990 and 2100 then
        v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'annee', 'issue', 'out_of_range');
        v_row_ok := false;
      else
        v_year := v_raw::integer;
      end if;
    end if;

    -- Durée en secondes (« 225 ») ou en minutes et secondes (« 3:45 »).
    v_dur := null;
    v_raw := private.import_cell(v_row, 'duree_s');
    if v_raw is not null then
      if v_raw ~ '^\d{1,5}$' then
        v_dur := v_raw::integer;
      elsif v_raw ~ '^\d{1,3}:[0-5]\d$' then
        v_dur := split_part(v_raw, ':', 1)::integer * 60 + split_part(v_raw, ':', 2)::integer;
      end if;
      if v_dur is null or v_dur <= 0 then
        v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'duree_s', 'issue', 'invalid_value');
        v_row_ok := false;
        v_dur := null;
      end if;
    end if;

    v_order := null;
    v_raw := private.import_cell(v_row, 'ordre');
    if v_raw is not null then
      if v_raw !~ '^\d{1,6}$' then
        v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'ordre', 'issue', 'invalid_value');
        v_row_ok := false;
      else
        v_order := v_raw::integer;
      end if;
    end if;

    v_cover := private.import_cell(v_row, 'pochette_url');
    if v_cover is not null and v_cover !~ '^https://\S+$' then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'pochette_url', 'issue', 'not_https');
      v_row_ok := false;
    end if;

    v_active := null;
    v_raw := lower(private.import_cell(v_row, 'actif'));
    if v_raw is not null then
      if v_raw in ('oui', 'true', '1') then
        v_active := true;
      elsif v_raw in ('non', 'false', '0') then
        v_active := false;
      else
        v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'actif', 'issue', 'invalid_value');
        v_row_ok := false;
      end if;
    end if;

    -- Projet : retrouvé dans la base, ou créé une seule fois pour tout le fichier.
    v_pkey := case when v_project is null then '' else private.import_key(v_project) end;
    v_project_id := null;
    if v_pkey <> '' then
      v_project_entry := v_projects -> v_pkey;
      if v_project_entry is null then
        select id into v_project_id from public.projects
        where private.import_key(name) = v_pkey order by id limit 1;
        v_project_entry := jsonb_build_object('name', v_project, 'id', v_project_id, 'type', v_ptype,
                                              'year', v_pyear, 'line', v_line);
      else
        v_project_id := (v_project_entry ->> 'id')::smallint;
        if v_ptype is not null and v_project_entry ->> 'type' is not null and v_project_entry ->> 'type' <> v_ptype then
          v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'type_projet', 'issue', 'inconsistent',
                                                     'detail', (v_project_entry ->> 'line')::integer);
          v_row_ok := false;
        elsif v_pyear is not null and (v_project_entry ->> 'year')::integer is distinct from v_pyear
              and v_project_entry ->> 'year' is not null then
          v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'annee_projet', 'issue', 'inconsistent',
                                                     'detail', (v_project_entry ->> 'line')::integer);
          v_row_ok := false;
        end if;
        v_project_entry := v_project_entry
          || jsonb_build_object('type', coalesce(v_project_entry ->> 'type', v_ptype))
          || jsonb_build_object('year', coalesce((v_project_entry ->> 'year')::integer, v_pyear));
      end if;
      v_projects := v_projects || jsonb_build_object(v_pkey, v_project_entry);
    end if;

    if v_title is null then
      continue;
    end if;

    -- Morceau : une seule ligne par (projet, titre) dans le fichier, même si l'une est invalide.
    v_tkey := v_pkey || '|' || private.import_key(v_title);
    if v_seen ? v_tkey then
      v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'titre', 'issue', 'duplicate',
                                                 'detail', (v_seen ->> v_tkey)::integer);
      continue;
    end if;
    v_seen := v_seen || jsonb_build_object(v_tkey, v_line);

    if not v_row_ok then
      continue;
    end if;

    v_track := null;
    if v_pkey = '' or v_project_id is not null then
      select * into v_track from public.tracks
      where project_id is not distinct from v_project_id
        and title_search = lower(private.immutable_unaccent(v_title))
      order by id limit 1;
    end if;
    v_track_id := v_track.id;

    if v_track_id is null then
      if v_ttype is null then
        v_errors := v_errors || jsonb_build_object('line', v_line, 'field', 'type_titre', 'issue', 'required');
        continue;
      end if;
      v_tracks_created := v_tracks_created + 1;
    elsif (coalesce(v_ttype, v_track.track_type), coalesce(v_feat, v_track.featured_artists),
           coalesce(v_year, v_track.release_year), coalesce(v_dur, v_track.duration_seconds),
           coalesce(v_order, v_track.display_order), coalesce(v_cover, v_track.cover_url),
           coalesce(v_active, v_track.is_active))
       is distinct from
          (v_track.track_type, v_track.featured_artists, v_track.release_year,
           v_track.duration_seconds, v_track.display_order, v_track.cover_url, v_track.is_active) then
      v_tracks_updated := v_tracks_updated + 1;
    else
      v_tracks_unchanged := v_tracks_unchanged + 1;
    end if;

    v_parsed := v_parsed || jsonb_build_object(
      'pkey', v_pkey, 'trackId', v_track_id, 'title', v_title, 'type', v_ttype, 'featuring', v_feat,
      'year', v_year, 'duration', v_dur, 'order', v_order, 'cover', v_cover, 'active', v_active
    );
  end loop;

  -- Un projet nouveau a besoin de son type (colonne NOT NULL) ; un projet existant se met à jour.
  for v_key, v_project_entry in select key, value from jsonb_each(v_projects) loop
    if v_project_entry ->> 'id' is null then
      if v_project_entry ->> 'type' is null then
        v_errors := v_errors || jsonb_build_object('line', (v_project_entry ->> 'line')::integer,
                                                   'field', 'type_projet', 'issue', 'required');
      else
        v_projects_created := v_projects_created + 1;
      end if;
    else
      select * into v_existing from public.projects where id = (v_project_entry ->> 'id')::smallint;
      if (coalesce(v_project_entry ->> 'type', v_existing.project_type),
          coalesce((v_project_entry ->> 'year')::smallint, v_existing.release_year))
         is distinct from (v_existing.project_type, v_existing.release_year) then
        v_projects_updated := v_projects_updated + 1;
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 0 then
    select jsonb_agg(e order by (e ->> 'line')::integer nulls first, e ->> 'field')
    into v_errors
    from (select e from jsonb_array_elements(v_errors) e
          order by (e ->> 'line')::integer nulls first, e ->> 'field' limit 200) s;
    return jsonb_build_object('ok', false, 'errors', v_errors);
  end if;

  v_result := jsonb_build_object(
    'ok', true,
    'dryRun', coalesce(p_dry_run, false),
    'projects', jsonb_build_object('created', v_projects_created, 'updated', v_projects_updated),
    'tracks', jsonb_build_object('created', v_tracks_created, 'updated', v_tracks_updated,
                                 'unchanged', v_tracks_unchanged)
  );
  if coalesce(p_dry_run, false) then
    return v_result;
  end if;

  -- Passe 2 : écriture. Chaque ligne écrite passe par private.audit_row (journal).
  for v_key, v_project_entry in select key, value from jsonb_each(v_projects) loop
    if v_project_entry ->> 'id' is null then
      insert into public.projects (name, project_type, release_year)
      values (v_project_entry ->> 'name', v_project_entry ->> 'type', (v_project_entry ->> 'year')::smallint)
      returning id into v_project_id;
      v_projects := jsonb_set(v_projects, array[v_key, 'id'], to_jsonb(v_project_id));
    else
      update public.projects p
      set project_type = coalesce(v_project_entry ->> 'type', p.project_type),
          release_year = coalesce((v_project_entry ->> 'year')::smallint, p.release_year)
      where p.id = (v_project_entry ->> 'id')::smallint
        and (p.project_type, p.release_year) is distinct from
            (coalesce(v_project_entry ->> 'type', p.project_type),
             coalesce((v_project_entry ->> 'year')::smallint, p.release_year));
    end if;
  end loop;

  for v_row in select e from jsonb_array_elements(v_parsed) e loop
    v_project_id := case when v_row ->> 'pkey' = '' then null
                         else (v_projects -> (v_row ->> 'pkey') ->> 'id')::smallint end;
    if v_row ->> 'trackId' is null then
      insert into public.tracks (project_id, title, track_type, featured_artists, release_year,
                                 duration_seconds, display_order, cover_url, is_active)
      values (v_project_id, v_row ->> 'title', v_row ->> 'type', v_row ->> 'featuring',
              (v_row ->> 'year')::smallint, (v_row ->> 'duration')::integer, (v_row ->> 'order')::integer,
              v_row ->> 'cover', coalesce((v_row ->> 'active')::boolean, true));
    else
      update public.tracks t
      set track_type = coalesce(v_row ->> 'type', t.track_type),
          featured_artists = coalesce(v_row ->> 'featuring', t.featured_artists),
          release_year = coalesce((v_row ->> 'year')::smallint, t.release_year),
          duration_seconds = coalesce((v_row ->> 'duration')::integer, t.duration_seconds),
          display_order = coalesce((v_row ->> 'order')::integer, t.display_order),
          cover_url = coalesce(v_row ->> 'cover', t.cover_url),
          is_active = coalesce((v_row ->> 'active')::boolean, t.is_active)
      where t.id = (v_row ->> 'trackId')::smallint
        and (t.track_type, t.featured_artists, t.release_year, t.duration_seconds,
             t.display_order, t.cover_url, t.is_active) is distinct from
            (coalesce(v_row ->> 'type', t.track_type),
             coalesce(v_row ->> 'featuring', t.featured_artists),
             coalesce((v_row ->> 'year')::smallint, t.release_year),
             coalesce((v_row ->> 'duration')::integer, t.duration_seconds),
             coalesce((v_row ->> 'order')::integer, t.display_order),
             coalesce(v_row ->> 'cover', t.cover_url),
             coalesce((v_row ->> 'active')::boolean, t.is_active));
    end if;
  end loop;

  insert into public.admin_actions (admin_id, action, target_table, details)
  values (auth.uid(), 'catalog_import', 'tracks',
          (v_result - 'ok' - 'dryRun') || jsonb_build_object('rows', jsonb_array_length(v_rows)));

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Tableau de bord (UC-19, maquette A2)
-- ---------------------------------------------------------------------------------------------
--
-- Lecture seule, calculée à la demande sur les tables (pas sur l'instantané public : l'admin voit
-- aussi les classements sous les seuils de publication). Heures et jours en heure d'Abidjan.
--
-- Réponse :
--   { computedAt, timezone,
--     campaign: { isOpen, opensAt, closesAt },
--     totals: { participations, excluded, pending, shares },
--     byDay: [ { day: 'AAAA-MM-JJ', participations, excluded } ],
--     byHour: [ { hour: 0..23, participations } ]                       (24 entrées)
--     composeDuration: { samples, median, q1, q3 }                      (secondes, D-2)
--     shares: { whatsapp, native, download, copy },
--     topTracks: [ { id, title, selections, firstPositions } ]          (10 au plus)
--     topGuests: [ { id, name, selections } ] }                         (5 au plus)

create or replace function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_tz constant text := 'Africa/Abidjan';
  v_settings public.campaign_settings;
begin
  perform private.require_admin();
  select * into v_settings from public.campaign_settings where id = 1;

  return jsonb_build_object(
    'computedAt', now(),
    'timezone', c_tz,
    'campaign', jsonb_build_object(
      'isOpen', coalesce(private.campaign_is_open(v_settings), false),
      'opensAt', v_settings.opens_at,
      'closesAt', v_settings.closes_at
    ),
    'totals', (
      select jsonb_build_object(
        'participations', count(*) filter (where status = 'valid'),
        'excluded', count(*) filter (where status = 'excluded'),
        'pending', count(*) filter (where status = 'valid' and not counted),
        'shares', (select coalesce(sum(count), 0) from public.share_counters)
      )
      from public.playlists
    ),
    'byDay', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'participations', d.valid, 'excluded', d.excluded)
                       order by d.day)
      from (
        select to_char(created_at at time zone c_tz, 'YYYY-MM-DD') as day,
               count(*) filter (where status = 'valid') as valid,
               count(*) filter (where status = 'excluded') as excluded
        from public.playlists
        group by 1
      ) d
    ), '[]'::jsonb),
    'byHour', (
      select jsonb_agg(jsonb_build_object('hour', h.hour, 'participations', coalesce(c.n, 0)) order by h.hour)
      from generate_series(0, 23) as h(hour)
      left join (
        select extract(hour from created_at at time zone c_tz)::integer as hour, count(*) as n
        from public.playlists
        where status = 'valid'
        group by 1
      ) c on c.hour = h.hour
    ),
    'composeDuration', (
      select jsonb_build_object(
        'samples', count(compose_duration_s),
        'median', round(percentile_cont(0.5) within group (order by compose_duration_s))::integer,
        'q1', round(percentile_cont(0.25) within group (order by compose_duration_s))::integer,
        'q3', round(percentile_cont(0.75) within group (order by compose_duration_s))::integer
      )
      from public.playlists
      where status = 'valid' and compose_duration_s is not null
    ),
    'shares', (select jsonb_object_agg(channel, count) from public.share_counters),
    'topTracks', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'selections', r.selections,
                                          'firstPositions', r.first_positions)
                       order by r.selections desc, r.first_positions desc, r.title_search, r.id)
      from (
        select t.id, t.title, t.title_search, s.selections, s.first_positions
        from public.track_stats s join public.tracks t on t.id = s.track_id
        where s.selections > 0
        order by s.selections desc, s.first_positions desc, t.title_search, t.id
        limit 10
      ) r
    ), '[]'::jsonb),
    'topGuests', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.artist_name, 'selections', r.selections)
                       order by r.selections desc, r.sort_key, r.id)
      from (
        select g.id, g.artist_name, s.selections, lower(private.immutable_unaccent(g.artist_name)) as sort_key
        from public.guest_stats s join public.guests g on g.id = s.guest_id
        where s.selections > 0
        order by s.selections desc, sort_key, g.id
        limit 5
      ) r
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function private.import_cell(jsonb, text) from public;
revoke all on function private.import_key(text) from public;
revoke all on function public.admin_import_catalog(jsonb, boolean) from public, anon, authenticated, service_role;
revoke all on function public.admin_dashboard() from public, anon, authenticated, service_role;

-- authenticated peut appeler ; chaque procédure vérifie is_admin() elle-même.
grant execute on function public.admin_import_catalog(jsonb, boolean) to authenticated;
grant execute on function public.admin_dashboard() to authenticated;
