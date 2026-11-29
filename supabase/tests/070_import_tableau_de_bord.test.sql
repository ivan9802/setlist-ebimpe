-- Lot 4 de l'administration : import CSV du catalogue (UC-13, RG-CAT-06, RG-CAT-07, CA-20) et
-- tableau de bord (UC-19, D-2). Les appels passent par le rôle authenticated, comme l'écran admin.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

delete from public.playlists;
delete from public.track_stats;
delete from public.guest_stats;
update public.share_counters set count = 0;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000d1', 'admin-lot4@exemple.ci'),
  ('00000000-0000-4000-8000-0000000000d2', 'fan-lot4@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000d1');

create temporary table counts_before as
select (select count(*) from public.projects) as projects, (select count(*) from public.tracks) as tracks;
grant select on counts_before to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.admin_import_catalog(jsonb, boolean)', 'execute'), 'anon : import non exécutable');
select ok(not has_function_privilege('anon', 'public.admin_dashboard()', 'execute'), 'anon : tableau de bord non exécutable');
select ok(not has_function_privilege('service_role', 'public.admin_import_catalog(jsonb, boolean)', 'execute'), 'service_role (Worker) : import non exécutable');

set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000d2", "aal": "aal2"}';
select throws_ok($$ select public.admin_import_catalog('[]') $$, '42501', 'HUTE_FORBIDDEN', 'utilisateur sans rôle admin : import refusé');
select throws_ok($$ select public.admin_dashboard() $$, '42501', 'HUTE_FORBIDDEN', 'utilisateur sans rôle admin : tableau de bord refusé');
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000d1", "aal": "aal1"}';
select throws_ok($$ select public.admin_import_catalog('[]') $$, '42501', 'HUTE_FORBIDDEN', 'admin sans TOTP (aal1) : import refusé (CA-18)');
select throws_ok($$ select public.admin_dashboard() $$, '42501', 'HUTE_FORBIDDEN', 'admin sans TOTP (aal1) : tableau de bord refusé (CA-18)');

-- Admin en aal2 pour la suite.
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000d1", "aal": "aal2"}';

-- ---------------------------------------------------------------------------------------------
-- Rapport d'erreurs (maquette A3b)
-- ---------------------------------------------------------------------------------------------
select throws_ok($$ select public.admin_import_catalog('"texte"') $$, 'P0001', 'HUTE_IMPORT_INVALID', 'charge qui n''est pas un tableau : refusée');
select is(public.admin_import_catalog('[]') -> 'errors' -> 0 ->> 'issue', 'empty', 'fichier vide signalé');
select is(
  public.admin_import_catalog((select jsonb_agg(jsonb_build_object('titre', 'T' || i, 'type_titre', 'solo'))
                               from generate_series(1, 1001) i)) -> 'errors' -> 0,
  '{"line": null, "field": null, "issue": "too_many_rows", "detail": 1000}'::jsonb,
  'plus de 1 000 lignes : refusé'
);

create temporary table bad_report as
select public.admin_import_catalog($$[
  {"projet": "Projet test", "type_projet": "album", "titre": "Correct", "type_titre": "solo"},
  {"projet": "Projet test", "titre": "", "type_titre": "rap", "annee": "1850", "duree_s": "3 min",
   "pochette_url": "http://exemple.ci/a.jpg", "actif": "peut-être", "commentaire": "x"},
  {"projet": "Projet test", "titre": "Doublon", "type_titre": "solo", "ordre": "-1"},
  {"projet": "projet TEST", "titre": "doublon", "type_titre": "solo"},
  {"projet": "Projet test", "type_projet": "ep", "titre": "Autre", "type_titre": "solo"},
  {"projet": "Projet sans type", "titre": "Orphelin", "type_titre": "solo"},
  {"titre": "Hors projet sans type"},
  {"type_projet": "single", "titre": "Type sans projet", "type_titre": "solo"},
  {"_line": "42", "titre": "Titre beaucoup trop long Titre beaucoup trop long Titre beaucoup trop long Titre beaucoup trop long Titre beaucoup trop long, vraiment", "type_titre": "solo"}
]$$) as r;
grant select on bad_report to authenticated;

select is((select r ->> 'ok' from bad_report), 'false', 'CA-20 : une ligne invalide, l''import est refusé');
select ok((select r -> 'errors' @> '[{"line": 1, "field": "commentaire", "issue": "unknown_column"}]' from bad_report), 'colonne inconnue signalée sur l''en-tête');
select ok((select r -> 'errors' @> '[{"line": 3, "field": "titre", "issue": "required"}]' from bad_report), 'titre manquant');
select ok((select r -> 'errors' @> '[{"line": 3, "field": "type_titre", "issue": "invalid_value"}]' from bad_report), 'type de titre inconnu');
select ok((select r -> 'errors' @> '[{"line": 3, "field": "annee", "issue": "out_of_range"}]' from bad_report), 'année hors bornes');
select ok((select r -> 'errors' @> '[{"line": 3, "field": "duree_s", "issue": "invalid_value"}]' from bad_report), 'durée illisible');
select ok((select r -> 'errors' @> '[{"line": 3, "field": "pochette_url", "issue": "not_https"}]' from bad_report), 'pochette hors HTTPS');
select ok((select r -> 'errors' @> '[{"line": 3, "field": "actif", "issue": "invalid_value"}]' from bad_report), 'actif ni oui ni non');
select ok((select r -> 'errors' @> '[{"line": 4, "field": "ordre", "issue": "invalid_value"}]' from bad_report), 'ordre négatif');
select ok((select r -> 'errors' @> '[{"line": 5, "field": "titre", "issue": "duplicate", "detail": 4}]' from bad_report), 'doublon sans tenir compte de la casse, avec la ligne d''origine');
select ok((select r -> 'errors' @> '[{"line": 6, "field": "type_projet", "issue": "inconsistent", "detail": 2}]' from bad_report), 'type de projet contradictoire entre deux lignes');
select ok((select r -> 'errors' @> '[{"line": 7, "field": "type_projet", "issue": "required"}]' from bad_report), 'projet nouveau sans type');
select ok((select r -> 'errors' @> '[{"line": 8, "field": "type_titre", "issue": "required"}]' from bad_report), 'morceau nouveau sans type');
select ok((select r -> 'errors' @> '[{"line": 9, "field": "projet", "issue": "required"}]' from bad_report), 'type de projet sans projet');
select ok((select r -> 'errors' @> '[{"line": 42, "field": "titre", "issue": "too_long", "detail": 120}]' from bad_report), 'numéro de ligne fourni par le navigateur (_line) repris');

reset role;
select is(
  (select count(*) from public.projects) || '/' || (select count(*) from public.tracks),
  (select projects || '/' || tracks from counts_before),
  'RG-CAT-06 : rien n''a été écrit'
);
set local role authenticated;

-- ---------------------------------------------------------------------------------------------
-- Aperçu puis import
-- ---------------------------------------------------------------------------------------------
create temporary table good_file as select $$[
  {"projet": "Ultra Lot 4", "type_projet": "Album", "annee_projet": "2026", "titre": "Éclaté", "type_titre": "solo", "duree_s": "3:45", "ordre": "1"},
  {"projet": "ultra lot 4", "titre": "Deuxième", "type_titre": "collaboration", "featuring": "Invité", "duree_s": "201", "ordre": "2"},
  {"projet": "Ultra Lot 4", "titre": "Caché", "type_titre": "solo", "actif": "non"},
  {"titre": "Freestyle lot 4", "type_titre": "freestyle", "pochette_url": "https://exemple.ci/f.jpg"}
]$$::jsonb as f;
grant select on good_file to authenticated;

select is(
  public.admin_import_catalog((select f from good_file), true),
  '{"ok": true, "dryRun": true, "projects": {"created": 1, "updated": 0}, "tracks": {"created": 4, "updated": 0, "unchanged": 0}}'::jsonb,
  'aperçu : 1 projet et 4 morceaux à créer'
);
reset role;
select is((select count(*) from public.tracks), (select tracks from counts_before), 'aperçu : rien n''est écrit');
set local role authenticated;

select is(
  public.admin_import_catalog((select f from good_file)),
  '{"ok": true, "dryRun": false, "projects": {"created": 1, "updated": 0}, "tracks": {"created": 4, "updated": 0, "unchanged": 0}}'::jsonb,
  'import appliqué : mêmes comptes que l''aperçu'
);

reset role;
select is(
  (select row(p.project_type, p.release_year)::text from public.projects p where p.name = 'Ultra Lot 4'),
  '(album,2026)',
  'projet créé une seule fois, type mis en minuscules'
);
select is(
  (select array_agg(t.title || ':' || coalesce(t.duration_seconds::text, '-') || ':' || t.is_active order by t.display_order nulls last, t.title)
   from public.tracks t join public.projects p on p.id = t.project_id where p.name = 'Ultra Lot 4'),
  array['Éclaté:225:true', 'Deuxième:201:true', 'Caché:-:false'],
  'morceaux créés : durée « 3:45 » convertie, « actif = non » respecté, cellule vide laissée vide (RG-CAT-07)'
);
select is((select project_id from public.tracks where title = 'Freestyle lot 4'), null, 'morceau sans projet : « Hors projet »');
select is(
  (select details - 'rows' from public.admin_actions where action = 'catalog_import' order by id desc limit 1),
  '{"projects": {"created": 1, "updated": 0}, "tracks": {"created": 4, "updated": 0, "unchanged": 0}}'::jsonb,
  'import journalisé avec ses comptes'
);
select is(
  (select count(*)::int from public.admin_actions
   where target_table = 'tracks' and action = 'insert' and details ->> 'origin' = 'api'
     and admin_id = '00000000-0000-4000-8000-0000000000d1'),
  4,
  'chaque morceau créé est au journal, avec l''admin et l''origine'
);
set local role authenticated;

select is(
  public.admin_import_catalog((select f from good_file)) -> 'tracks',
  '{"created": 0, "updated": 0, "unchanged": 4}'::jsonb,
  'réimport du même fichier : rien ne change'
);
select is(
  public.admin_import_catalog('[{"projet": "ULTRA LOT 4", "annee_projet": "2025", "titre": "eclate", "duree_s": "200"}]'),
  '{"ok": true, "dryRun": false, "projects": {"created": 0, "updated": 1}, "tracks": {"created": 0, "updated": 1, "unchanged": 0}}'::jsonb,
  'correspondance sans casse ni accents : projet et morceau mis à jour, pas recréés'
);
reset role;
select is(
  (select t.title || ':' || t.duration_seconds || ':' || t.track_type || ':' || p.name || ':' || p.release_year
   from public.tracks t join public.projects p on p.id = t.project_id where t.title_search = 'eclate' and p.name = 'Ultra Lot 4'),
  'Éclaté:200:solo:Ultra Lot 4:2025',
  'aucun renommage ; cellule vide = valeur conservée'
);

-- ---------------------------------------------------------------------------------------------
-- Tableau de bord
-- ---------------------------------------------------------------------------------------------
insert into public.tracks (id, title, track_type) overriding system value values
  (4001, 'Titre A du tableau', 'solo'), (4002, 'Titre B du tableau', 'solo');
insert into public.guests (id, artist_name) overriding system value values (4001, 'Guest du tableau');
insert into public.playlists (public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version,
                              compose_duration_s, created_at) values
  ('TDB0000001', 'Fan un', '{4001,4002}', '{4001}', 'ffffffff-0000-4000-8000-000000000001', '1.0', 60, '2026-12-18 09:10+00'),
  ('TDB0000002', 'Fan deux', '{4001}', '{4001}', 'ffffffff-0000-4000-8000-000000000002', '1.0', 120, '2026-12-18 09:40+00'),
  ('TDB0000003', 'Fan trois', '{4002,4001}', '{}', 'ffffffff-0000-4000-8000-000000000003', '1.0', 180, '2026-12-18 21:00+00'),
  ('TDB0000004', 'Fan quatre', '{4001}', '{}', 'ffffffff-0000-4000-8000-000000000004', '1.0', null, '2026-12-19 10:00+00'),
  ('TDB0000005', 'Fan exclu', '{4002}', '{}', 'ffffffff-0000-4000-8000-000000000005', '1.0', 30, '2026-12-19 11:00+00');
select private.refresh_stats_full();
select public.admin_set_playlist_status('TDB0000005', 'excluded', 'insulting');
update public.share_counters set count = case channel when 'whatsapp' then 3 when 'copy' then 1 else 0 end;

set local role authenticated;
create temporary table dash as select public.admin_dashboard() as d;
reset role;

select is(
  (select d -> 'totals' from dash),
  '{"participations": 4, "excluded": 1, "pending": 0, "shares": 4}'::jsonb,
  'tuiles : participations, exclusions, partages'
);
select is(
  (select d -> 'byDay' from dash),
  '[{"day": "2026-12-18", "participations": 3, "excluded": 0}, {"day": "2026-12-19", "participations": 1, "excluded": 1}]'::jsonb,
  'volumes par jour, en heure d''Abidjan'
);
select is(
  (select array_agg((h ->> 'participations')::int order by (h ->> 'hour')::int) filter (where (h ->> 'participations')::int > 0)
   || array[jsonb_array_length(d -> 'byHour')]
   from dash, jsonb_array_elements(d -> 'byHour') h group by d),
  array[2, 1, 1, 24],
  'volumes par heure : 24 entrées, exclusions non comptées'
);
select is(
  (select d -> 'composeDuration' from dash),
  '{"samples": 3, "median": 120, "q1": 90, "q3": 150}'::jsonb,
  'D-2 : médiane et quartiles des durées, exclusions et durées absentes écartées'
);
select is(
  (select jsonb_build_array(d -> 'shares' -> 'whatsapp', d -> 'topTracks' -> 0, d -> 'topGuests' -> 0) from dash),
  '[3, {"id": 4001, "title": "Titre A du tableau", "selections": 4, "firstPositions": 3},
       {"id": 4001, "name": "Guest du tableau", "selections": 2}]'::jsonb,
  'partages par canal et classements, même sous les seuils publics'
);

select * from finish();
rollback;
