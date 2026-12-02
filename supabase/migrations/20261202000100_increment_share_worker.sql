-- Audit de sécurité du 02/12, point 1 : increment_share était exécutable par anon, sans limite ;
-- n'importe quel script pouvait gonfler les compteurs de partage. Le navigateur passe désormais
-- par le Worker (POST /api/share), qui limite les appels par adresse IP et appelle la fonction
-- avec la clé secrète. La fonction elle-même ne change pas.
revoke execute on function public.increment_share(text) from anon, authenticated;
grant execute on function public.increment_share(text) to service_role;
