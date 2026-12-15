-- DEF-29 : plafonds de composition relevés à 30 titres et 10 guests. L'admin règle la limite de
-- la campagne entre ces bornes (campaign_settings) ; submit_playlist_* la lit déjà à chaque dépôt.
-- Étendre seulement : chaque nouvelle contrainte est plus large que l'ancienne, donc toutes les
-- lignes existantes la respectent. Elle est ajoutée avant le retrait de l'ancienne. Les valeurs par
-- défaut (20 et 5) ne changent pas.
-- Retour arrière : un Worker ou une SPA précédents plafonnent encore à 20 et 5 ; ils restent
-- compatibles tant que l'admin ne règle pas la campagne au-delà.

alter table public.campaign_settings
  add constraint campaign_settings_max_tracks_range check (max_tracks between 1 and 30),
  add constraint campaign_settings_max_guests_range check (max_guests between 0 and 10);
alter table public.campaign_settings
  drop constraint campaign_settings_max_tracks_check,
  drop constraint campaign_settings_max_guests_check;

alter table public.playlists
  add constraint playlists_track_ids_count check (cardinality(track_ids) between 1 and 30),
  add constraint playlists_guest_ids_count check (cardinality(guest_ids) <= 10);
alter table public.playlists
  drop constraint playlists_track_ids_check,
  drop constraint playlists_guest_ids_check;
