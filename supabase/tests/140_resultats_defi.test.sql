-- Défis quotidiens, sprint 3 (contrats-defis.md §3.3, §3.4 et §5) : résultats par défi égaux à un
-- calcul direct, seuil de 10, exclusion corrigée au recalcul, résultats globaux inchangés,
-- défi sur la set-list publique, lecture publique.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

delete from public.playlists;
insert into public.tracks (id, title, track_type) overriding system value values
  (6001, 'Alpha du défi', 'solo'), (6002, 'Bravo du défi', 'solo'), (6003, 'Charlie du défi', 'solo'),
  (6004, 'Delta du défi', 'solo'), (6005, 'Écho du défi', 'solo'), (6006, 'Foxtrot du défi', 'solo')
  on conflict (id) do update set is_active = true;

insert into public.challenges (id, title, description, state, starts_at, ends_at) overriding system value values
  (901, 'Défi en cours', 'Consigne', 'scheduled', now() - interval '1 hour', now() + interval '23 hours'),
  (902, 'Défi d''hier', 'Consigne', 'scheduled', now() - interval '2 days', now() - interval '1 day'),
  (903, 'Brouillon', 'Consigne', 'draft', null, null),
  (905, 'Défi à venir', 'Consigne', 'scheduled', now() + interval '2 days', now() + interval '3 days');
insert into public.challenges (id, title, description, state, starts_at, ends_at, cancelled_at)
  overriding system value values
  (904, 'Défi annulé', 'Consigne', 'cancelled', now() + interval '4 days', now() + interval '5 days', now());

-- 11 set-lists pour le défi en cours, 2 pour celui d'hier, 3 sans défi.
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version, challenge_id)
select 'REST' || lpad(i::text, 6, '0'), 'Ultra ' || i,
       array[6001 + (i % 6), 6001 + ((i + 1) % 6)]::smallint[],
       ('cccccccc-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '1.0', 901
from generate_series(1, 11) as i;
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version, challenge_id)
values ('HYER000002', 'Ultra d''hier', '{6006,6001}', 'cccccccc-0000-4000-8000-100000000001', '1.0', 902),
       ('HYER000003', 'Ultra d''hier 2', '{6006}', 'cccccccc-0000-4000-8000-100000000002', '1.0', 902);
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version)
select 'FREE' || lpad(i::text, 6, '0'), 'Libre ' || i, '{6003,6002,6001}',
       ('cccccccc-0000-4000-8000-2000000000' || lpad(i::text, 2, '0'))::uuid, '1.0'
from generate_series(1, 3) as i;

-- Calcul direct, pour comparer : classement d'un défi (RG-RES-05, 20 au plus).
create temporary table t_direct on commit drop as
select pl.challenge_id, x.track_id, t.title_search,
       count(*)::int as selections, count(*) filter (where x.position = 1)::int as first_positions
from public.playlists pl,
     unnest(pl.track_ids) with ordinality as x(track_id, position)
join public.tracks t on t.id = x.track_id
where pl.status = 'valid' and pl.challenge_id is not null
group by pl.challenge_id, x.track_id, t.title_search;

create function pg_temp.ranking_ids(p_payload jsonb) returns int[] language sql as $$
  select array_agg((e ->> 'trackId')::int order by n)
  from jsonb_array_elements(p_payload -> 'ranking') with ordinality as x(e, n)
$$;
create function pg_temp.direct_ids(p_id int) returns int[] language sql as $$
  select array_agg(track_id::int order by selections desc, first_positions desc, title_search, track_id)
  from (select * from t_direct where challenge_id = p_id
        order by selections desc, first_positions desc, title_search, track_id limit 20) d
$$;

-- ---------------------------------------------------------------------------------------------
-- Avant le calcul : défi publié sans instantané → résultats vides
-- ---------------------------------------------------------------------------------------------
select is(
  (public.get_challenge_stats(901) -> 'totals' ->> 'participations')::int, 0,
  'avant le premier calcul : 0 participation, sans erreur'
);
select is(public.get_challenge_stats(901) -> 'ranking', 'null'::jsonb, 'avant le calcul : pas de classement');

-- ---------------------------------------------------------------------------------------------
-- Passage incrémental
-- ---------------------------------------------------------------------------------------------
select private.refresh_stats();

select is(
  (public.get_challenge_stats(901) -> 'totals' ->> 'participations')::int, 11,
  'défi en cours : 11 participations valides'
);
select is(
  (public.get_challenge_stats(901) -> 'totals' ->> 'trackSelections')::int,
  (select sum(selections)::int from t_direct where challenge_id = 901),
  'défi en cours : sélections égales au calcul direct'
);
select is(
  pg_temp.ranking_ids(public.get_challenge_stats(901)), pg_temp.direct_ids(901),
  'défi en cours : classement égal au calcul direct (ordre compris)'
);
select is(
  (select array_agg((e ->> 'selections')::int order by n)
   from jsonb_array_elements(public.get_challenge_stats(901) -> 'ranking') with ordinality as x(e, n)),
  (select array_agg(selections order by selections desc, first_positions desc, title_search, track_id)
   from t_direct where challenge_id = 901),
  'défi en cours : nombres de sélections égaux au calcul direct'
);
select is(
  jsonb_array_length(public.get_challenge_stats(901) -> 'top'), 5,
  'top : les 5 premiers'
);
select is(
  public.get_challenge_stats(901) -> 'top',
  (select jsonb_agg(e order by n) from jsonb_array_elements(public.get_challenge_stats(901) -> 'ranking')
     with ordinality as x(e, n) where n <= 5),
  'top : début du classement'
);
select is(
  (public.get_challenge_stats(902) -> 'totals' ->> 'participations')::int, 2,
  'défi d''hier : 2 participations'
);
select is(public.get_challenge_stats(902) -> 'ranking', 'null'::jsonb, 'sous 10 participations : pas de classement');
select is(public.get_challenge_stats(902) -> 'top', 'null'::jsonb, 'sous 10 participations : pas de top');
select is(
  (public.get_challenge_stats(905) -> 'totals' ->> 'participations')::int, 0,
  'défi à venir : instantané vide'
);

-- ---------------------------------------------------------------------------------------------
-- Défis non publics et identifiants hors bornes
-- ---------------------------------------------------------------------------------------------
select is(public.get_challenge_stats(903), null, 'brouillon : null');
select is(public.get_challenge_stats(904), null, 'défi annulé : null');
select is(public.get_challenge_stats(32000), null, 'défi inconnu : null');
select is(public.get_challenge_stats(99999), null, 'identifiant hors bornes : null, sans erreur');

-- ---------------------------------------------------------------------------------------------
-- Résultats globaux : toutes les participations valides, avec ou sans défi
-- ---------------------------------------------------------------------------------------------
select is(
  (public.get_stats() -> 'totals' ->> 'participations')::int, 16,
  'get_stats : toutes les participations valides (défis et parcours libre)'
);
select is(
  (select array_agg((e ->> 'trackId')::int order by n)
   from jsonb_array_elements(public.get_stats() -> 'topTracks') with ordinality as x(e, n)),
  (select array_agg(track_id::int order by sel desc, fp desc, title_search, track_id)
   from (select x.track_id, t.title_search, count(*) as sel, count(*) filter (where x.position = 1) as fp
         from public.playlists pl, unnest(pl.track_ids) with ordinality as x(track_id, position)
         join public.tracks t on t.id = x.track_id
         where pl.status = 'valid'
         group by x.track_id, t.title_search
         order by sel desc, fp desc, t.title_search, x.track_id
         limit 10) d),
  'get_stats : classement global inchangé (calcul direct sur toutes les participations)'
);
select is(
  (select (j -> 'current' ->> 'participations')::int from (select public.get_challenges() as j) g), 11,
  'get_challenges : compteur lu dans l''instantané'
);

-- ---------------------------------------------------------------------------------------------
-- Exclusion corrigée au recalcul complet
-- ---------------------------------------------------------------------------------------------
update public.playlists
set status = 'excluded', excluded_reason = 'other', excluded_at = now()
where public_code = 'REST000001';
select private.refresh_stats_full();
delete from t_direct where true;
insert into t_direct
select pl.challenge_id, x.track_id, t.title_search, count(*)::int, count(*) filter (where x.position = 1)::int
from public.playlists pl,
     unnest(pl.track_ids) with ordinality as x(track_id, position)
join public.tracks t on t.id = x.track_id
where pl.status = 'valid' and pl.challenge_id is not null
group by pl.challenge_id, x.track_id, t.title_search;

select is(
  (public.get_challenge_stats(901) -> 'totals' ->> 'participations')::int, 10,
  'exclusion : 10 participations après recalcul'
);
select is(
  pg_temp.ranking_ids(public.get_challenge_stats(901)), pg_temp.direct_ids(901),
  'exclusion : classement égal au calcul direct'
);

update public.playlists
set status = 'excluded', excluded_reason = 'other', excluded_at = now()
where public_code = 'REST000002';
select private.refresh_stats_full();
select is(public.get_challenge_stats(901) -> 'ranking', 'null'::jsonb, 'retombé sous 10 : classement masqué');

-- Passage incrémental après un recalcul complet : la nouvelle participation s'ajoute.
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version, challenge_id)
values ('REST000099', 'Ultra tardif', '{6004}', 'cccccccc-0000-4000-8000-300000000001', '1.0', 901);
select private.refresh_stats();
select is(
  (public.get_challenge_stats(901) -> 'totals' ->> 'participations')::int, 10,
  'passage incrémental : la nouvelle participation compte'
);

-- ---------------------------------------------------------------------------------------------
-- Set-list publique
-- ---------------------------------------------------------------------------------------------
set local role anon;
select is(
  public.get_public_playlist('REST000003') -> 'challenge',
  jsonb_build_object('id', 901, 'title', 'Défi en cours'),
  'get_public_playlist : défi auquel répond la set-list'
);
select is(
  public.get_public_playlist('FREE000001') -> 'challenge', 'null'::jsonb,
  'get_public_playlist : null sans défi'
);
select ok(
  (public.get_challenge_stats(901) ->> 'challengeId') = '901',
  'anon lit les résultats d''un défi'
);
select throws_ok(
  $$ select count(*) from public.challenge_stats_snapshot $$,
  '42501', null, 'anon ne lit pas la table des instantanés'
);
reset role;

select * from finish();
rollback;
