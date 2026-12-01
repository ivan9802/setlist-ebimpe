-- Images du catalogue (migration 20261130000100, audit T-26) : adresse https:// ou chemin /images/…
-- du site, identique en préproduction et en production. Joué avec le rôle de l'écran admin.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000a7', 'admin-chemins@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000a7');
set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000a7", "aal": "aal2"}';

select lives_ok(
  $$ insert into public.projects (name, project_type, cover_url) values ('Chemin A', 'album', '/images/projets/omega.webp') $$,
  'pochette de projet : chemin /images/ accepté'
);
select lives_ok(
  $$ insert into public.tracks (title, track_type, cover_url) values ('Chemin B', 'solo', '/images/titres/sous-dossier/b_1.jpeg') $$,
  'pochette de titre : sous-dossier et .jpeg acceptés'
);
select lives_ok(
  $$ insert into public.guests (artist_name, image_url) values ('Chemin C', '/images/guests/la-fouine.png') $$,
  'portrait de guest : .png accepté'
);
select lives_ok(
  $$ insert into public.projects (name, project_type, cover_url) values ('Chemin D', 'album', 'https://exemple.ci/a.webp') $$,
  'adresse https:// toujours acceptée'
);
select throws_ok(
  $$ insert into public.projects (name, project_type, cover_url) values ('Chemin E', 'album', '/images/../secret.webp') $$,
  '23514', null, 'remontée « .. » refusée'
);
select throws_ok(
  $$ insert into public.projects (name, project_type, cover_url) values ('Chemin F', 'album', '/images/.cache/a.webp') $$,
  '23514', null, 'segment caché refusé'
);
select throws_ok(
  $$ insert into public.projects (name, project_type, cover_url) values ('Chemin G', 'album', '/images/a.gif') $$,
  '23514', null, 'format non prévu refusé'
);
select throws_ok(
  $$ insert into public.projects (name, project_type, cover_url) values ('Chemin H', 'album', '/autre/a.webp') $$,
  '23514', null, 'chemin hors de /images/ refusé'
);
select throws_ok(
  $$ insert into public.projects (name, project_type, cover_url) values ('Chemin I', 'album', 'http://exemple.ci/a.webp') $$,
  '23514', null, 'http:// refusé'
);
select throws_ok(
  $$ insert into public.guests (artist_name, reference_url) values ('Chemin J', '/images/guests/j.webp') $$,
  '23514', null, 'lien externe d''un guest : toujours https:// uniquement'
);

select is(
  public.admin_import_catalog('[{"titre": "Import chemin", "type_titre": "solo", "pochette_url": "/images/titres/import.webp"}]', true) ->> 'ok',
  'true',
  'import CSV : chemin /images/ accepté'
);
select is(
  public.admin_import_catalog('[{"titre": "Import chemin", "type_titre": "solo", "pochette_url": "/images/../import.webp"}]') -> 'errors' -> 0,
  '{"line": 2, "field": "pochette_url", "issue": "not_https"}'::jsonb,
  'import CSV : chemin invalide signalé'
);

select * from finish();
rollback;
