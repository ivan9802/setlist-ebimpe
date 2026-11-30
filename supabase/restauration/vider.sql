-- Restauration, étape 1 : vider les données du schéma public avant de recharger une sauvegarde
-- (docs/procedures/restauration.md). Les comptes admin (admin_users) et l'authentification sont
-- conservés : la sauvegarde ne les contient pas. Les compteurs d'identifiants repartent de la valeur
-- enregistrée dans la sauvegarde. À lancer sur la base cible, jamais par erreur sur la production.
-- Sans begin ni commit : la fiche l'exécute avec le chargement, dans une seule transaction (si le
-- chargement échoue, rien n'est vidé).
truncate table
  public.playlists,
  public.track_stats,
  public.guest_stats,
  public.stats_snapshot,
  public.share_counters,
  public.campaign_settings,
  public.tracks,
  public.projects,
  public.guests,
  public.blocked_terms,
  public.admin_actions
restart identity;
