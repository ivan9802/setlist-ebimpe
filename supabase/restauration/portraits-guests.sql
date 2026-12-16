-- Portraits des guests : fichiers fournis par le porteur (images_artiste_guest/) et portraits
-- sous licence libre (Wikimedia Commons). Images servies depuis public/images/guests/.
-- À coller dans l'éditeur SQL Supabase de la PRÉPRODUCTION, une fois les images déployées
-- (sinon elles s'affichent cassées). Remplace portraits-licence-libre.sql (même contenu, plus large).
-- Ne touche que les guests sans portrait, au nom exact ; rejouable sans effet de bord.
-- La validation pour les images partagées (DEF-34) reste à faire dans l'admin.
begin;

update public.guests as g
set image_url = v.image_url, image_source = v.image_source
from (values
  ('3xdavs & JR',                   '/images/guests/3xdavs-jr.webp',     'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('AsapJo',                        '/images/guests/asapjo.webp',        'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('DMC SOUTH',                     '/images/guests/dmc-south.webp',     'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('døpelym',                       '/images/guests/dopelym.webp',       'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('Dehmo & Hache-P',               '/images/guests/dehmo-hache-p.webp', 'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('Jeune Morty',                   '/images/guests/jeune-morty.webp',   'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('KAGE & Lamoula$',               '/images/guests/kage-lamoula.webp',  'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('LEVELSANTANA',                  '/images/guests/levelsantana.webp',  'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('Saamou',                        '/images/guests/saamou.webp',        'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('SLAI',                          '/images/guests/slai.webp',          'Fichier fourni par le porteur du projet, 16/12/2026'),
  ('Kodes',                         '/images/guests/kodes.webp',         'Wikimedia Commons, « Kodes en 2019.png », VL., CC BY 3.0, recadrée'),
  ('Ninho (avec No Pain No Gain)',  '/images/guests/ninho.webp',         'Wikimedia Commons, « Festival des Vieilles Charrues 2022 - Ninho - 004.jpg », Fab_Photo_29, CC BY-SA 2.0, recadrée'),
  ('Suspect 95',                    '/images/guests/suspect-95.webp',    'Wikimedia Commons, « Suspect 95 - 5.jpg », Aman ADO, CC BY-SA 4.0, recadrée')
) as v(artist_name, image_url, image_source)
where g.artist_name = v.artist_name and g.image_url is null;

-- Aya Nakamura : déjà présente mais désactivée (ancienne image du stockage) en préproduction ;
-- on la réactive avec le nouveau portrait, sinon on la crée. Catégorie à régler dans l'admin.
update public.guests
set image_url = '/images/guests/aya-nakamura.webp',
    image_source = 'Fichier fourni par le porteur du projet, 16/12/2026',
    is_active = true
where artist_name = 'Aya Nakamura';

insert into public.guests (artist_name, image_url, image_source)
select 'Aya Nakamura', '/images/guests/aya-nakamura.webp', 'Fichier fourni par le porteur du projet, 16/12/2026'
where not exists (select 1 from public.guests where artist_name = 'Aya Nakamura');

-- Guests sans portrait : retirés du catalogue public (désactivés, pas supprimés : la base refuse
-- de supprimer un guest déjà choisi, et les castings gardent ses identifiants). Réactivables dans
-- l'admin dès qu'un portrait autorisé est fourni.
update public.guests
set is_active = false
where image_url is null
  and artist_name in (
    'Booskap', 'Izi Life', 'Joe Young', 'Liim''s', 'OZAKI & Blitza', 'Zlatan & BabyDaiz',
    'Kwaku DMC, Reggie, O''Kenneth & Beeztrap KOTM'
  );

-- Nom affiché simplifié (fait en préproduction le 16/12/2026), après la pose du portrait.
update public.guests set artist_name = 'Ninho'
where artist_name = 'Ninho (avec No Pain No Gain)' and is_active;

-- Portraits validés pour les images partagées (DEF-34), décision du porteur du 16/12/2026.
-- Journalisé par le déclencheur d'audit. Retirer ce bloc pour ne pas valider.
update public.guests
set image_validated_at = now()
where is_active and image_url like '/images/guests/%' and image_validated_at is null;

-- Contrôle : 14 lignes attendues, puis les guests actifs encore en monogramme (0 attendu).
select artist_name, image_url from public.guests
where image_url in (
  '/images/guests/3xdavs-jr.webp', '/images/guests/asapjo.webp', '/images/guests/dmc-south.webp',
  '/images/guests/dopelym.webp', '/images/guests/dehmo-hache-p.webp', '/images/guests/jeune-morty.webp',
  '/images/guests/kage-lamoula.webp', '/images/guests/levelsantana.webp', '/images/guests/saamou.webp',
  '/images/guests/slai.webp', '/images/guests/kodes.webp', '/images/guests/ninho.webp',
  '/images/guests/suspect-95.webp', '/images/guests/aya-nakamura.webp'
)
order by artist_name;

select artist_name as encore_en_monogramme from public.guests
where image_url is null and is_active
order by artist_name;

commit;
