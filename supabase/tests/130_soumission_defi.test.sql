-- Défis quotidiens, sprint 2 (ADR-011, contrats-defis.md §3.1 et §3.2) : rattachement au défi,
-- refus d'un défi clos ou inconnu, campagne fermée, idempotence, v1 inchangée, lecture publique.
-- Appels en service_role, comme le Worker.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

delete from public.playlists;
insert into public.tracks (id, title, track_type) overriding system value values
  (5001, 'Titre du défi', 'solo'), (5002, 'Autre titre', 'solo')
  on conflict (id) do update set is_active = true;
update public.campaign_settings
set is_open = true, opens_at = null, closes_at = null, max_tracks = 20, max_guests = 5, notice_version = '1.0';

insert into public.challenges (id, title, description, state, starts_at, ends_at) overriding system value values
  (801, 'Défi d''hier', 'Consigne d''hier', 'scheduled', now() - interval '1 day', now() - interval '1 hour'),
  (802, 'Défi du jour', 'Consigne du jour', 'scheduled', now() - interval '1 hour', now() + interval '23 hours'),
  (803, 'Défi de demain', 'Consigne de demain', 'scheduled', now() + interval '23 hours', now() + interval '47 hours'),
  (804, 'Brouillon caché', 'Pas public', 'draft', null, null);
insert into public.challenges (id, title, description, state, starts_at, ends_at, cancelled_at)
  overriding system value values
  (805, 'Défi annulé', 'Pas public', 'cancelled', now() - interval '3 days', now() - interval '2 days', now());

-- Une participation d'avant les défis, et une participation déjà rattachée au défi d'hier.
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version, created_at)
values ('AVANT00001', 'Ultra de la veille', '{5001}', 'bbbbbbbb-0000-4000-8000-000000000000', '1.0', now() - interval '3 days');
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version, challenge_id)
values ('HYER000001', 'Ultra d''hier', '{5002}', 'bbbbbbbb-0000-4000-8000-000000000009', '1.0', 801);

set local role service_role;

-- ---------------------------------------------------------------------------------------------
-- Rattachement
-- ---------------------------------------------------------------------------------------------
select is(
  public.submit_playlist_v2('Ultra du jour', '{5001,5002}', '{}', '1.0',
                            'bbbbbbbb-0000-4000-8000-000000000001', 60, 802) ->> 'created',
  'true', 'défi demandé et actif : participation acceptée'
);
select is(
  (select challenge_id from public.playlists where idempotency_key = 'bbbbbbbb-0000-4000-8000-000000000001'),
  802::smallint, 'rattachée au défi demandé'
);
select is(
  public.submit_playlist_v2('Ultra sans id', '{5001}', '{}', '1.0',
                            'bbbbbbbb-0000-4000-8000-000000000002', null, null) ->> 'created',
  'true', 'aucun défi demandé : participation acceptée'
);
select is(
  (select challenge_id from public.playlists where idempotency_key = 'bbbbbbbb-0000-4000-8000-000000000002'),
  802::smallint, 'aucun défi demandé : rattachée au défi actif'
);
select is(
  public.submit_playlist('Ultra v1', '{5002}', '{}', '1.0', 'bbbbbbbb-0000-4000-8000-000000000003', 30) ->> 'created',
  'true', 'submit_playlist (v1) : même contrat, participation acceptée'
);
select is(
  (select challenge_id from public.playlists where idempotency_key = 'bbbbbbbb-0000-4000-8000-000000000003'),
  802::smallint, 'submit_playlist (v1) : rattachée au défi actif'
);

-- ---------------------------------------------------------------------------------------------
-- Refus
-- ---------------------------------------------------------------------------------------------
select throws_ok(
  $$ select public.submit_playlist_v2('Ultra en retard', '{5001}', '{}', '1.0',
                                      'bbbbbbbb-0000-4000-8000-000000000004', null, 801) $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'défi terminé : participation refusée'
);
select throws_ok(
  $$ select public.submit_playlist_v2('Ultra pressé', '{5001}', '{}', '1.0',
                                      'bbbbbbbb-0000-4000-8000-000000000005', null, 803) $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'défi pas encore ouvert : participation refusée'
);
select throws_ok(
  $$ select public.submit_playlist_v2('Ultra perdu', '{5001}', '{}', '1.0',
                                      'bbbbbbbb-0000-4000-8000-000000000006', null, 804) $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'brouillon : participation refusée'
);
select throws_ok(
  $$ select public.submit_playlist_v2('Ultra perdu', '{5001}', '{}', '1.0',
                                      'bbbbbbbb-0000-4000-8000-000000000006', null, 805) $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'défi annulé : participation refusée'
);
select throws_ok(
  $$ select public.submit_playlist_v2('Ultra perdu', '{5001}', '{}', '1.0',
                                      'bbbbbbbb-0000-4000-8000-000000000006', null, 32000) $$,
  'P0001', 'HUTE_CHALLENGE_CLOSED', 'défi inexistant : participation refusée'
);
select is(
  (select count(*)::int from public.playlists where idempotency_key in (
     'bbbbbbbb-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000005',
     'bbbbbbbb-0000-4000-8000-000000000006')),
  0, 'un refus n''écrit rien : la clé reste libre pour un nouvel envoi'
);
select is(
  public.submit_playlist_v2('Ultra en retard', '{5001}', '{}', '1.0',
                            'bbbbbbbb-0000-4000-8000-000000000004', null, 802) ->> 'created',
  'true', 'après un refus, la même clé sert pour le défi en cours'
);
select throws_ok(
  $$ select public.submit_playlist_v2('Ultra du jour', '{5001,5001}', '{}', '1.0',
                                      'bbbbbbbb-0000-4000-8000-000000000007', null, 802) $$,
  'P0001', 'HUTE_TRACKS_INVALID', 'les autres règles restent appliquées avec un défi'
);

-- ---------------------------------------------------------------------------------------------
-- Idempotence (CA-12, CA-13) : une répétition renvoie le même code, défi clos ou non.
-- ---------------------------------------------------------------------------------------------
select is(
  public.submit_playlist_v2('Ultra du jour', '{5001,5002}', '{}', '1.0',
                            'bbbbbbbb-0000-4000-8000-000000000001', 60, 802),
  jsonb_build_object('code', (select public_code from public.playlists
                              where idempotency_key = 'bbbbbbbb-0000-4000-8000-000000000001'), 'created', false),
  'répétition : même code, created = false'
);
select is(
  public.submit_playlist_v2('Ultra du jour', '{5001,5002}', '{}', '1.0',
                            'bbbbbbbb-0000-4000-8000-000000000001', 60, 801) ->> 'created',
  'false', 'répétition après coup avec un défi clos : même code, pas de refus'
);

-- ---------------------------------------------------------------------------------------------
-- Campagne fermée : refus avant le défi.
-- ---------------------------------------------------------------------------------------------
reset role;
update public.campaign_settings set is_open = false;
set local role service_role;
select throws_ok(
  $$ select public.submit_playlist_v2('Ultra fermé', '{5001}', '{}', '1.0',
                                      'bbbbbbbb-0000-4000-8000-000000000008', null, 802) $$,
  'P0001', 'HUTE_CLOSED', 'campagne fermée : refus, même avec un défi actif'
);
reset role;
update public.campaign_settings set is_open = true;

-- ---------------------------------------------------------------------------------------------
-- Anciennes participations préservées
-- ---------------------------------------------------------------------------------------------
select is(
  (select (challenge_id, nickname, track_ids) from public.playlists where public_code = 'AVANT00001'),
  (null::smallint, 'Ultra de la veille'::varchar, '{5001}'::smallint[]),
  'participation d''avant les défis : intacte, sans défi'
);

-- ---------------------------------------------------------------------------------------------
-- Lecture publique get_challenges (anon)
-- ---------------------------------------------------------------------------------------------
-- Le compteur public vient de l'instantané (sprint 3) : un passage de calcul d'abord.
select private.refresh_stats();
set local role anon;
create temporary table t_ch on commit drop as select public.get_challenges() as j;
reset role;
select is((select j -> 'current' ->> 'id' from t_ch), '802', 'get_challenges : défi en cours');
select is((select j -> 'current' ->> 'status' from t_ch), 'active', 'get_challenges : état actif');
select is(
  (select (j -> 'current' ->> 'participations')::int from t_ch), 4,
  'get_challenges : set-lists valides du défi en cours'
);
select is((select j -> 'next' ->> 'id' from t_ch), '803', 'get_challenges : prochain défi');
select is(
  (select array_agg(e ->> 'id') from t_ch, jsonb_array_elements(j -> 'history') e),
  array['801'], 'get_challenges : historique sans brouillon ni défi annulé'
);
select ok(
  (select j::text !~ 'Brouillon caché|Défi annulé' from t_ch),
  'get_challenges : rien d''un brouillon ni d''un défi annulé'
);

select * from finish();
rollback;
