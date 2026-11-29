-- Images du catalogue : pochettes des projets et des titres, portraits des guests (UC-14).
--
-- La CSP n'autorise les images que de la même origine et du projet Supabase (img-src) : une image
-- doit donc être hébergée ici, pas sur un site tiers. L'admin dépose le fichier (tableau de bord
-- Supabase → Storage → catalogue), copie son URL publique et la colle dans le champ « Pochette » ou
-- « Image » de l'écran admin, ou dans la colonne pochette_url de l'import CSV.
--
-- Lecture publique (seau public, URL /storage/v1/object/public/catalogue/...). Écriture réservée à
-- l'admin (is_admin : rôle authenticated, aal2, admin_users). 500 Ko au plus, WebP, JPEG ou PNG.
-- Un visuel n'est publié qu'avec l'accord de son ayant droit (cadrage D-3, RG-PAR-04).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalogue', 'catalogue', true, 512000, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "catalogue_admin_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'catalogue' and public.is_admin());

create policy "catalogue_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'catalogue' and public.is_admin());

create policy "catalogue_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'catalogue' and public.is_admin())
  with check (bucket_id = 'catalogue' and public.is_admin());

create policy "catalogue_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'catalogue' and public.is_admin());
