# Stratégie d'optimisation des ressources

Décision du porteur, 17/12/2026 : **rester sur l'offre gratuite** de Cloudflare Workers et de Supabase (DEF-37). Les risques viennent de l'[audit initial](audit-initial-cloud.md). Sur ces offres, un dépassement de quota ne coûte rien : il met le service en panne. Le but est donc de garder une marge, pas de réduire une facture.

## 1. Optimisations, par priorité

| # | Optimisation | Statut | Gain attendu | Risque | Autorisation |
|---|---|---|---|---|---|
| O-1 | Résultats d'un vote relus toutes les 30 s au lieu de 10 s (`VOTE_STATS_POLL_INTERVAL_MS`) | **Fait** (branche `feat/finops-optimisation`) | ÷3 sur le flux de requêtes le plus lourd : 1 000 fans × 10 min = 20 000 requêtes au lieu de 60 000 | Retard affiché de 35 s au plus au lieu de 15 s | Décision du 17/12 ; déploiement par `develop` puis préproduction |
| O-2 | Surveillance des quotas avec alerte dès 70 %, ou dès que la projection de fin de journée dépasse 70 % | **Fait** | Panne de quota prévue des heures à l'avance au lieu d'être découverte par les fans | Aucun pour les utilisateurs : rien n'appelle le Worker ni la base | Création du jeton ([runbook](runbook.md) §1) |
| O-3 | Tests de charge refusés pendant les pics (quota commun aux deux environnements) | **Fait** | Jusqu'à 180 000 requêtes évitées par test | Aucun | — |
| O-4 | Pochettes et portraits en WebP ≤ 60 Ko servis depuis `public/` (Static Assets, sans quota ni sortie facturée) au lieu de Supabase Storage, comme prévu par T-26 | **Proposé, non fait** | Retire les images de la sortie Supabase (5 Go par mois), qui est probablement son plus gros poste | Écriture des nouvelles URL dans la base de production | **Accord écrit du porteur**, sauvegarde vérifiée, préproduction d'abord |
| O-5 | Si la sortie mesurée reste faible : ne rien faire de plus | — | — | — | — |

**Écartés, mesures à l'appui :**

- *Cache CDN ou API Cache pour les lectures publiques* : inopérant sur `*.workers.dev`, d'après la documentation Cloudflare. Le cache en mémoire déjà en place (`worker/routes/public-read.ts`) borne les lectures en base. Le quota de requêtes, lui, n'en dépend pas.
- *Supprimer le secours navigateur vers PostgREST* : c'est ce qui garde le site lisible si le Worker tombe, quota épuisé compris. Son coût, de la sortie JSON de quelques Ko par lecture, est bien plus faible qu'une panne.
- *Espacer `hute-refresh-stats`* (chaque minute) : aucune mesure ne montre qu'il coûte cher, et il conditionne la fraîcheur des classements.
- *Ajouter des index ou purger des données* : aucune requête lente n'est mesurée et aucune table n'approche du quota. Aucune participation, aucun résultat et aucune entrée d'`admin_actions` ne doit être supprimé.
- *Régénérer moins de cartes PNG* : elles sont dessinées dans le navigateur (`html-to-image`). Elles ne consomment ni Worker ni Supabase.

## 2. Cache : état et règles

| Donnée | Où | Durée | Invalidation | En cas d'erreur |
|---|---|---|---|---|
| Catalogue | mémoire du Worker | 60 s | expiration | copie de moins de 15 min servie |
| Statistiques, défis | mémoire du Worker | 30 s | expiration | idem |
| Résultats d'un vote | mémoire du Worker | 5 s ; navigateur relit toutes les 30 s | expiration | derniers chiffres gardés à l'écran |
| Aperçu `/t/:code` | navigateur, robots d'aperçu | `max-age` (`OG_CACHE_SECONDS`) | expiration | page générique |
| JS, CSS, polices | Static Assets | noms à empreinte (Vite) | nouveau nom à chaque build | — |
| API `/api/*` | **jamais** en cache public (`no-store`) | — | — | — |

Règle : aucune réponse qui dépend de la personne (vote, participation, clé d'idempotence, admin) n'est mise en cache partagé.

## 3. Stockage et rétention

Aucune politique de suppression n'est proposée ni appliquée. Si un jour il faut nettoyer, la procédure tient en deux temps : d'abord un rapport (objets du seau `catalogue` qu'aucune ligne de `tracks`, `projects` ou `guests` ne référence), ensuite une suppression, et seulement après l'accord écrit du porteur.
