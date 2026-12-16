-- Défis quotidiens, sprint 2 : soumission rattachée au défi et lecture publique des défis
-- (ADR-011, contrats-defis.md §3.1 et §3.2). Additive : submit_playlist garde sa signature et son
-- retour (enveloppe de la v2), le frontend précédent continue de fonctionner (§5.7.3).

-- ---------------------------------------------------------------------------------------------
-- submit_playlist_v2 : mêmes règles que submit_playlist, plus le défi
-- ---------------------------------------------------------------------------------------------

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
        compose_duration_s, challenge_id
      )
      values (
        private.gen_public_code(), v_nickname, p_track_ids, v_guest_ids, p_idempotency_key,
        p_notice_version, v_duration, v_challenge_id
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

-- Contrat v1 inchangé (6 arguments, { code, created }) : appel de la v2 sans défi demandé, donc
-- rattachement au défi actif s'il y en a un. Retirée après un déploiement complet du frontend.
create or replace function public.submit_playlist(
  p_nickname text,
  p_track_ids smallint[],
  p_guest_ids smallint[],
  p_notice_version text,
  p_idempotency_key uuid,
  p_compose_duration_s integer
)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select public.submit_playlist_v2(
    p_nickname, p_track_ids, p_guest_ids, p_notice_version, p_idempotency_key,
    p_compose_duration_s, null
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- get_challenges : défi en cours, prochain, historique (contrat Challenges, shared/api-types.ts)
-- ---------------------------------------------------------------------------------------------

-- Défi au format ChallengeSummary. Les set-lists valides sont comptées par l'index
-- playlists_challenge_idx ; la lecture publique passe par la mémoire du Worker (30 s). Le sprint 3
-- remplacera ce comptage par l'instantané précalculé, sans changer le contrat.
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
    'participations', (
      select count(*) from public.playlists pl
      where pl.challenge_id = p_challenge.id and pl.status = 'valid'
    )
  )
$$;

-- Brouillons et défis annulés ne sortent jamais. Historique : 30 défis terminés au plus.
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
      where c.state = 'scheduled' and c.starts_at <= now() and now() < c.ends_at
    ),
    'next', (
      select private.challenge_public_json(c) from public.challenges c
      where c.state = 'scheduled' and c.starts_at > now()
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
    ), '[]'::jsonb)
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Droits : la v2 comme la v1 (Worker seulement), get_challenges comme get_catalog.
-- ---------------------------------------------------------------------------------------------

revoke all on function public.submit_playlist_v2(text, smallint[], smallint[], text, uuid, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_playlist_v2(text, smallint[], smallint[], text, uuid, integer, integer)
  to service_role;

revoke all on function private.challenge_public_json(public.challenges) from public;
revoke all on function public.get_challenges() from public, anon, authenticated, service_role;
grant execute on function public.get_challenges() to anon, authenticated, service_role;
