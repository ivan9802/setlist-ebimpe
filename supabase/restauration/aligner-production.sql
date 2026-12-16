-- Aligner la PRODUCTION (hute-prod) sur la préproduction : guests et réglages de campagne.
-- Généré le 16/12/2026 depuis hute-staging (51 guests actifs, portraits validés, DEF-34).
-- À exécuter par le porteur dans l'éditeur SQL du projet hute-prod, APRÈS une sauvegarde vérifiée
-- (CLAUDE.md). Les images sont déjà servies par la v1.3.0. Chaque écriture est journalisée par le
-- déclencheur d'audit (admin_actions).
--
-- Exécuté en production le 16/12/2026 : 51 guests et réglages identiques à la préproduction.
-- À lancer en entier, d'un seul coup : la table de travail guests_ref disparaît à la fin de la
-- transaction (relancer une partie donne « relation guests_ref does not exist »).
--
-- Ne touche pas : les titres et albums (la production a 13 featurings hors album de plus que la
-- préproduction, gardés), les set-lists, votes et castings déposés, l'ouverture de la campagne,
-- la version de la notice.
begin;

create temporary table guests_ref (
  artist_name text, category text, description text, image_url text,
  image_source text, reference_url text, display_order integer, validated boolean
) on commit drop;

insert into guests_ref values
  ('Philipayne', 'Côte d''Ivoire · Crew', 'Avec Himra : CONTRAT, Freestyle Drill Ivoire 4, JEU, Johnny patcheko, N''TAXAIRE, ON EST PAS DJAOULI, Y''A PAS MOUZINGUE', '/images/guests/philipayne.webp', NULL, 'https://www.deezer.com/artist/180756407', 1, true),
  ('Albinny', 'Côte d''Ivoire · Crew', 'Avec Himra : Jaloux, JEU, Y''a pas drap', '/images/guests/albinny.webp', NULL, 'https://www.deezer.com/artist/158354972', 2, true),
  ('SLAI', 'Côte d''Ivoire · Crew', 'Avec Himra : JEU', '/images/guests/slai.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', 'https://www.deezer.com/artist/16802', 3, true),
  ('Enfant Noir', 'Côte d''Ivoire · Crew', 'Avec Himra : I BORI LA, N''TAXAIRE', '/images/guests/enfant-noir.webp', NULL, 'https://www.deezer.com/artist/158044992', 4, true),
  ('AsapJo', 'Côte d''Ivoire · Crew', NULL, '/images/guests/asapjo.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', NULL, 5, true),
  ('Ismaël Isaac', 'Côte d''Ivoire', 'Avec Himra : LE TEMPS', '/images/guests/ismael-isaac.webp', NULL, 'https://www.deezer.com/artist/55407', 6, true),
  ('Suspect 95', 'Côte d''Ivoire', NULL, '/images/guests/suspect-95.webp', 'Wikimedia Commons, « Suspect 95 - 5.jpg », Aman ADO, CC BY-SA 4.0, recadrée', NULL, 7, true),
  ('Kadja', 'Côte d''Ivoire', 'Avec Himra : BLACKLIST, Johnny patcheko, TCHOUMAKAYA DRILL', '/images/guests/kadja.webp', NULL, 'https://www.deezer.com/artist/11542001', 8, true),
  ('J-Haine', 'Côte d''Ivoire', 'Avec Himra : Bébé Folita, Cui, Hahaaa, ICB, La petite, Mouman, Porno, Position, Santiago, TCHOUMAKAYA DRILL, TP, Watao', '/images/guests/j-haine.webp', NULL, 'https://www.deezer.com/artist/13442841', 9, true),
  ('Tchaikabo', 'Côte d''Ivoire', 'Avec Himra : Developpe, Mouiller Maillot, Tchoukou Tchoukou Drill', '/images/guests/tchaikabo.webp', NULL, 'https://www.deezer.com/artist/107072572', 10, true),
  ('Jojo le Barbu', 'Côte d''Ivoire', 'Avec Himra : HÉ TCHAI', '/images/guests/jojo-le-barbu.webp', NULL, 'https://www.deezer.com/artist/14873473', 11, true),
  ('Team 2 Poy', 'Côte d''Ivoire', 'Avec Himra : Tiens Ça Là-Bas', '/images/guests/team-2-poy.webp', NULL, 'https://www.deezer.com/artist/200631947', 12, true),
  ('Widgunz', 'Côte d''Ivoire', 'Avec Himra : My Bae, Sans Pression', '/images/guests/widgunz.webp', NULL, 'https://www.deezer.com/artist/12265454', 13, true),
  ('Jr La Melo', 'Côte d''Ivoire', 'Avec Himra : Piña Colada', '/images/guests/jr-la-melo.webp', NULL, 'https://www.deezer.com/artist/180363007', 14, true),
  ('Famous Freaky', 'Côte d''Ivoire', 'Avec Himra : Ma Nouvelle Go, Y''a pas drap', '/images/guests/famous-freaky.webp', NULL, 'https://www.deezer.com/artist/107509232', 15, true),
  ('3xdavs & JR', 'Côte d''Ivoire', NULL, '/images/guests/3xdavs-jr.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', NULL, 16, true),
  ('Fireman', 'Côte d''Ivoire', 'Avec Himra : Watao', '/images/guests/fireman.webp', NULL, 'https://www.deezer.com/artist/1212654', 17, true),
  ('YoungPro', 'Côte d''Ivoire', 'Avec Himra : Yafoy', '/images/guests/youngpro.webp', NULL, 'https://www.deezer.com/artist/118184402', 19, true),
  ('SK 07', 'Côte d''Ivoire', 'Avec Himra : Toi As Dit', '/images/guests/sk-07.webp', NULL, 'https://www.deezer.com/artist/86243952', 21, true),
  ('Aya Nakamura', NULL, 'Avec Himra : SÉCURITÉ', '/images/guests/aya-nakamura.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', 'https://www.deezer.com/artist/8909272', 22, true),
  ('DMC SOUTH', 'Côte d''Ivoire', NULL, '/images/guests/dmc-south.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', NULL, 22, true),
  ('LEVELSANTANA', 'Côte d''Ivoire', 'Avec Himra : No Cap', '/images/guests/levelsantana.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', 'https://www.deezer.com/artist/182726447', 23, true),
  ('Gazo', 'France', 'Avec Himra : Grrr pa, STRIP, TAPER CREER', '/images/guests/gazo.webp', NULL, 'https://www.deezer.com/artist/8873540', 24, true),
  ('Ninho', 'France', NULL, '/images/guests/ninho.webp', 'Wikimedia Commons, « Festival des Vieilles Charrues 2022 - Ninho - 004.jpg », Fab_Photo_29, CC BY-SA 2.0, recadrée', NULL, 25, true),
  ('La Fouine', 'France', 'Avec Himra : ANXIETE', '/images/guests/la-fouine.webp', NULL, 'https://www.deezer.com/artist/12778', 26, true),
  ('Leto', 'France', 'Avec Himra : YOUNG RICH PAPI', '/images/guests/leto.webp', NULL, 'https://www.deezer.com/artist/455796', 27, true),
  ('Kodes', 'France', NULL, '/images/guests/kodes.webp', 'Wikimedia Commons, « Kodes en 2019.png », VL., CC BY 3.0, recadrée', NULL, 28, true),
  ('Kerchak', 'France', 'Avec Himra : G3N3RATION N3RF, Thomas Sankara', '/images/guests/kerchak.webp', NULL, 'https://www.deezer.com/artist/162070292', 29, true),
  ('La Mano 1.9', 'France', 'Avec Himra : CADEAU, OK K', '/images/guests/la-mano-1-9.webp', NULL, 'https://www.deezer.com/artist/184573357', 30, true),
  ('La Rvfleuze', 'France', 'Avec Himra : RASTA', '/images/guests/la-rvfleuze.webp', NULL, 'https://www.deezer.com/artist/174484227', 31, true),
  ('Genezio', 'France', 'Avec Himra : Armageddon', '/images/guests/genezio.webp', NULL, 'https://www.deezer.com/artist/51968652', 32, true),
  ('Le Juiice', 'France', 'Avec Himra : Yeux de foule', '/images/guests/le-juiice.webp', NULL, 'https://www.deezer.com/artist/54543682', 33, true),
  ('Tiitof', 'France', 'Avec Himra : CASSEZ LE DOS', '/images/guests/tiitof.webp', NULL, 'https://www.deezer.com/artist/11584555', 34, true),
  ('Black M', 'France', 'Avec Himra : Pas dans les débats', '/images/guests/black-m.webp', NULL, 'https://www.deezer.com/artist/4494623', 36, true),
  ('Dehmo & Hache-P', 'France', NULL, '/images/guests/dehmo-hache-p.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', NULL, 37, true),
  ('døpelym', 'France', 'Avec Himra : Armageddon, BOMBARDER, JAMAIS CHERLA', '/images/guests/dopelym.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', 'https://www.deezer.com/artist/197927427', 38, true),
  ('Lil Berete', 'France', 'Avec Himra : CA COORDONNE', '/images/guests/lil-berete.webp', NULL, 'https://www.deezer.com/artist/13919693', 39, true),
  ('Saamou', 'France', 'Avec Himra : Attack', '/images/guests/saamou.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', 'https://www.deezer.com/artist/62566972', 40, true),
  ('Jeune Morty', 'France', NULL, '/images/guests/jeune-morty.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', NULL, 41, true),
  ('Diane DDDD', 'France', 'Avec Himra : BAD MOOD', '/images/guests/diane-dddd.webp', NULL, 'https://www.deezer.com/artist/80449012', 42, true),
  ('KAGE & Lamoula$', 'France', NULL, '/images/guests/kage-lamoula.webp', 'Fichier fourni par le porteur du projet, 16/12/2026', NULL, 43, true),
  ('Minz', 'Nigeria', 'Avec Himra : NUMBER ONE', '/images/guests/minz.webp', NULL, 'https://www.deezer.com/artist/1118619', 45, true),
  ('Stonebwoy', 'Ghana', 'Avec Himra : TIENS MA MONEY', '/images/guests/stonebwoy.webp', NULL, 'https://www.deezer.com/artist/5242214', 47, true),
  ('Jay Bahd', 'Ghana', 'Avec Himra : Dolce & Gabbana', '/images/guests/jay-bahd.webp', NULL, 'https://www.deezer.com/artist/99227622', 48, true),
  ('ElGrandeToto', 'Maroc', 'Avec Himra : ANXIETE', '/images/guests/elgrandetoto.webp', NULL, 'https://www.deezer.com/artist/52463032', 50, true),
  ('Abra Cadabra', 'Royaume-Uni', 'Avec Himra : OK K', '/images/guests/abra-cadabra.webp', NULL, 'https://www.deezer.com/artist/10712363', 51, true),
  ('M24', 'Royaume-Uni', 'Avec Himra : NO FIFA', '/images/guests/m24.webp', NULL, 'https://www.deezer.com/artist/417640842', 52, true),
  ('Ivorian Doll', 'Royaume-Uni', 'Avec Himra : SEXY', '/images/guests/ivorian-doll.webp', NULL, 'https://www.deezer.com/artist/73924312', 53, true),
  ('Sheff G', 'États-Unis', 'Avec Himra : 225BROOKLYN', '/images/guests/sheff-g.webp', NULL, 'https://www.deezer.com/artist/12778971', 54, true),
  ('elyslime!', 'États-Unis', 'Avec Himra : Loves', '/images/guests/elyslime.webp', NULL, 'https://www.deezer.com/artist/147958552', 55, true),
  ('Bamby', 'Guyane / Caraïbes', 'Avec Himra : GANGSTA', '/images/guests/bamby.webp', NULL, 'https://www.deezer.com/artist/5771489', 57, true);

-- 1. Guests déjà présents en production (même nom exact) : mis à jour et réactivés.
update public.guests as g
set category = r.category,
    description = r.description,
    image_url = r.image_url,
    image_source = r.image_source,
    reference_url = r.reference_url,
    display_order = r.display_order,
    image_validated_at = case when r.validated then now() end,
    is_active = true
from guests_ref as r
where g.artist_name = r.artist_name;

-- 2. Guests absents : créés.
insert into public.guests (artist_name, category, description, image_url, image_source,
                           reference_url, display_order, image_validated_at, is_active)
select r.artist_name, r.category, r.description, r.image_url, r.image_source,
       r.reference_url, r.display_order, case when r.validated then now() end, true
from guests_ref as r
where not exists (select 1 from public.guests g where g.artist_name = r.artist_name);

-- 3. Tout autre guest actif (absent de la préproduction) : désactivé, comme en préproduction.
update public.guests as g
set is_active = false
where g.is_active
  and not exists (select 1 from guests_ref r where r.artist_name = g.artist_name);

-- 4. Réglages de campagne de la préproduction.
update public.campaign_settings
set max_guests = 10,
    max_tracks = 30,
    event_label = '26.12 · Stade d''Ebimpé'
where id = 1;

-- Contrôles attendus : 51 actifs, 51 avec portrait, 51 validés, 0 doublon actif, 10 / 30.
select
  (select count(*) from public.guests where is_active) as actifs,
  (select count(*) from public.guests where is_active and image_url is not null) as avec_portrait,
  (select count(*) from public.guests where is_active and image_validated_at is not null) as valides,
  (select count(*) from (select artist_name from public.guests where is_active
                         group by artist_name having count(*) > 1) d) as doublons_actifs,
  (select max_guests || ' / ' || max_tracks from public.campaign_settings where id = 1) as plafonds;

commit;
