-- Défis quotidiens, sprint 1 (ADR-010, contrats-defis.md §2 et §4) : états calculés, absence de
-- chevauchement, procédures admin, droits, journal et immuabilité du rattachement.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

delete from public.playlists;
insert into public.tracks (id, title, track_type) overriding system value values
  (4001, 'Titre de défi', 'solo') on conflict (id) do update set is_active = true;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000e1', 'admin-defis@exemple.ci'),
  ('00000000-0000-4000-8000-0000000000e2', 'curieux@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000e1');

-- ---------------------------------------------------------------------------------------------
-- Table, états calculés, contrainte de non-chevauchement (connexion SQL directe)
-- ---------------------------------------------------------------------------------------------
select has_table('public', 'challenges', 'la table challenges existe');
select has_column('public', 'playlists', 'challenge_id', 'playlists.challenge_id existe');
select col_is_null('public', 'playlists', 'challenge_id', 'challenge_id est facultatif (anciennes participations)');

insert into public.challenges (id, title, description, state, starts_at, ends_at) overriding system value values
  (901, 'Défi passé', 'Consigne passée', 'scheduled', now() - interval '2 days', now() - interval '1 day'),
  (902, 'Défi en cours', 'Consigne du jour', 'scheduled', now() - interval '1 hour', now() + interval '1 hour'),
  (903, 'Défi à venir', 'Consigne de demain', 'scheduled', now() + interval '1 day', now() + interval '2 days'),
  (904, 'Brouillon', 'Pas encore prêt', 'draft', null, null);
insert into public.challenges (id, title, description, state, starts_at, ends_at, cancelled_at)
  overriding system value values
  (905, 'Défi annulé', 'Abandonné', 'cancelled', now() + interval '1 hour', now() + interval '3 hours', now());

select is(
  (select array_agg(private.challenge_status(c) order by c.id) from public.challenges c where c.id between 901 and 905),
  array['completed', 'active', 'scheduled', 'draft', 'cancelled'],
  'état calculé : terminé, actif, à venir, brouillon, annulé'
);
select is(private.active_challenge_id(), 902::smallint, 'active_challenge_id : le défi en cours');

select throws_ok(
  $$ insert into public.challenges (title, description, state, starts_at, ends_at)
     values ('Chevauche', 'Consigne', 'scheduled', now(), now() + interval '2 hours') $$,
  '23P01', null, 'deux défis publiés ne peuvent pas se chevaucher (contrainte de la base)'
);
select lives_ok(
  $$ insert into public.challenges (id, title, description, state, starts_at, ends_at) overriding system value
     values (906, 'Juste après', 'Consigne', 'scheduled', now() + interval '1 hour', now() + interval '1 day') $$,
  'un défi qui commence à la fin du précédent est accepté (bornes [début, fin))'
);
select lives_ok(
  $$ insert into public.challenges (title, description, state, starts_at, ends_at)
     values ('Brouillon superposé', 'Consigne', 'draft', now(), now() + interval '2 hours') $$,
  'un brouillon peut occuper un créneau déjà pris (seuls les défis publiés comptent)'
);
select throws_ok(
  $$ insert into public.challenges (title, description, state) values ('Sans dates', 'Consigne', 'scheduled') $$,
  '23514', null, 'un défi publié a forcément des dates'
);
select throws_ok(
  $$ insert into public.challenges (title, description, starts_at, ends_at)
     values ('À l''envers', 'Consigne', now(), now() - interval '1 hour') $$,
  '23514', null, 'la fin est après le début'
);

-- ---------------------------------------------------------------------------------------------
-- Rattachement des participations
-- ---------------------------------------------------------------------------------------------
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version, challenge_id)
values ('DEF1000001', 'Ultra du jour', '{4001}', 'ffffffff-0000-4000-8000-000000000001', '1.0', 902),
       ('DEF1000002', 'Ultra exclu', '{4001}', 'ffffffff-0000-4000-8000-000000000002', '1.0', 902),
       ('DEF1000003', 'Ultra d''avant', '{4001}', 'ffffffff-0000-4000-8000-000000000003', '1.0', null);
update public.playlists set status = 'excluded', excluded_reason = 'other', excluded_at = now()
where public_code = 'DEF1000002';

select throws_ok(
  $$ update public.playlists set challenge_id = 903 where public_code = 'DEF1000001' $$,
  'P0001', 'HUTE_PLAYLIST_IMMUTABLE', 'une participation ne change pas de défi'
);
select throws_ok(
  $$ update public.playlists set challenge_id = 902 where public_code = 'DEF1000003' $$,
  'P0001', 'HUTE_PLAYLIST_IMMUTABLE', 'une ancienne participation ne peut pas être rattachée après coup'
);
select throws_ok(
  $$ insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version, challenge_id)
     values ('DEF1000009', 'Fantôme', '{4001}', 'ffffffff-0000-4000-8000-000000000009', '1.0', 32000) $$,
  '23503', null, 'défi inexistant : rattachement refusé'
);
select throws_ok(
  $$ delete from public.challenges where id = 902 $$,
  '23503', null, 'un défi qui a des participations ne se supprime pas'
);

-- ---------------------------------------------------------------------------------------------
-- Droits : anon, authenticated non admin, admin sans TOTP
-- ---------------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select public.admin_list_challenges() $$, '42501', null, 'anon : procédures admin interdites');
select throws_ok($$ select * from public.challenges $$, '42501', null, 'anon : aucune lecture de la table');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e2", "aal": "aal2"}';
select throws_ok($$ select public.admin_list_challenges() $$, '42501', 'HUTE_FORBIDDEN', 'compte non admin : liste refusée');
select throws_ok(
  $$ select public.admin_save_challenge(null, 'Intrus', 'Consigne', null, null) $$,
  '42501', 'HUTE_FORBIDDEN', 'compte non admin : création refusée'
);
select is((select count(*)::int from public.challenges), 0, 'compte non admin : RLS ne laisse rien voir');
select throws_ok(
  $$ update public.challenges set title = 'Piraté' where id = 903 $$,
  '42501', null, 'aucune écriture directe sur la table, même authentifié'
);

set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e1", "aal": "aal1"}';
select throws_ok($$ select public.admin_list_challenges() $$, '42501', 'HUTE_FORBIDDEN', 'admin sans TOTP (aal1) : refusé');

-- ---------------------------------------------------------------------------------------------
-- Procédures admin (admin, session aal2)
-- ---------------------------------------------------------------------------------------------
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000e1", "aal": "aal2"}';

select is(
  (select count(*)::int from jsonb_array_elements(public.admin_list_challenges())),
  (select count(*)::int from public.challenges),
  'admin : la liste contient tous les défis'
);
select is(
  (select e -> 'participations' from jsonb_array_elements(public.admin_list_challenges()) e where (e ->> 'id')::int = 902),
  '{"valid": 1, "excluded": 1}'::jsonb,
  'admin : participations valides et exclues par défi'
);

create temporary table t_new on commit drop as
  select public.admin_save_challenge(null, '  Ton set d''ouverture  ', 'Cinq titres pour ouvrir.', null, null) as j;
select is((select j ->> 'state' from t_new), 'draft', 'création : un brouillon');
select is((select j ->> 'title' from t_new), 'Ton set d''ouverture', 'création : titre nettoyé des espaces');

select throws_ok(
  format('select public.admin_publish_challenge(%s)', (select j ->> 'id' from t_new)),
  'P0001', 'HUTE_CHALLENGE_INVALID', 'publication sans dates refusée'
);
select throws_ok(
  $$ select public.admin_save_challenge(null, 'ab', 'Consigne', null, null) $$,
  'P0001', 'HUTE_CHALLENGE_INVALID', 'titre trop court refusé'
);

select lives_ok(
  format($$ select public.admin_save_challenge(%s, 'Ton set d''ouverture', 'Cinq titres pour ouvrir.',
            now() + interval '3 days', now() + interval '4 days') $$, (select j ->> 'id' from t_new)),
  'brouillon daté'
);
select is(
  (public.admin_publish_challenge((select (j ->> 'id')::int from t_new))) ->> 'status',
  'scheduled',
  'publication : le défi est à venir'
);

create temporary table t_overlap on commit drop as
  select public.admin_save_challenge(null, 'Concurrent', 'Même créneau', now() + interval '3 days 12 hours',
                                     now() + interval '5 days') as j;
select throws_ok(
  format('select public.admin_publish_challenge(%s)', (select j ->> 'id' from t_overlap)),
  'P0001', 'HUTE_CHALLENGE_OVERLAP', 'publication d''un défi qui chevauche : refusée'
);
select throws_ok(
  $$ select public.admin_save_challenge(903, 'Défi à venir', 'Consigne de demain',
                                        now() - interval '30 minutes', now() + interval '2 days') $$,
  'P0001', 'HUTE_CHALLENGE_OVERLAP', 'déplacer un défi programmé sur un créneau pris : refusé'
);

select throws_ok(
  $$ select public.admin_save_challenge(902, 'Défi en cours', 'Consigne du jour',
                                        now() - interval '1 hour', now() + interval '5 hours') $$,
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'défi actif : les dates sont figées'
);
select is(
  (select public.admin_save_challenge(902, 'Défi en cours', 'Consigne du jour, corrigée',
     (select starts_at from public.challenges where id = 902), (select ends_at from public.challenges where id = 902))) ->> 'description',
  'Consigne du jour, corrigée',
  'défi actif : la consigne peut être corrigée'
);
select throws_ok(
  $$ select public.admin_cancel_challenge(902) $$,
  'P0001', 'HUTE_CHALLENGE_HAS_ENTRIES', 'défi qui a des participations : annulation refusée'
);
select is((public.admin_close_challenge(902)) ->> 'status', 'completed', 'clôture : le défi actif est terminé');
select throws_ok(
  $$ select public.admin_save_challenge(902, 'Défi en cours', 'Après clôture', null, null) $$,
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'défi terminé : plus de modification'
);
select throws_ok(
  $$ select public.admin_close_challenge(903) $$,
  'P0001', 'HUTE_CHALLENGE_LOCKED', 'clôture d''un défi qui n''est pas actif : refusée'
);
select is((public.admin_cancel_challenge(903)) ->> 'status', 'cancelled', 'annulation d''un défi à venir sans participation');
select throws_ok(
  $$ select public.admin_publish_challenge(32000) $$,
  'P0001', 'HUTE_NOT_FOUND', 'défi inconnu'
);

-- ---------------------------------------------------------------------------------------------
-- Journal (RG-MOD-02)
-- ---------------------------------------------------------------------------------------------
reset role;
select ok(
  exists (select 1 from public.admin_actions
          where target_table = 'challenges' and target_id = '902' and action = 'update'
            and admin_id = '00000000-0000-4000-8000-0000000000e1'
            and details ->> 'origin' = 'api' and details -> 'changes' ? 'ends_at'),
  'clôture journalisée : admin, origine API, nouvelle fin'
);
select ok(
  exists (select 1 from public.admin_actions
          where target_table = 'challenges' and target_id = '903' and action = 'update'
            and details -> 'changes' -> 'state' = '["scheduled", "cancelled"]'::jsonb),
  'annulation journalisée avec l''ancien et le nouvel état'
);

select * from finish();
rollback;
