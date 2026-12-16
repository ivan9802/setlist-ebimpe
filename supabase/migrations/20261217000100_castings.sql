-- DEF-36 : le casting fait sans set-list (/casting) est compté. Participation à part : une table
-- dédiée, une fonction d'écriture appelée par le Worker seul (ADR-005, ADR-007), et le classement
-- des guests de la tribune qui additionne set-lists et castings.
--
-- Minimisation : ni pseudo ni autre donnée personnelle. Le pseudo reste écrit sur la carte, sur le
-- téléphone ; la base ne reçoit que les guests choisis, dans l'ordre, et une clé d'idempotence.
-- Étendre puis contracter : aucune table, colonne ni fonction existante n'est retirée.

create table public.castings (
  id bigint generated always as identity primary key,
  guest_ids smallint[] not null check (cardinality(guest_ids) >= 1),
  status text not null default 'valid' check (status in ('valid', 'excluded')),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  -- RG-VAL-03 : une clé ne compte qu'une fois ; une nouvelle clé est un nouveau casting.
  constraint castings_idempotency unique (idempotency_key)
);

alter table public.castings enable row level security;
revoke all on public.castings from anon, authenticated, service_role;
grant select on public.castings to authenticated;
create policy castings_admin_select on public.castings
  for select to authenticated using (public.is_admin());

-- Écriture publique, appelée par le Worker après Turnstile, limite de débit et champ piège.
create or replace function public.submit_casting(
  p_guest_ids smallint[],
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_settings public.campaign_settings;
  v_bad_guests smallint[];
  v_id bigint;
begin
  if p_idempotency_key is null then
    raise exception 'HUTE_IDEMPOTENCY_INVALID' using errcode = 'P0001';
  end if;

  -- Une répétition (réseau coupé, double appui) ne compte pas deux fois, même campagne fermée.
  if exists (select 1 from public.castings c where c.idempotency_key = p_idempotency_key) then
    return jsonb_build_object('created', false);
  end if;

  -- Campagne ouverte (RG-CAM-01), lue sous verrou partagé.
  select * into v_settings from public.campaign_settings where id = 1 for share;
  if not found or not private.campaign_is_open(v_settings) then
    raise exception 'HUTE_CLOSED' using errcode = 'P0001';
  end if;

  -- De 1 à la limite réglée par l'admin, sans doublon ni valeur vide (comme une set-list).
  if p_guest_ids is null
     or cardinality(p_guest_ids) < 1
     or cardinality(p_guest_ids) > v_settings.max_guests
     or array_position(p_guest_ids, null) is not null
     or cardinality(p_guest_ids) <> (select count(distinct x) from unnest(p_guest_ids) as x) then
    raise exception 'HUTE_GUESTS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'guestIds')::text;
  end if;

  -- Guests existants et actifs à cet instant (RG-GST-04).
  select coalesce(array_agg(x order by x), '{}') into v_bad_guests
  from unnest(p_guest_ids) as x
  where not exists (select 1 from public.guests g where g.id = x and g.is_active);
  if cardinality(v_bad_guests) > 0 then
    raise exception 'HUTE_INACTIVE_ITEMS' using errcode = 'P0001',
      detail = jsonb_build_object('trackIds', '[]'::jsonb, 'guestIds', to_jsonb(v_bad_guests))::text;
  end if;

  insert into public.castings (guest_ids, idempotency_key)
  values (p_guest_ids, p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  -- null : une requête concurrente avec la même clé vient d'être enregistrée.
  return jsonb_build_object('created', v_id is not null);
end;
$$;

revoke all on function public.submit_casting(smallint[], uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_casting(smallint[], uuid) to service_role;

-- Instantané public : comme la version des duos (20261210000100), avec les castings.
-- - totals.castings : castings valides ;
-- - guests : sélections des set-lists + des castings, pourcentage sur set-lists + castings, visible
--   dès 10 participations des deux sortes (RG-RES-04 appliqué à ce classement) ;
-- - titres, ouvertures, duos et projets : set-lists seules, seuils inchangés.
-- shortcut: castings comptés en entier à chaque passage (pas de table incrémentale) ; suffisant
-- jusqu'à ~100 000 castings, passer à une table casting_guest_stats au-delà.
create or replace function private.build_stats_snapshot()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_participations integer;
  v_castings integer;
  v_selections integer;
  v_payload jsonb;
begin
  select count(*) into v_participations from public.playlists where status = 'valid' and counted;
  select coalesce(sum(selections), 0) into v_selections from public.track_stats;
  select count(*) into v_castings from public.castings where status = 'valid';

  v_payload := jsonb_build_object(
    'computedAt', now(),
    'totals', jsonb_build_object('participations', v_participations, 'trackSelections', v_selections,
                                 'castings', v_castings),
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

  if v_participations + v_castings >= 10 then
    v_payload := v_payload || jsonb_build_object(
      'guests', (
        select coalesce(jsonb_agg(
          jsonb_build_object(
            'guestId', g.id,
            'name', g.artist_name,
            'selections', r.selections,
            'percent', round(r.selections * 100.0 / (v_participations + v_castings), 1)
          )
          order by r.selections desc, lower(private.immutable_unaccent(g.artist_name)), g.id
        ), '[]'::jsonb)
        from (
          select u.guest_id, sum(u.selections)::integer as selections
          from (
            select s.guest_id, s.selections from public.guest_stats s
            union all
            select x.guest_id, count(*)::integer
            from public.castings c, unnest(c.guest_ids) as x(guest_id)
            where c.status = 'valid'
            group by x.guest_id
          ) as u
          group by u.guest_id
        ) as r
        join public.guests g on g.id = r.guest_id
        where r.selections > 0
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


revoke all on function private.build_stats_snapshot() from public;
