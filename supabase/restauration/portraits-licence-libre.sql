-- Portraits sous licence libre (Wikimedia Commons), fichiers dans public/images/guests/.
-- À exécuter par le porteur, une fois les images publiées par un déploiement (sinon elles
-- s'affichent cassées). Ne touche que les guests sans portrait, au nom exact. La validation pour
-- les images partagées (DEF-34) reste une action de l'admin, journalisée.
-- Crédits affichés dans les mentions légales (section « Crédits photo »).
begin;

update public.guests
set image_url = '/images/guests/kodes.webp',
    image_source = 'Wikimedia Commons, « Kodes en 2019.png », VL., CC BY 3.0, recadrée'
where artist_name = 'Kodes' and image_url is null;

update public.guests
set image_url = '/images/guests/ninho.webp',
    image_source = 'Wikimedia Commons, « Festival des Vieilles Charrues 2022 - Ninho - 004.jpg », Fab_Photo_29, CC BY-SA 2.0, recadrée'
where artist_name = 'Ninho (avec No Pain No Gain)' and image_url is null;

update public.guests
set image_url = '/images/guests/suspect-95.webp',
    image_source = 'Wikimedia Commons, « Suspect 95 - 5.jpg », Aman ADO, CC BY-SA 4.0, recadrée'
where artist_name = 'Suspect 95' and image_url is null;

-- Contrôle : 3 lignes attendues.
select artist_name, image_url, image_source from public.guests
where image_url in ('/images/guests/kodes.webp', '/images/guests/ninho.webp', '/images/guests/suspect-95.webp');

commit;
