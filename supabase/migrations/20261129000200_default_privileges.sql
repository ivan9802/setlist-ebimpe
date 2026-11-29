-- Revue de sécurité avant publication (Notion « Revue finale RLS, administration et secrets »).
--
-- Supabase accorde par défaut tous les droits sur les nouveaux objets de public à anon,
-- authenticated et service_role, et PostgreSQL accorde EXECUTE à PUBLIC sur toute nouvelle
-- fonction. Chaque migration de ce dépôt retire ces droits puis accorde le strict nécessaire ; cette
-- migration retire les défauts eux-mêmes, pour qu'un « revoke » oublié dans une migration future ne
-- suffise plus à ouvrir une table ou une fonction à l'API (défense en profondeur, ADR-002).
-- Les objets déjà créés ne changent pas. supabase/tests/080_revue_droits.test.sql fige les droits.
--
-- EXECUTE à PUBLIC sur les fonctions est un défaut global de PostgreSQL : on ne peut pas le retirer
-- pour le seul schéma public, et le retirer partout casserait les extensions créées ensuite
-- (pgTAP en CI). Une fonction créée sans « revoke ... from public » reste donc exécutable par tous :
-- c'est le test 080, qui fige la liste exacte des fonctions de chaque rôle, qui la bloque.

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
