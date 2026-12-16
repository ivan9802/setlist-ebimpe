-- Guests désactivés (sans portrait autorisé) : retirés du top guests et du top des duos.
-- Les choix restent comptés en base (guest_stats, duo_stats, castings) et le pourcentage garde
-- le même dénominateur (set-lists + castings) ; seul l'affichage public les écarte. Un guest
-- réactivé réapparaît au prochain instantané. Reprise de 20261217000100_castings.sql, deux
-- filtres « g.is_active » en plus.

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
          where d.selections > 0 and g.is_active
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
        where r.selections > 0 and g.is_active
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
