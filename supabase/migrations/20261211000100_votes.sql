-- Défis de vote, sprint 1 : duel de guests et chanson d'entrée (ADR-013 à ADR-016,
-- docs/api/defis-votes.md). Migration additive : le Worker et la SPA en place continuent de
-- fonctionner (current, next et history ne désignent que ce qu'ils désignaient).
-- 1. challenges gagne kind et series_key ; un seul défi actif par série (btree_gist).
-- 2. Options (challenge_options), participations (challenge_responses) et compteurs
--    (challenge_option_stats) : un vote ne touche jamais playlists ni les statistiques des set-lists.
-- 3. submit_playlist_v3 ne rattache une set-list qu'à un défi setlist.
-- 4. Lectures publiques (get_challenges, get_challenge_options, get_challenge_stats) et procédures
--    admin (type, série, options, publication, annulation, exclusion d'un vote).

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- 1. Type et série
-- ---------------------------------------------------------------------------------------------

-- La valeur par défaut remplit les lignes existantes sans déclencher audit_row.
alter table public.challenges
  add column kind text not null default 'setlist'
    constraint challenges_kind_check check (kind in ('setlist', 'guest_duel', 'entrance_song')),
  add column series_key text not null default 'setlist'
    constraint challenges_series_key_check check (series_key ~ '^[a-z0-9_-]{1,40}$'),
  add constraint challenges_setlist_series_check check (kind <> 'setlist' or series_key = 'setlist');

-- Sans valeur par défaut, la série d'un nouveau défi vient de son type (déclencheur ci-dessous).
alter table public.challenges alter column series_key drop default;

comment on column public.challenges.kind is
  'ADR-015 : setlist (compositeur), guest_duel ou entrance_song (votes). Figé à la publication.';
comment on column public.challenges.series_key is
  'ADR-013 : un seul défi actif par série. La série setlist est unique. Figée à la publication.';

-- Série par défaut, et type et série figés dès la publication, même par SQL direct.
create or replace function private.challenges_guard_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.series_key := coalesce(new.series_key, new.kind);
  if tg_op = 'UPDATE' and old.state <> 'draft'
     and (new.kind, new.series_key) is distinct from (old.kind, old.series_key) then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'kind')::text;
  end if;
  return new;
end;
$$;

create trigger challenges_guard_kind before insert or update on public.challenges
  for each row execute function private.challenges_guard_kind();

-- ADR-013 : la nouvelle contrainte (plus permissive) est posée avant le retrait de l'ancienne.
alter table public.challenges
  add constraint challenges_series_no_overlap
    exclude using gist (series_key with =, tstzrange(starts_at, ends_at) with &&)
    where (state = 'scheduled');
alter table public.challenges drop constraint challenges_no_overlap;

-- Le défi setlist actif (rattachement des set-lists) ; la contrainte garantit qu'il y en a au plus un.
create or replace function private.active_challenge_id()
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.challenges c
  where c.kind = 'setlist' and c.state = 'scheduled' and c.starts_at <= now() and now() < c.ends_at
$$;

-- ---------------------------------------------------------------------------------------------
-- 2. Options, participations, compteurs
-- ---------------------------------------------------------------------------------------------

create table public.challenge_options (
  id integer generated always as identity primary key,
  challenge_id smallint not null references public.challenges (id) on delete restrict,
  guest_id smallint references public.guests (id) on delete restrict,
  track_id smallint references public.tracks (id) on delete restrict,
  position smallint not null check (position between 1 and 20),
  created_at timestamptz not null default now(),
  constraint challenge_options_one_target check (num_nonnulls(guest_id, track_id) = 1),
  unique (challenge_id, position),
  unique (challenge_id, guest_id),
  unique (challenge_id, track_id),
  -- Cible de la clé étrangère composite des participations : l'option appartient au défi.
  unique (id, challenge_id)
);

-- ADR-015 : les options ne changent que sur un brouillon, et leur cible suit le type du défi.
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
  if found and not (
       (v_challenge.kind = 'guest_duel' and new.guest_id is not null)
    or (v_challenge.kind = 'entrance_song' and new.track_id is not null)
  ) then
    raise exception 'HUTE_CHALLENGE_OPTIONS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'options')::text;
  end if;
  return new;
end;
$$;

create trigger challenge_options_guard before insert or update or delete on public.challenge_options
  for each row execute function private.challenge_options_guard();

-- ADR-014 et ADR-016 : une ligne par vote. Ni pseudo, ni adresse IP, ni identifiant d'appareil.
create table public.challenge_responses (
  id bigint generated always as identity primary key,
  challenge_id smallint not null references public.challenges (id) on delete restrict,
  option_id integer not null,
  status text not null default 'valid' check (status in ('valid', 'excluded')),
  idempotency_key uuid not null,
  counted boolean not null default false,
  excluded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint challenge_responses_option_fk foreign key (option_id, challenge_id)
    references public.challenge_options (id, challenge_id) on delete restrict,
  -- ADR-016 : une clé ne compte qu'une fois par défi ; une nouvelle clé est un nouveau vote.
  constraint challenge_responses_idempotency unique (challenge_id, idempotency_key),
  check ((status = 'excluded') = (excluded_at is not null))
);

create index challenge_responses_pending_idx on public.challenge_responses (id)
  where counted = false and status = 'valid';
create index challenge_responses_challenge_idx on public.challenge_responses (challenge_id, status);

-- Comme une set-list (RG-VAL-06) : seuls le statut et le comptage changent.
create or replace function private.challenge_responses_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.challenge_id, new.option_id, new.idempotency_key, new.created_at)
     is distinct from (old.challenge_id, old.option_id, old.idempotency_key, old.created_at) then
    raise exception 'HUTE_RESPONSE_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger challenge_responses_guard_update before update on public.challenge_responses
  for each row execute function private.challenge_responses_guard_update();

create table public.challenge_option_stats (
  challenge_id smallint not null references public.challenges (id) on delete cascade,
  option_id integer not null references public.challenge_options (id) on delete cascade,
  responses integer not null default 0,
  primary key (challenge_id, option_id)
);

alter table public.challenge_options enable row level security;
alter table public.challenge_responses enable row level security;
alter table public.challenge_option_stats enable row level security;
revoke all on public.challenge_options, public.challenge_responses, public.challenge_option_stats
  from anon, authenticated, service_role;
grant select on public.challenge_options, public.challenge_responses, public.challenge_option_stats
  to authenticated;
create policy challenge_options_admin_select on public.challenge_options
  for select to authenticated using (public.is_admin());
create policy challenge_responses_admin_select on public.challenge_responses
  for select to authenticated using (public.is_admin());
create policy challenge_option_stats_admin_select on public.challenge_option_stats
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------------------------
-- 3. Set-lists : rattachement limité aux défis setlist (ADR-013 point 5)
-- ---------------------------------------------------------------------------------------------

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
    if not found or v_challenge.kind <> 'setlist' or private.challenge_status(v_challenge) <> 'active' then
      raise exception 'HUTE_CHALLENGE_CLOSED' using errcode = 'P0001';
    end if;
    v_challenge_id := v_challenge.id;
  else
    select c.id into v_challenge_id
    from public.challenges c
    where c.kind = 'setlist' and c.state = 'scheduled' and c.starts_at <= now() and now() < c.ends_at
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

-- ---------------------------------------------------------------------------------------------
-- 4. Participer à un vote (Worker seulement)
-- ---------------------------------------------------------------------------------------------

-- Ordre : idempotence (une clé connue renvoie l'option déjà enregistrée, même après la clôture),
-- défi de vote actif lu sous verrou partagé, option du défi, insertion. Renvoie { optionId, created }.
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
  v_challenge public.challenges;
  v_option integer;
begin
  if p_idempotency_key is null then
    raise exception 'HUTE_IDEMPOTENCY_INVALID' using errcode = 'P0001';
  end if;
  if p_challenge_id is null or p_challenge_id not between 1 and 32767 then
    raise exception 'HUTE_CHALLENGE_CLOSED' using errcode = 'P0001';
  end if;

  select r.option_id into v_option
  from public.challenge_responses r
  where r.challenge_id = p_challenge_id and r.idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('optionId', v_option, 'created', false);
  end if;

  -- Une clôture concurrente (for update) attend la fin de cette insertion.
  select * into v_challenge from public.challenges where id = p_challenge_id for share;
  if not found or v_challenge.kind = 'setlist' or private.challenge_status(v_challenge) <> 'active' then
    raise exception 'HUTE_CHALLENGE_CLOSED' using errcode = 'P0001';
  end if;

  if p_option_id is null or not exists (
    select 1 from public.challenge_options o where o.id = p_option_id and o.challenge_id = p_challenge_id
  ) then
    raise exception 'HUTE_OPTION_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'optionId')::text;
  end if;

  insert into public.challenge_responses (challenge_id, option_id, idempotency_key)
  values (p_challenge_id, p_option_id, p_idempotency_key)
  on conflict (challenge_id, idempotency_key) do nothing
  returning option_id into v_option;

  if v_option is null then
    -- Une requête concurrente avec la même clé vient d'être enregistrée.
    select r.option_id into v_option
    from public.challenge_responses r
    where r.challenge_id = p_challenge_id and r.idempotency_key = p_idempotency_key;
    return jsonb_build_object('optionId', v_option, 'created', false);
  end if;
  return jsonb_build_object('optionId', v_option, 'created', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 5. Statistiques (ADR-014) : compteurs tenus par refresh_stats, sous le verrou 42
-- ---------------------------------------------------------------------------------------------

-- Résultats d'un vote. Sous 10 participations valides (DEF-3), seul le total est public.
create or replace function private.vote_stats_payload(p_id smallint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_options jsonb;
begin
  select coalesce(sum(s.responses), 0)::integer into v_total
  from public.challenge_option_stats s where s.challenge_id = p_id;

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
    'kind', (select c.kind from public.challenges c where c.id = p_id),
    'totals', jsonb_build_object('participations', v_total, 'trackSelections', 0),
    'top', null,
    'ranking', null,
    'guests', null,
    'options', v_options
  );
end;
$$;

create or replace function private.build_challenge_snapshot(p_id smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
begin
  if (select c.kind from public.challenges c where c.id = p_id) = 'setlist' then
    v_payload := private.challenge_stats_payload(p_id);
  else
    v_payload := private.vote_stats_payload(p_id);
  end if;
  insert into public.challenge_stats_snapshot (challenge_id, payload, computed_at)
  values (p_id, v_payload, now())
  on conflict (challenge_id) do update
    set payload = excluded.payload, computed_at = excluded.computed_at;
end;
$$;

-- Passage incrémental : celui du sprint G5, plus les votes en attente.
create or replace function private.refresh_stats()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids bigint[];
  v_votes bigint[];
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

  -- ADR-014 : votes en attente, comptés sous le même verrou. Ils ne touchent aucune table des
  -- set-lists.
  select coalesce(array_agg(id), '{}') into v_votes
  from (
    select id from public.challenge_responses
    where counted = false and status = 'valid'
    order by id
    limit 5000
    for update skip locked
  ) as pending_votes;

  if cardinality(v_votes) > 0 then
    insert into public.challenge_option_stats as os (challenge_id, option_id, responses)
    select r.challenge_id, r.option_id, count(*)
    from public.challenge_responses r
    where r.id = any (v_votes)
    group by r.challenge_id, r.option_id
    on conflict (challenge_id, option_id) do update
      set responses = os.responses + excluded.responses;

    update public.challenge_responses set counted = true where id = any (v_votes);
  end if;

  perform private.build_stats_snapshot();

  for v_challenge in
    select distinct pl.challenge_id from public.playlists pl
    where pl.id = any (v_ids) and pl.challenge_id is not null
    union
    select distinct r.challenge_id from public.challenge_responses r where r.id = any (v_votes)
    union
    select c.id from public.challenges c
    where c.state = 'scheduled'
      and not exists (select 1 from public.challenge_stats_snapshot s where s.challenge_id = c.id)
  loop
    perform private.build_challenge_snapshot(v_challenge);
  end loop;
end;
$$;

-- Recalcul complet : celui du sprint G5, plus les compteurs des votes.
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
  delete from public.challenge_option_stats where true;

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

  -- ADR-014 : votes valides seulement.
  insert into public.challenge_option_stats (challenge_id, option_id, responses)
  select r.challenge_id, r.option_id, count(*)
  from public.challenge_responses r
  where r.status = 'valid'
  group by r.challenge_id, r.option_id;

  update public.challenge_responses set counted = (status = 'valid')
  where counted is distinct from (status = 'valid');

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

-- ADR-013 : current et next ne désignent que des défis setlist, comme avant ; active liste tous
-- les défis actifs et upcoming les 10 prochains. Brouillons et défis annulés ne sortent jamais.
create or replace function public.get_challenges()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'computedAt', now(),
    'current', (
      select private.challenge_public_json(c) from public.challenges c
      where c.kind = 'setlist' and c.state = 'scheduled' and c.starts_at <= now() and now() < c.ends_at
    ),
    'next', (
      select private.challenge_public_json(c) from public.challenges c
      where c.kind = 'setlist' and c.state = 'scheduled' and c.starts_at > now()
      order by c.starts_at
      limit 1
    ),
    'history', coalesce((
      select jsonb_agg(private.challenge_public_json(h) order by h.ends_at desc, h.id desc)
      from (
        select c.* from public.challenges c
        where c.state = 'scheduled' and c.ends_at <= now()
        order by c.ends_at desc, c.id desc
        limit 30
      ) as h
    ), '[]'::jsonb),
    'active', coalesce((
      select jsonb_agg(private.challenge_public_json(c) order by c.starts_at, c.id)
      from public.challenges c
      where c.state = 'scheduled' and c.starts_at <= now() and now() < c.ends_at
    ), '[]'::jsonb),
    'upcoming', coalesce((
      select jsonb_agg(private.challenge_public_json(u) order by u.starts_at, u.id)
      from (
        select c.* from public.challenges c
        where c.state = 'scheduled' and c.starts_at > now()
        order by c.starts_at, c.id
        limit 10
      ) as u
    ), '[]'::jsonb)
  )
$$;

-- Options d'un vote publié ; null si le défi est inconnu, brouillon, annulé ou de type setlist.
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

-- Comme au sprint G3 ; un vote sans instantané reçoit aussi kind et options (null).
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
    ) || case when c.kind = 'setlist' then '{}'::jsonb
              else jsonb_build_object('kind', c.kind, 'options', null) end
  )
  from public.challenges c
  left join public.challenge_stats_snapshot s on s.challenge_id = c.id
  where p_id between 1 and 32767
    and c.id = p_id
    and c.state = 'scheduled'
$$;

-- ---------------------------------------------------------------------------------------------
-- 7. Administration
-- ---------------------------------------------------------------------------------------------

-- AdminChallenge : type, série, options ; participations comptées sur les votes pour un vote.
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

drop function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz, text);

-- Règles du sprint G3, plus le type et la série : libres sur un brouillon, figés ensuite. Sans
-- p_kind, une modification garde le type du défi (un admin d'avant les votes ne le change pas).
-- Changer le type d'un brouillon retire ses options, devenues sans objet.
create or replace function public.admin_save_challenge(
  p_id integer,
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_focus text default 'tracks',
  p_kind text default null,
  p_series_key text default null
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

  v_kind := coalesce(p_kind, v_row.kind, 'setlist');
  v_series := coalesce(p_series_key, case when p_kind is null then v_row.series_key end, v_kind);
  if v_kind not in ('setlist', 'guest_duel', 'entrance_song') then
    raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'kind')::text;
  end if;
  if v_series !~ '^[a-z0-9_-]{1,40}$' or (v_kind = 'setlist' and v_series <> 'setlist') then
    raise exception 'HUTE_CHALLENGE_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'seriesKey')::text;
  end if;

  if p_id is null then
    perform private.challenge_check_input(p_title, p_description, p_starts_at, p_ends_at, false);
    insert into public.challenges (title, description, starts_at, ends_at, focus, kind, series_key)
    values (btrim(p_title), btrim(p_description), p_starts_at, p_ends_at, v_focus, v_kind, v_series)
    returning * into v_row;
    return private.challenge_admin_json(v_row);
  end if;

  v_status := private.challenge_status(v_row);

  if v_status in ('completed', 'cancelled') then
    raise exception 'HUTE_CHALLENGE_LOCKED' using errcode = 'P0001';
  end if;

  if v_status <> 'draft' and (v_kind, v_series) is distinct from (v_row.kind, v_row.series_key) then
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
    if v_kind <> v_row.kind then
      delete from public.challenge_options where challenge_id = p_id;
    end if;
  end if;

  begin
    update public.challenges
    set title = btrim(p_title), description = btrim(p_description),
        starts_at = p_starts_at, ends_at = p_ends_at, focus = v_focus,
        kind = v_kind, series_key = v_series
    where id = p_id
    returning * into v_row;
  exception
    when exclusion_violation then
      raise exception 'HUTE_CHALLENGE_OVERLAP' using errcode = 'P0001';
  end;
  return private.challenge_admin_json(v_row);
end;
$$;

-- Remplace les options d'un brouillon de vote, dans l'ordre reçu :
-- [{ "guestId": 3 }, { "guestId": 7 }] ou [{ "trackId": 12 }, …]. Le nombre minimal est exigé à
-- la publication ; le maximal dès maintenant. Journalisé dans admin_actions.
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
     or jsonb_array_length(p_options) > (case v_row.kind when 'guest_duel' then 2 else 20 end)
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

-- Brouillon → programmé, comme au sprint 1, plus les options du type (ADR-015) : aucune pour un
-- défi setlist, 2 guests actifs pour un duel, de 2 à 20 titres disponibles pour une chanson.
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
              (v_row.kind = 'guest_duel' and g.is_active)
           or (v_row.kind = 'entrance_song' and o.track_id is not null
               and private.track_is_available(o.track_id)))
  into v_count, v_ok
  from public.challenge_options o
  left join public.guests g on g.id = o.guest_id
  where o.challenge_id = p_id;
  if v_count <> v_ok
     or v_count < (case v_row.kind when 'setlist' then 0 else 2 end)
     or v_count > (case v_row.kind when 'setlist' then 0 when 'guest_duel' then 2 else 20 end) then
    raise exception 'HUTE_CHALLENGE_OPTIONS_INVALID' using errcode = 'P0001',
      detail = jsonb_build_object('field', 'options')::text;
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

-- Comme au sprint 1 ; un vote reçu compte comme une participation.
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
  if exists (select 1 from public.playlists pl where pl.challenge_id = p_id)
     or exists (select 1 from public.challenge_responses r where r.challenge_id = p_id) then
    raise exception 'HUTE_CHALLENGE_HAS_ENTRIES' using errcode = 'P0001';
  end if;

  update public.challenges set state = 'cancelled', cancelled_at = now() where id = p_id
  returning * into v_row;
  return private.challenge_admin_json(v_row);
end;
$$;

-- Exclusion d'un vote (fraude) : retiré des compteurs tout de suite, sous le verrou 42, et
-- journalisé. Une participation déjà exclue reste exclue. Renvoie { id, status }.
create or replace function public.admin_exclude_response(p_id bigint, p_comment text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_response public.challenge_responses;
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
  if v_response.counted then
    update public.challenge_option_stats
    set responses = responses - 1
    where challenge_id = v_response.challenge_id and option_id = v_response.option_id;
  end if;

  insert into public.admin_actions (admin_id, action, target_table, target_id, details)
  values (auth.uid(), 'response_exclude', 'challenge_responses', p_id::text,
          jsonb_build_object('challengeId', v_response.challenge_id,
                             'optionId', v_response.option_id,
                             'comment', nullif(btrim(p_comment), '')));

  perform private.build_challenge_snapshot(v_response.challenge_id);
  return jsonb_build_object('id', p_id, 'status', 'excluded');
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 8. Droits
-- ---------------------------------------------------------------------------------------------

revoke all on function private.challenges_guard_kind() from public;
revoke all on function private.challenge_options_guard() from public;
revoke all on function private.challenge_responses_guard_update() from public;
revoke all on function private.vote_stats_payload(smallint) from public;

revoke all on function public.submit_challenge_response(integer, integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_challenge_response(integer, integer, uuid) to service_role;

revoke all on function public.get_challenge_options(integer) from public, anon, authenticated, service_role;
grant execute on function public.get_challenge_options(integer) to anon, authenticated, service_role;

revoke all on function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_save_challenge(integer, text, text, timestamptz, timestamptz, text, text, text)
  to authenticated;
revoke all on function public.admin_set_challenge_options(integer, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_challenge_options(integer, jsonb) to authenticated;
revoke all on function public.admin_exclude_response(bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_exclude_response(bigint, text) to authenticated;
