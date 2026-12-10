-- Moteur de défis configurables, sprint 1 (ADR-017 à ADR-019, docs/audit/evolution-moteur-defis.md).
-- Migration additive : le Worker et la SPA en place continuent de fonctionner (un vote à une option
-- reste accepté par submit_challenge_response, les anciens champs restent dans les réponses).
-- 1. challenges gagne kind = 'poll', la source des réponses et les bornes de sélection.
-- 2. Une participation porte une ou plusieurs options (challenge_response_items).
-- 3. Compteurs tenus dans la transaction du vote (challenge_option_stats, challenge_vote_totals) :
--    les résultats d'un vote se lisent sans attendre pg_cron.
-- 4. Lectures publiques et procédures admin étendues ; résultats et évolution pour l'admin.

-- ---------------------------------------------------------------------------------------------
-- 1. Configuration d'un défi
-- ---------------------------------------------------------------------------------------------

alter table public.challenges drop constraint challenges_kind_check;
alter table public.challenges
  add constraint challenges_kind_check
    check (kind in ('setlist', 'guest_duel', 'entrance_song', 'poll')),
  add column answer_source text
    constraint challenges_answer_source_check check (answer_source in ('tracks', 'guests')),
  add column min_selections smallint,
  add column max_selections smallint;

comment on column public.challenges.answer_source is
  'ADR-017 : catalogue des options (tracks ou guests) ; null pour un défi setlist. Figé à la publication.';
comment on column public.challenges.min_selections is
  'ADR-017 : nombre minimal d''options par participation ; choix unique si max_selections = 1.';
comment on column public.challenges.max_selections is
  'ADR-017 : nombre maximal d''options par participation ; ne dépasse pas le nombre d''options publiées.';

-- Reprise des votes existants : un duel est un choix unique de guests, une chanson d'entrée un
-- choix unique de titres. Passe par audit_row (origine « sql ») ; type et série ne changent pas.
update public.challenges
set answer_source = case kind when 'guest_duel' then 'guests' else 'tracks' end,
    min_selections = 1,
    max_selections = 1
where kind <> 'setlist';

alter table public.challenges
  add constraint challenges_selection_check check (
    case
      when kind = 'setlist' then
        answer_source is null and min_selections is null and max_selections is null
      else
        answer_source is not null
        and min_selections between 1 and 60
        and max_selections between min_selections and 60
        and (kind <> 'guest_duel' or (answer_source = 'guests' and max_selections = 1))
        and (kind <> 'entrance_song' or (answer_source = 'tracks' and max_selections = 1))
    end
  );

-- Valeurs par défaut d'un vote, et configuration figée dès la publication, même par SQL direct.
create or replace function private.challenges_guard_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.series_key := coalesce(new.series_key, new.kind);
  if new.kind <> 'setlist' then
    new.answer_source := coalesce(new.answer_source,
      case new.kind when 'guest_duel' then 'guests' when 'entrance_song' then 'tracks' end);
    new.min_selections := coalesce(new.min_selections, 1);
    new.max_selections := coalesce(new.max_selections, new.min_selections);
  end if;
  if tg_op = 'UPDATE' and old.state <> 'draft'
     and (new.kind, new.series_key, new.answer_source, new.min_selections, new.max_selections)
         is distinct from
         (old.kind, old.series_key, old.answer_source, old.min_selections, old.max_selections) then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'kind')::text;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 2. Options : jusqu'à 60 (toute la liste des guests), cible fixée par la source
-- ---------------------------------------------------------------------------------------------

alter table public.challenge_options drop constraint challenge_options_position_check;
alter table public.challenge_options
  add constraint challenge_options_position_check check (position between 1 and 60);

create or replace function private.challenge_options_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_challenge public.challenges;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select * into v_challenge from public.challenges where id = old.challenge_id;
    if v_challenge.state <> 'draft' then
      raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'options')::text;
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  select * into v_challenge from public.challenges where id = new.challenge_id;
  if found and v_challenge.state <> 'draft' then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'options')::text;
  end if;
  -- coalesce : un défi setlist (source nulle) n'accepte aucune option.
  if found and not coalesce(
       (v_challenge.answer_source = 'guests' and new.guest_id is not null)
    or (v_challenge.answer_source = 'tracks' and new.track_id is not null), false
  ) then
    raise exception 'HUTE_CHALLENGE_OPTIONS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'options')::text;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. Participations à plusieurs choix et compteurs (ADR-018)
-- ---------------------------------------------------------------------------------------------

-- Étendre : option_id n'est plus rempli que pour un choix unique (lecture par les anciens clients).
-- Les choix font foi dans challenge_response_items. Retrait de la colonne : contraction ultérieure.
alter table public.challenge_responses alter column option_id drop not null;
alter table public.challenge_responses
  add constraint challenge_responses_id_challenge unique (id, challenge_id);

-- Les deux clés composites garantissent qu'une sélection ne mélange jamais deux défis.
create table public.challenge_response_items (
  response_id bigint not null,
  challenge_id smallint not null,
  option_id integer not null,
  primary key (response_id, option_id),
  constraint challenge_response_items_response_fk foreign key (response_id, challenge_id)
    references public.challenge_responses (id, challenge_id) on delete restrict,
  constraint challenge_response_items_option_fk foreign key (option_id, challenge_id)
    references public.challenge_options (id, challenge_id) on delete restrict
);

create index challenge_response_items_challenge_idx
  on public.challenge_response_items (challenge_id, option_id);

-- Comme une participation : une sélection ne change jamais et ne disparaît pas.
create or replace function private.challenge_response_items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'HUTE_RESPONSE_IMMUTABLE' using errcode = 'P0001';
end;
$$;

create trigger challenge_response_items_guard before update or delete on public.challenge_response_items
  for each row execute function private.challenge_response_items_guard();

-- Totaux d'un vote : participations valides et exclues, sélections des participations valides.
-- Le total ne se déduit plus de la somme des options dès qu'une participation en porte plusieurs.
create table public.challenge_vote_totals (
  challenge_id smallint primary key references public.challenges (id) on delete restrict,
  participations integer not null default 0 check (participations >= 0),
  excluded integer not null default 0 check (excluded >= 0),
  selections integer not null default 0 check (selections >= 0),
  updated_at timestamptz not null default now()
);

alter table public.challenge_response_items enable row level security;
alter table public.challenge_vote_totals enable row level security;
revoke all on public.challenge_response_items, public.challenge_vote_totals
  from anon, authenticated, service_role;
grant select on public.challenge_response_items, public.challenge_vote_totals to authenticated;
create policy challenge_response_items_admin_select on public.challenge_response_items
  for select to authenticated using (public.is_admin());
create policy challenge_vote_totals_admin_select on public.challenge_vote_totals
  for select to authenticated using (public.is_admin());

-- Reprise : une sélection par participation existante.
insert into public.challenge_response_items (response_id, challenge_id, option_id)
select r.id, r.challenge_id, r.option_id
from public.challenge_responses r
where r.option_id is not null;

-- Recalcul des compteurs de votes depuis les sélections (source de vérité). Appelé par
-- refresh_stats_full et par cette migration, sous le verrou 42.
create or replace function private.recount_votes()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- « where true » : pg-safeupdate (requêtes de l'API) refuse un DELETE sans WHERE.
  delete from public.challenge_option_stats where true;
  delete from public.challenge_vote_totals where true;

  insert into public.challenge_option_stats (challenge_id, option_id, responses)
  select i.challenge_id, i.option_id, count(*)
  from public.challenge_response_items i
  join public.challenge_responses r on r.id = i.response_id
  where r.status = 'valid'
  group by i.challenge_id, i.option_id;

  insert into public.challenge_vote_totals (challenge_id, participations, excluded, selections)
  select r.challenge_id,
         count(*) filter (where r.status = 'valid'),
         count(*) filter (where r.status = 'excluded'),
         coalesce(sum(n.items) filter (where r.status = 'valid'), 0)
  from public.challenge_responses r
  cross join lateral (
    select count(*) as items from public.challenge_response_items i where i.response_id = r.id
  ) as n
  group by r.challenge_id;

  -- Tout vote valide est compté : refresh_stats n'a plus de vote en attente à traiter.
  update public.challenge_responses set counted = (status = 'valid')
  where counted is distinct from (status = 'valid');
end;
$$;

select pg_advisory_xact_lock(42);
select private.recount_votes();

-- ---------------------------------------------------------------------------------------------
-- 4. Participation (ADR-016, ADR-018)
-- ---------------------------------------------------------------------------------------------

-- Ordre : idempotence (une clé connue renvoie la participation enregistrée, même défi clos), défi
-- de vote actif, forme de la sélection, bornes, appartenance des options, insertion et compteurs
-- dans la même transaction. Verrous des compteurs toujours pris dans le même ordre (options par
-- identifiant, puis total) pour que deux votes concurrents ne s'interbloquent pas.
create or replace function public.submit_challenge_response_v2(
  p_challenge_id integer,
  p_option_ids integer[],
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_challenge public.challenges;
  v_response bigint;
  v_count integer := coalesce(cardinality(p_option_ids), 0);
begin
  if p_idempotency_key is null then
    raise exception 'HUTE_IDEMPOTENCY_INVALID' using errcode = 'P0001';
  end if;
  if p_challenge_id is null or p_challenge_id not between 1 and 32767 then
    raise exception 'HUTE_CHALLENGE_CLOSED' using errcode = 'P0001';
  end if;

  select r.id into v_response
  from public.challenge_responses r
  where r.challenge_id = p_challenge_id and r.idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('optionIds', private.response_option_ids(v_response), 'created', false);
  end if;

  -- Une clôture concurrente (for update) attend la fin de cette insertion.
  select * into v_challenge from public.challenges where id = p_challenge_id for share;
  if not found or v_challenge.kind = 'setlist' or private.challenge_status(v_challenge) <> 'active' then
    raise exception 'HUTE_CHALLENGE_CLOSED' using errcode = 'P0001';
  end if;

  if array_position(p_option_ids, null) is not null
     or v_count <> (select count(distinct x) from unnest(p_option_ids) as x) then
    raise exception 'HUTE_OPTION_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'optionIds')::text;
  end if;
  if v_count not between v_challenge.min_selections and v_challenge.max_selections then
    raise exception 'HUTE_SELECTION_COUNT' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'optionIds',
                                  'min', v_challenge.min_selections,
                                  'max', v_challenge.max_selections)::text;
  end if;
  if v_count <> (select count(*) from public.challenge_options o
                 where o.challenge_id = p_challenge_id and o.id = any (p_option_ids)) then
    raise exception 'HUTE_OPTION_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'optionIds')::text;
  end if;

  insert into public.challenge_responses (challenge_id, option_id, idempotency_key, counted)
  values (p_challenge_id, case when v_count = 1 then p_option_ids[1] end, p_idempotency_key, true)
  on conflict (challenge_id, idempotency_key) do nothing
  returning id into v_response;

  if v_response is null then
    -- Une requête concurrente avec la même clé vient d'être enregistrée.
    select r.id into v_response
    from public.challenge_responses r
    where r.challenge_id = p_challenge_id and r.idempotency_key = p_idempotency_key;
    return jsonb_build_object('optionIds', private.response_option_ids(v_response), 'created', false);
  end if;

  insert into public.challenge_response_items (response_id, challenge_id, option_id)
  select v_response, p_challenge_id, x from unnest(p_option_ids) as x;

  insert into public.challenge_option_stats as os (challenge_id, option_id, responses)
  select p_challenge_id, x, 1 from unnest(p_option_ids) as x order by x
  on conflict (challenge_id, option_id) do update set responses = os.responses + 1;

  insert into public.challenge_vote_totals as t (challenge_id, participations, selections)
  values (p_challenge_id, 1, v_count)
  on conflict (challenge_id) do update
    set participations = t.participations + 1,
        selections = t.selections + excluded.selections,
        updated_at = now();

  return jsonb_build_object('optionIds', private.response_option_ids(v_response), 'created', true);
end;
$$;

-- Choix d'une participation, dans l'ordre des options du défi.
create or replace function private.response_option_ids(p_response bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(i.option_id order by o.position), '[]'::jsonb)
  from public.challenge_response_items i
  join public.challenge_options o on o.id = i.option_id
  where i.response_id = p_response
$$;

-- Contrat historique (un seul optionId), gardé pour le Worker en place pendant la transition.
create or replace function public.submit_challenge_response(
  p_challenge_id integer,
  p_option_id integer,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  v_result := public.submit_challenge_response_v2(p_challenge_id, array[p_option_id], p_idempotency_key);
  return jsonb_build_object('optionId', (v_result -> 'optionIds' ->> 0)::integer,
                            'created', v_result -> 'created');
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 5. Résultats (ADR-019) : lus dans les compteurs, sans instantané ni pg_cron
-- ---------------------------------------------------------------------------------------------

-- Résultats publics d'un vote. Sous 10 participations valides (DEF-3), seul le total est public.
-- percent : part des participations qui ont choisi l'option (DEF-18) ; en choix multiple, la
-- somme dépasse 100. Lecture de 60 lignes au plus : jamais de comptage des participations.
create or replace function private.vote_stats_payload(p_id smallint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_challenge public.challenges;
  v_total integer;
  v_selections integer;
  v_options jsonb;
begin
  select * into v_challenge from public.challenges where id = p_id;
  select coalesce(max(t.participations), 0), coalesce(max(t.selections), 0)
  into v_total, v_selections
  from public.challenge_vote_totals t where t.challenge_id = p_id;

  if v_total >= 10 then
    select coalesce(jsonb_agg(
             jsonb_build_object(
               'optionId', o.id,
               'label', coalesce(g.artist_name, t.title),
               'responses', coalesce(s.responses, 0),
               'percent', round(coalesce(s.responses, 0) * 100.0 / v_total, 1)
             ) order by o.position
           ), '[]'::jsonb)
    into v_options
    from public.challenge_options o
    left join public.challenge_option_stats s on s.challenge_id = p_id and s.option_id = o.id
    left join public.guests g on g.id = o.guest_id
    left join public.tracks t on t.id = o.track_id
    where o.challenge_id = p_id;
  end if;

  return jsonb_build_object(
    'challengeId', p_id,
    'computedAt', now(),
    'kind', v_challenge.kind,
    'answerSource', v_challenge.answer_source,
    'minSelections', v_challenge.min_selections,
    'maxSelections', v_challenge.max_selections,
    'totals', jsonb_build_object('participations', v_total, 'trackSelections', 0,
                                 'selections', v_selections),
    'top', null,
    'ranking', null,
    'guests', null,
    'options', v_options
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
  select case
    when c.kind <> 'setlist' then private.vote_stats_payload(c.id)
    else coalesce(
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
  end
  from public.challenges c
  left join public.challenge_stats_snapshot s on s.challenge_id = c.id
  where p_id between 1 and 32767
    and c.id = p_id
    and c.state = 'scheduled'
$$;

-- Recalcul complet : celui du sprint 1 des votes, les votes recomptés depuis les sélections.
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

  perform private.recount_votes();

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
-- 6. Lectures publiques
-- ---------------------------------------------------------------------------------------------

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
    'kind', p_challenge.kind,
    'answerSource', p_challenge.answer_source,
    'minSelections', p_challenge.min_selections,
    'maxSelections', p_challenge.max_selections,
    'selectionMode', case when p_challenge.kind = 'setlist' then null
                          when p_challenge.max_selections = 1 then 'single' else 'multiple' end,
    'startsAt', p_challenge.starts_at,
    'endsAt', p_challenge.ends_at,
    'status', private.challenge_status(p_challenge),
    'participations', case
      when p_challenge.kind = 'setlist' then coalesce((
        select (s.payload -> 'totals' ->> 'participations')::integer
        from public.challenge_stats_snapshot s
        where s.challenge_id = p_challenge.id
      ), 0)
      else coalesce((
        select t.participations from public.challenge_vote_totals t
        where t.challenge_id = p_challenge.id
      ), 0)
    end
  )
$$;

-- Options d'un vote publié et sa règle : la page de participation n'a besoin que de cet appel.
create or replace function public.get_challenge_options(p_id integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'challengeId', c.id,
    'kind', c.kind,
    'title', c.title,
    'description', c.description,
    'answerSource', c.answer_source,
    'minSelections', c.min_selections,
    'maxSelections', c.max_selections,
    'selectionMode', case when c.max_selections = 1 then 'single' else 'multiple' end,
    'options', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', o.id,
                 'position', o.position,
                 'guestId', o.guest_id,
                 'trackId', o.track_id,
                 'label', coalesce(g.artist_name, t.title),
                 'detail', case when o.guest_id is not null then g.category else p.name end
               ) order by o.position
             )
      from public.challenge_options o
      left join public.guests g on g.id = o.guest_id
      left join public.tracks t on t.id = o.track_id
      left join public.projects p on p.id = t.project_id
      where o.challenge_id = c.id
    ), '[]'::jsonb)
  )
  from public.challenges c
  where p_id between 1 and 32767
    and c.id = p_id
    and c.state = 'scheduled'
    and c.kind <> 'setlist'
$$;

-- ---------------------------------------------------------------------------------------------
-- 7. Administration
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
    'kind', p_challenge.kind,
    'seriesKey', p_challenge.series_key,
    'answerSource', p_challenge.answer_source,
    'minSelections', p_challenge.min_selections,
    'maxSelections', p_challenge.max_selections,
    'state', p_challenge.state,
    'status', private.challenge_status(p_challenge),
    'startsAt', p_challenge.starts_at,
    'endsAt', p_challenge.ends_at,
    'createdAt', p_challenge.created_at,
    'participations', case
      when p_challenge.kind = 'setlist' then (
        select jsonb_build_object(
          'valid', count(*) filter (where pl.status = 'valid'),
          'excluded', count(*) filter (where pl.status = 'excluded')
        )
        from public.playlists pl
        where pl.challenge_id = p_challenge.id
      )
      else (
        select jsonb_build_object(
          'valid', count(*) filter (where r.status = 'valid'),
          'excluded', count(*) filter (where r.status = 'excluded')
        )
        from public.challenge_responses r
        where r.challenge_id = p_challenge.id
      )
    end,
    'options', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', o.id,
                 'position', o.position,
                 'guestId', o.guest_id,
                 'trackId', o.track_id,
                 'label', coalesce(g.artist_name, t.title)
               ) order by o.position
             )
      from public.challenge_options o
      left join public.guests g on g.id = o.guest_id
      left join public.tracks t on t.id = o.track_id
      where o.challenge_id = p_challenge.id
    ), '[]'::jsonb)
  )
$$;

-- Remplacée et non surchargée : deux signatures compatibles rendraient l'appel PostgREST ambigu.
drop function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz, text, text, text);

-- Règles des votes, plus la source et les bornes : libres sur un brouillon, figées ensuite. Sans
-- p_kind, une modification garde la configuration du défi (un admin d'avant le moteur). DEF-19 :
-- on ne crée plus de guest_duel ni d'entrance_song, mais leurs brouillons restent modifiables.
-- Changer le type ou la source d'un brouillon retire ses options, devenues sans objet.
create or replace function public.admin_save_challenge(
  p_id integer,
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_focus text default 'tracks',
  p_kind text default null,
  p_series_key text default null,
  p_answer_source text default null,
  p_min_selections integer default null,
  p_max_selections integer default null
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
  v_kind text;
  v_series text;
  v_same_kind boolean;
  v_source text;
  v_min integer;
  v_max integer;
begin
  perform private.require_admin();

  if v_focus not in ('tracks', 'guests') then
    raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'focus')::text;
  end if;

  if p_id is not null then
    select * into v_row from public.challenges where id = p_id for update;
    if not found then
      raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  -- Un défi publié garde son type : refus « verrouillé » avant toute autre vérification.
  if v_row.state is distinct from 'draft' and p_id is not null
     and p_kind is not null and p_kind <> v_row.kind then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'kind')::text;
  end if;

  v_kind := coalesce(p_kind, v_row.kind, 'setlist');
  v_same_kind := v_kind = v_row.kind;
  v_series := coalesce(p_series_key, case when p_kind is null then v_row.series_key end, v_kind);
  if v_kind not in ('setlist', 'guest_duel', 'entrance_song', 'poll')
     or (v_kind in ('guest_duel', 'entrance_song') and v_same_kind is not true) then
    raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'kind')::text;
  end if;
  if v_series !~ '^[a-z0-9_-]{1,40}$' or (v_kind = 'setlist' and v_series <> 'setlist') then
    raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'seriesKey')::text;
  end if;

  if v_kind <> 'setlist' then
    v_source := coalesce(p_answer_source, case when v_same_kind then v_row.answer_source end);
    v_min := coalesce(p_min_selections, case when v_same_kind then v_row.min_selections end, 1);
    v_max := coalesce(p_max_selections, case when v_same_kind then v_row.max_selections end, v_min);
    if v_source is null or v_source not in ('tracks', 'guests')
       or (v_kind = 'guest_duel' and v_source <> 'guests')
       or (v_kind = 'entrance_song' and v_source <> 'tracks') then
      raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'answerSource')::text;
    end if;
    if v_min not between 1 and 60 then
      raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'minSelections')::text;
    end if;
    if v_max not between v_min and 60 or (v_kind in ('guest_duel', 'entrance_song') and v_max <> 1) then
      raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'maxSelections')::text;
    end if;
  end if;

  if p_id is null then
    perform private.challenge_check_input(p_title, p_description, p_starts_at, p_ends_at, false);
    insert into public.challenges (title, description, starts_at, ends_at, focus, kind, series_key,
                                   answer_source, min_selections, max_selections)
    values (btrim(p_title), btrim(p_description), p_starts_at, p_ends_at, v_focus, v_kind, v_series,
            v_source, v_min, v_max)
    returning * into v_row;
    return private.challenge_admin_json(v_row);
  end if;

  v_status := private.challenge_status(v_row);

  if v_status in ('completed', 'cancelled') then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001';
  end if;

  if v_status <> 'draft'
     and (v_kind, v_series, v_source, v_min, v_max) is distinct from
         (v_row.kind, v_row.series_key, v_row.answer_source, v_row.min_selections::integer,
          v_row.max_selections::integer) then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'kind')::text;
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
    if v_kind <> v_row.kind or v_source is distinct from v_row.answer_source then
      delete from public.challenge_options where challenge_id = p_id;
    end if;
  end if;

  begin
    update public.challenges
    set title = btrim(p_title), description = btrim(p_description),
        starts_at = p_starts_at, ends_at = p_ends_at, focus = v_focus,
        kind = v_kind, series_key = v_series,
        answer_source = v_source, min_selections = v_min, max_selections = v_max
    where id = p_id
    returning * into v_row;
  exception
    when exclusion_violation then
      raise exception 'HUTE_CHALLENGE_OVERLAP' using errcode = 'P0001';
  end;
  return private.challenge_admin_json(v_row);
end;
$$;

-- Remplace les options d'un brouillon de vote, dans l'ordre reçu (l'ordre donne position) :
-- [{ "guestId": 3 }, …] ou [{ "trackId": 12 }, …]. 60 au plus, 2 pour un duel. Journalisé.
create or replace function public.admin_set_challenge_options(p_id integer, p_options jsonb)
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
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'options')::text;
  end if;
  if v_row.kind = 'setlist'
     or jsonb_typeof(p_options) is distinct from 'array'
     or jsonb_array_length(p_options) > (case v_row.kind when 'guest_duel' then 2 else 60 end)
     or exists (select 1 from jsonb_array_elements(p_options) as e
                where jsonb_typeof(e) <> 'object') then
    raise exception 'HUTE_CHALLENGE_OPTIONS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'options')::text;
  end if;

  delete from public.challenge_options where challenge_id = p_id;
  begin
    insert into public.challenge_options (challenge_id, guest_id, track_id, position)
    select p_id, (x.e ->> 'guestId')::smallint, (x.e ->> 'trackId')::smallint, x.n::smallint
    from jsonb_array_elements(p_options) with ordinality as x(e, n);
  exception
    when unique_violation or foreign_key_violation or check_violation
         or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'HUTE_CHALLENGE_OPTIONS_INVALID' using errcode = 'P0001',
        detail = jsonb_build_object('field', 'options')::text;
  end;

  insert into public.admin_actions (admin_id, action, target_table, target_id, details)
  values (auth.uid(), 'challenge_options', 'challenges', p_id::text,
          jsonb_build_object('options', p_options));

  return private.challenge_admin_json(v_row);
end;
$$;

-- Brouillon → programmé. Un vote demande de 2 à 60 options actives de sa source (2 pour un duel),
-- et au moins autant d'options que max_selections.
create or replace function public.admin_publish_challenge(p_id integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.challenges;
  v_count integer;
  v_ok integer;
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

  select count(*),
         count(*) filter (where
              (v_row.answer_source = 'guests' and coalesce(g.is_active, false))
           or (v_row.answer_source = 'tracks' and o.track_id is not null
               and private.track_is_available(o.track_id)))
  into v_count, v_ok
  from public.challenge_options o
  left join public.guests g on g.id = o.guest_id
  where o.challenge_id = p_id;
  if v_count <> v_ok
     or v_count < (case v_row.kind when 'setlist' then 0 else 2 end)
     or v_count > (case v_row.kind when 'setlist' then 0 when 'guest_duel' then 2 else 60 end) then
    raise exception 'HUTE_CHALLENGE_OPTIONS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'options')::text;
  end if;
  if v_row.kind <> 'setlist' and v_row.max_selections > v_count then
    raise exception 'HUTE_CHALLENGE_OPTIONS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'maxSelections')::text;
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

-- Exclusion d'une participation (fraude) : retirée des compteurs dans la même transaction, avec
-- toutes ses sélections, et journalisée. Une participation déjà exclue reste exclue.
create or replace function public.admin_exclude_response(p_id bigint, p_comment text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_response public.challenge_responses;
  v_option integer;
  v_items integer;
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(42);

  select * into v_response from public.challenge_responses where id = p_id for update;
  if not found then
    raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_response.status = 'excluded' then
    return jsonb_build_object('id', p_id, 'status', 'excluded');
  end if;

  update public.challenge_responses
  set status = 'excluded', excluded_at = now(), counted = false
  where id = p_id;

  select count(*) into v_items from public.challenge_response_items where response_id = p_id;
  if v_response.counted then
    -- Même ordre de verrouillage que submit_challenge_response_v2.
    for v_option in
      select i.option_id from public.challenge_response_items i
      where i.response_id = p_id order by i.option_id
    loop
      update public.challenge_option_stats
      set responses = responses - 1
      where challenge_id = v_response.challenge_id and option_id = v_option;
    end loop;
  end if;

  insert into public.challenge_vote_totals as t (challenge_id, excluded)
  values (v_response.challenge_id, 1)
  on conflict (challenge_id) do update
    set participations = t.participations - (case when v_response.counted then 1 else 0 end),
        selections = t.selections - (case when v_response.counted then v_items else 0 end),
        excluded = t.excluded + 1,
        updated_at = now();

  insert into public.admin_actions (admin_id, action, target_table, target_id, details)
  values (auth.uid(), 'response_exclude', 'challenge_responses', p_id::text,
          jsonb_build_object('challengeId', v_response.challenge_id,
                             'optionIds', private.response_option_ids(p_id),
                             'comment', nullif(btrim(p_comment), '')));

  return jsonb_build_object('id', p_id, 'status', 'excluded');
end;
$$;

-- Participations d'un vote pour l'écran admin et l'export : choix compris (optionIds). Aucune
-- donnée personnelle, ni clé d'idempotence. optionId reste pour l'admin d'avant le moteur.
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
              'optionIds', private.response_option_ids(r.id),
              'status', r.status,
              'createdAt', r.created_at)
            order by r.id desc)
     from public.challenge_responses r
     where r.challenge_id = p_id),
    '[]'::jsonb);
end;
$$;

-- Résultats d'un vote pour l'admin : sans seuil, participations exclues comprises.
create or replace function public.admin_challenge_results(p_id integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_totals public.challenge_vote_totals;
begin
  perform private.require_admin();
  if not exists (select 1 from public.challenges where id = p_id and kind <> 'setlist') then
    raise exception 'HUTE_NOT_FOUND' using errcode = 'P0001';
  end if;
  select * into v_totals from public.challenge_vote_totals where challenge_id = p_id;

  return jsonb_build_object(
    'challengeId', p_id,
    'computedAt', now(),
    'updatedAt', v_totals.updated_at,
    'totals', jsonb_build_object(
      'participations', coalesce(v_totals.participations, 0),
      'excluded', coalesce(v_totals.excluded, 0),
      'selections', coalesce(v_totals.selections, 0)),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
               'optionId', o.id,
               'position', o.position,
               'label', coalesce(g.artist_name, t.title),
               'responses', coalesce(s.responses, 0),
               'percent', case when coalesce(v_totals.participations, 0) > 0
                 then round(coalesce(s.responses, 0) * 100.0 / v_totals.participations, 1) end
             ) order by o.position)
      from public.challenge_options o
      left join public.challenge_option_stats s on s.challenge_id = o.challenge_id and s.option_id = o.id
      left join public.guests g on g.id = o.guest_id
      left join public.tracks t on t.id = o.track_id
      where o.challenge_id = p_id
    ), '[]'::jsonb)
  );
end;
$$;

-- Évolution d'un vote : participations valides par heure. Comptage direct, réservé à l'admin.
create or replace function public.admin_challenge_timeline(p_id integer)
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
  return coalesce(
    (select jsonb_agg(jsonb_build_object('hour', h.hour, 'participations', h.n) order by h.hour)
     from (
       select date_trunc('hour', r.created_at) as hour, count(*) as n
       from public.challenge_responses r
       where r.challenge_id = p_id and r.status = 'valid'
       group by 1
     ) as h),
    '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 8. Droits
-- ---------------------------------------------------------------------------------------------

revoke all on function private.challenge_response_items_guard() from public;
revoke all on function private.recount_votes() from public;
revoke all on function private.response_option_ids(bigint) from public;

revoke all on function public.submit_challenge_response_v2(integer, integer[], uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_challenge_response_v2(integer, integer[], uuid) to service_role;

revoke all on function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz, text, text, text, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz, text, text, text, text, integer, integer)
  to authenticated;

revoke all on function public.admin_challenge_results(integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_challenge_results(integer) to authenticated;
revoke all on function public.admin_challenge_timeline(integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_challenge_timeline(integer) to authenticated;
