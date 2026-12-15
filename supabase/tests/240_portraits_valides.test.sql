-- DEF-34 : validation des portraits pour les images partagées. Données de test (ids 2401+).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into public.guests (id, artist_name, is_active, image_url) overriding system value values
  (2401, 'Guest portrait validé', true, '/images/guests/a.webp'),
  (2402, 'Guest sans portrait', true, null);

select throws_ok(
  $$ update public.guests set image_validated_at = now() where id = 2402 $$,
  '23514', null, 'pas de validation sans portrait'
);
select lives_ok(
  $$ update public.guests set image_validated_at = now(), image_source = 'Photo officielle'
     where id = 2401 $$,
  'l''admin valide un portrait et note sa source'
);
select is(
  (select g ->> 'imageShareable' from jsonb_array_elements(public.get_catalog() -> 'guests') g
   where (g ->> 'id')::int = 2401),
  'true', 'get_catalog : portrait validé, partageable'
);
select is(
  (select g ->> 'imageShareable' from jsonb_array_elements(public.get_catalog() -> 'guests') g
   where (g ->> 'id')::int = 2402),
  'false', 'get_catalog : sans portrait, pas partageable'
);

update public.guests set image_url = '/images/guests/b.webp' where id = 2401;
select is(
  (select image_validated_at from public.guests where id = 2401), null,
  'portrait remplacé : validation retirée'
);
update public.guests set image_url = '/images/guests/c.webp', image_validated_at = now()
where id = 2401;
select isnt(
  (select image_validated_at from public.guests where id = 2401), null,
  'portrait remplacé et validé dans la même écriture : validation gardée'
);
update public.guests set image_url = null where id = 2401;
select is(
  (select image_validated_at from public.guests where id = 2401), null,
  'portrait retiré : validation retirée'
);
select throws_ok(
  $$ update public.guests set image_source = repeat('x', 301) where id = 2401 $$,
  '23514', null, 'source limitée à 300 caractères'
);

select * from finish();
rollback;
