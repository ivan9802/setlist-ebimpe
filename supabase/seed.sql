-- Données FICTIVES de développement uniquement (aucun vrai titre, aucun vrai artiste, aucun vrai
-- pseudo). Reprend tests/fixtures/catalog.ts pour que le front local et la base racontent la même
-- chose. Jamais appliqué en préproduction ni en production (supabase db push n'exécute pas le seed).

insert into public.projects (id, name, project_type, release_year, display_order)
overriding system value
values
  (1, 'Album Fictif', 'album', 2026, 1),
  (2, 'EP Imaginaire', 'ep', 2024, 2),
  (3, 'Single Test', 'single', 2025, 3);

insert into public.tracks (project_id, title, track_type, featured_artists, release_year, display_order)
values
  (1, 'Éclaté', 'solo', null, 2026, 1),
  (1, 'Nuit de stade', 'solo', null, 2026, 2),
  (1, 'Gaffer au sol', 'collaboration', 'Artiste Test Alpha', 2026, 3),
  (1, 'Premier rang', 'solo', null, 2026, 4),
  (1, 'Tribune nord', 'collaboration', 'Artiste Test Bêta, Artiste Test Gamma', 2026, 5),
  (1, 'Fumigène', 'solo', null, 2026, 6),
  (1, 'Ultra Night Test', 'solo', null, 2026, 7),
  (1, 'Rappel', 'solo', null, 2026, 8),
  (1, 'Plateau béton', 'collaboration', 'Artiste Test Delta', 2026, 9),
  (1, 'Marqueur rouge', 'solo', null, 2026, 10),
  (1, 'Feuille de route', 'solo', null, 2026, 11),
  (1, 'Ouverture', 'solo', null, 2026, 12),
  (2, 'Yop la nuit', 'solo', null, 2024, 13),
  (2, 'Lagune', 'collaboration', 'Artiste Test Epsilon', 2024, 14),
  (2, 'Souche de billet', 'solo', null, 2024, 15),
  (2, 'Ébène', 'solo', null, 2024, 16),
  (2, 'Projecteur', 'freestyle', null, 2024, 17),
  (3, 'Ultra', 'solo', null, 2025, 18),
  (3, 'Été 26', 'solo', null, 2025, 19),
  (null, 'Freestyle du vendredi', 'freestyle', null, null, 20),
  (null, 'Inédit live', 'autre', null, null, 21),
  (null, 'Cœur de tribune', 'solo', null, null, 22),
  (1, 'Dernière chanson', 'solo', null, 2026, 23),
  (2, 'Corniche', 'solo', null, 2024, 24),
  (3, 'Kpaklo (fictif)', 'collaboration', 'Artiste Test Zêta', 2025, 25);

insert into public.guests (artist_name, category, display_order)
values
  ('Artiste Test Alpha', 'Rap', 1),
  ('Artiste Test Bêta', 'Afro', 2),
  ('Artiste Test Gamma', 'Rap', 3),
  ('Artiste Test Delta', 'Afro', 4),
  ('Artiste Test Epsilon', 'Rap', 5),
  ('Artiste Test Zêta', 'Afro', 6),
  ('Artiste Test Êta', 'Rap', 7),
  ('Artiste Test Thêta', 'Afro', 8);

select setval(pg_get_serial_sequence('public.projects', 'id'), (select max(id) from public.projects));

-- Campagne ouverte jusqu'au 25/12/2026 en local.
update public.campaign_settings
set event_label = '26.12 · Stade d''Ebimpé',
    is_open = true,
    closes_at = '2026-12-25T23:00:00Z';
