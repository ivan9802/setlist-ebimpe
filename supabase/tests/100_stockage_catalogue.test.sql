-- Seau d'images du catalogue (migration 20261129000400) : public en lecture, écriture réservée à
-- l'admin en aal2, taille et formats limités.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

select is(
  (select row(public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'catalogue'),
  '(t,512000,"{image/webp,image/jpeg,image/png}")',
  'seau public, 500 Ko, WebP, JPEG ou PNG'
);
select is(
  (select array_agg(policyname::text order by policyname) from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname like 'catalogue\_%'),
  array['catalogue_admin_delete', 'catalogue_admin_insert', 'catalogue_admin_select', 'catalogue_admin_update'],
  'quatre politiques, toutes pour l''admin'
);
select ok(
  not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
              and policyname like 'catalogue\_%' and (roles <> '{authenticated}'
                or coalesce(qual, with_check) !~ 'is_admin\(\)')),
  'chaque politique vise authenticated et exige is_admin()'
);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000f1', 'admin-images@exemple.ci'),
  ('00000000-0000-4000-8000-0000000000f2', 'fan-images@exemple.ci');
insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000f1');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('catalogue', 'anon.webp') $$,
  '42501', null, 'anon : dépôt refusé'
);

set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000f2", "aal": "aal2"}';
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('catalogue', 'fan.webp') $$,
  '42501', null, 'utilisateur sans rôle admin : dépôt refusé'
);

set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000f1", "aal": "aal1"}';
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('catalogue', 'aal1.webp') $$,
  '42501', null, 'admin sans TOTP (aal1) : dépôt refusé'
);

set local request.jwt.claims = '{"role": "authenticated", "sub": "00000000-0000-4000-8000-0000000000f1", "aal": "aal2"}';
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('catalogue', 'projets/omega.webp') $$,
  'admin en aal2 : dépôt accepté'
);
-- La suppression passe par l'API Storage : Supabase interdit le DELETE direct sur storage.objects.
-- La politique catalogue_admin_delete est vérifiée plus haut (rôle et is_admin()).
select is(
  (select count(*)::int from storage.objects where bucket_id = 'catalogue' and name = 'projets/omega.webp'),
  1,
  'admin en aal2 : le fichier déposé lui est visible (politique de lecture)'
);

select * from finish();
rollback;
