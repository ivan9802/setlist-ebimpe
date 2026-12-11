-- ANO-01 (docs/tests/ANOMALIES.md) : un vote concurrent d'un recalcul complet pouvait s'interbloquer
-- avec lui, ou faire échouer son insertion (unique_violation). Le vote insère une ligne d'option
-- puis attend la ligne de totaux que le recalcul a supprimée ; le recalcul attend l'insertion du vote.
--
-- Correction : verrou consultatif 44, réservé aux compteurs de votes. recount_votes le prend en
-- exclusif, submit_challenge_response_v2 en partagé : les votes ne s'attendent pas entre eux et
-- attendent seulement la fin d'un recalcul complet (~1,4 s pour 118 800 votes sur le banc). Le
-- verrou 42 (pg_cron, refresh_stats) n'est pas pris par le vote : un passage planifié ne le freine pas.
-- Ordre des verrous : 42 puis 44 (refresh_stats_full) ; le vote ne prend jamais 42, l'exclusion
-- (admin_exclude_response) ne prend jamais 44 : aucun cycle.
-- Étendre seulement : mêmes signatures, droits conservés par create or replace.

-- Recalcul des compteurs de votes depuis les sélections (source de vérité). Appelé par
-- refresh_stats_full, sous le verrou 42, puis le verrou 44 en exclusif (ANO-01).
create or replace function private.recount_votes()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Attend les votes en cours et bloque les suivants jusqu'à la fin du recalcul.
  perform pg_advisory_xact_lock(44);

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

  -- ANO-01 : attend un recalcul complet en cours (verrou 44 exclusif), jamais un autre vote.
  perform pg_advisory_xact_lock_shared(44);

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
