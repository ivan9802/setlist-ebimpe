-- Procédures d'exploitation (docs/procedures/*.md) : chaque requête « Agir » et « Vérifier » des
-- fiches est rejouée ici, telle qu'elle est écrite, en connexion SQL directe comme dans l'éditeur
-- Supabase. Si une migration casse une procédure, ce test échoue.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

delete from public.playlists;
delete from public.track_stats;
delete from public.guest_stats;
insert into public.tracks (id, title, track_type) overriding system value values
  (12, 'Titre de procédure', 'solo') on conflict (id) do update set is_active = true;
insert into public.guests (id, artist_name) overriding system value values
  (3, 'Guest de procédure') on conflict (id) do update set is_active = true;
insert into public.playlists (public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version)
values ('K7QM2XH9PA', 'Pseudo à problème', '{12}', '{3}', 'eeeeeeee-0000-4000-8000-000000000001', '1.0');

-- ---------------------------------------------------------------------------------------------
-- admin-console-sql.md §1 : compte administrateur
-- ---------------------------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000c3', 'admin@exemple.ci');

insert into public.admin_users (user_id)
select id from auth.users where email = 'admin@exemple.ci'
on conflict (user_id) do nothing;
select lives_ok(
  $$ insert into public.admin_users (user_id)
     select id from auth.users where email = 'admin@exemple.ci'
     on conflict (user_id) do nothing $$,
  '§1 : inscrire l''admin deux fois ne fait pas d''erreur'
);
select is(
  (select count(*)::int from public.admin_users a join auth.users u on u.id = a.user_id where u.email = 'admin@exemple.ci'),
  1,
  '§1 : l''admin est inscrit une seule fois'
);
select is(public.is_admin(), true, 'connexion SQL directe : droits d''admin, sans TOTP');

-- ---------------------------------------------------------------------------------------------
-- admin-console-sql.md §2 : termes interdits
-- ---------------------------------------------------------------------------------------------
select is(private.nickname_is_blocked(private.normalize_nickname('Pseudo à tester')), false, '§2 : vérifier un pseudo');
insert into public.blocked_terms (term, match_mode, category) values ('terme', 'word', 'injure');
select is((select term_squashed from public.blocked_terms where term = 'terme'), 'terme', '§2 : terme ajouté, forme comprimée calculée');
select is(private.nickname_is_blocked(private.normalize_nickname('Le terme')), true, '§2 : le terme s''applique aussitôt');
delete from public.blocked_terms where term = 'terme';
select is(private.nickname_is_blocked(private.normalize_nickname('Le terme')), false, '§2 : terme retiré');

-- ---------------------------------------------------------------------------------------------
-- admin-console-sql.md §3 : retirer et remettre un titre ou un guest
-- ---------------------------------------------------------------------------------------------
update public.tracks set is_active = false where id = 12;
update public.guests set is_active = false where id = 3;
select ok(
  not exists (select 1 from jsonb_array_elements(public.get_catalog() -> 'tracks') t where (t ->> 'id')::int = 12),
  '§3 : titre retiré du catalogue public'
);
select is(
  public.get_public_playlist('K7QM2XH9PA') -> 'tracks' -> 0 ->> 'title',
  (select title::text from public.tracks where id = 12),
  '§3 : la set-list qui le contient l''affiche toujours (RG-CAT-04)'
);
update public.tracks set is_active = true where id = 12;
update public.guests set is_active = true where id = 3;
select ok(
  exists (select 1 from jsonb_array_elements(public.get_catalog() -> 'tracks') t where (t ->> 'id')::int = 12),
  '§3 : titre remis'
);
select throws_ok($$ delete from public.tracks where id = 12 $$, 'P0001', 'HUTE_ITEM_REFERENCED', 'règle d''or 4 : un titre choisi ne se supprime pas');
select throws_ok(
  $$ update public.playlists set nickname = 'Autre' where public_code = 'K7QM2XH9PA' $$,
  'P0001', 'HUTE_PLAYLIST_IMMUTABLE', 'règle d''or 3 : une set-list ne se modifie pas directement'
);

-- ---------------------------------------------------------------------------------------------
-- admin-console-sql.md §4 et §5 : statistiques et journal
-- ---------------------------------------------------------------------------------------------
select lives_ok($$ select computed_at, payload -> 'totals' as totals from public.stats_snapshot $$, '§4 : lire le dernier calcul');
select is(
  (select schedule from cron.job where jobname = 'hute-refresh-stats'),
  '* * * * *',
  '§4 : la tâche planifiée tourne chaque minute'
);
select lives_ok($$ select private.refresh_stats_full() $$, '§4 : recalcul complet');
select is((public.get_stats() -> 'totals' ->> 'participations')::int, 1, '§4 : la set-list de test est comptée');
select lives_ok(
  $$ select created_at, action, target_table, target_id, details ->> 'origin' as origine, details
     from public.admin_actions order by id desc limit 50 $$,
  '§5 : lire le journal'
);

-- ---------------------------------------------------------------------------------------------
-- exclusion.md et retrait.md
-- ---------------------------------------------------------------------------------------------
select is(
  (select nickname::text from public.playlists where nickname ilike '%problème%' order by created_at desc limit 1),
  'Pseudo à problème',
  'exclusion §1 : trouver par pseudo'
);
select is(
  public.admin_set_playlist_status('K7QM2XH9PA', 'excluded', 'insulting', 'Pseudo injurieux signalé par un fan'),
  '{"code": "K7QM2XH9PA", "status": "excluded"}'::jsonb,
  'exclusion §2 : réponse attendue'
);
select is(public.get_public_playlist('K7QM2XH9PA'), null, 'exclusion §3 : page publique introuvable');
select is(
  (select counted from public.playlists where public_code = 'K7QM2XH9PA'),
  false,
  'exclusion §3 : plus comptée'
);
select ok(
  exists (select 1 from public.admin_actions where target_id = 'K7QM2XH9PA' and action = 'playlist_exclude'),
  'exclusion §3 : action au journal'
);
select is(
  public.admin_set_playlist_status('K7QM2XH9PA', 'valid') ->> 'status',
  'valid',
  'exclusion §4 : rétablir'
);
select is(
  public.admin_set_playlist_status('K7QM2XH9PA', 'excluded', 'author_request', 'Demande reçue le JJ/MM, traitée le JJ/MM') ->> 'status',
  'excluded',
  'retrait §3 : motif « demande de l''auteur »'
);

-- ---------------------------------------------------------------------------------------------
-- campagne.md
-- ---------------------------------------------------------------------------------------------
update public.campaign_settings
set campaign_name = 'HIMRA ULTRA TRACKLIST EXPERIENCE',
    event_label = 'JJ.MM · Stade d''Ebimpé',
    event_date = '2026-12-26',
    notice_version = '1.0';
update public.campaign_settings set is_open = true, opens_at = null, closes_at = null;
select is(public.get_catalog() -> 'campaign' ->> 'isOpen', 'true', 'campagne §2 : ouverte maintenant');

update public.campaign_settings
set is_open = true,
    opens_at = '2026-12-17 08:00:00+00',
    closes_at = '2026-12-25 23:59:00+00';
select is(
  public.get_catalog() -> 'campaign' ->> 'isOpen',
  case when now() >= '2026-12-17 08:00:00+00' and now() < '2026-12-25 23:59:00+00' then 'true' else 'false' end,
  'campagne §3 : la programmation décide'
);

update public.campaign_settings set is_open = false;
select is(public.get_catalog() -> 'campaign' ->> 'isOpen', 'false', 'campagne §4 : clôturée, l''action manuelle l''emporte');

update public.campaign_settings set is_open = true, closes_at = null;
update public.campaign_settings set opens_at = null;
select is(public.get_catalog() -> 'campaign' ->> 'isOpen', 'true', 'campagne §5 : rouverte');

-- ---------------------------------------------------------------------------------------------
-- admin-console-sql.md §6 : vider les participations de test
-- ---------------------------------------------------------------------------------------------
update public.campaign_settings set is_open = false;
delete from public.playlists;
delete from public.track_stats;
delete from public.guest_stats;
update public.share_counters set count = 0;
select private.build_stats_snapshot();
select is(
  public.get_stats() -> 'totals',
  '{"participations": 0, "trackSelections": 0, "castings": 0}'::jsonb,
  '§6 : compteurs remis à zéro'
);

-- ---------------------------------------------------------------------------------------------
-- admin-console-sql.md §7 : suppression définitive, les agrégats restent
-- ---------------------------------------------------------------------------------------------
insert into public.playlists (public_code, nickname, track_ids, idempotency_key, notice_version)
values ('PRGE000001', 'Fan', '{12}', 'eeeeeeee-0000-4000-8000-000000000002', '1.0');
select private.refresh_stats_full();
select cron.unschedule('hute-refresh-stats');
delete from public.playlists;
select is(
  (public.get_stats() -> 'totals' ->> 'participations')::int,
  1,
  '§7 : après la purge, les agrégats publiés sont conservés'
);

select * from finish();
rollback;
