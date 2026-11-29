# Test de charge (CA-NF-03)

| | |
|---|---|
| **Objectif** | 20 soumissions par seconde et 300 lectures par seconde pendant 10 minutes, 0 % d'erreur serveur (cadrage OT-3 et CA-NF-03, seuils révisables après le premier test) |
| **Où** | Préproduction uniquement (`hute-staging`). Le workflow refuse toute autre cible |
| **Outil** | k6, `tests/load/charge.js`, lancé par `.github/workflows/load-test.yml` |

## Ce qui est mesuré

- **Soumissions** : `submit_playlist` appelée sur l'API Supabase avec la clé secrète, comme le fait le Worker. La base, l'écriture, l'unicité et le recalcul planifié sont donc sous charge. Turnstile refuse toute soumission automatisée par `/api/submit`, et c'est voulu : la vérification Turnstile du Worker n'est pas mesurée (un appel à Cloudflare par participation, sans état).
- **Lectures**, réparties comme le trafic réel (architecture §3.4) : 45 % `get_catalog`, 45 % `get_stats` sur l'API Supabase avec la clé publiable, comme le front ; 10 % `/t/:code` sur le Worker.
- Les pages, scripts et images sont servis par le CDN de Cloudflare et ne sont pas testés.

## Prérequis

1. **Secret `SUPABASE_SECRET_KEY`** dans GitHub → Settings → Environments → `staging` : la clé `sb_secret_…` de hute-staging (la même que celle du Worker). Seul un admin du dépôt peut l'ajouter.
2. **Campagne ouverte** et **catalogue non vide** en préproduction (`campagne.md` §2). Le test s'arrête dès le départ sinon.
3. **Personne ne fait de recette en même temps** : les classements de la préproduction seront noyés sous les participations de test jusqu'au nettoyage.
4. **Quotas** : un test de 10 minutes crée environ 12 000 participations et envoie environ 18 000 requêtes au Worker (quota gratuit : 100 000 par jour). Ne pas le lancer plus de deux fois par jour.

## Lancer

1. GitHub → **Actions** → **Test de charge (préproduction)** → **Run workflow**, branche `develop`.
2. **D'abord un essai** : `duration` = `1m`, autres valeurs par défaut. S'il passe, relancer avec `10m`.
3. Compter 12 minutes. Le job est **vert** si tous les seuils sont tenus, **rouge** sinon.

## Lire le résultat

Le résumé s'affiche sur la page du job (« Summary ») et le détail est dans l'artefact `k6-summary`.

| Seuil | Attendu | Si ça échoue |
|---|---|---|
| Erreurs serveur (5xx ou coupure) | 0 | Base ou Worker saturés : noter l'heure, regarder les journaux Supabase (API, Postgres) et Cloudflare |
| Soumissions refusées par la base | 0 | Un refus métier (pseudo, campagne fermée en cours de test) : lire les journaux, ce n'est pas une panne |
| Itérations abandonnées | 0 | Le générateur n'a pas tenu la cadence (côté GitHub, pas côté site) : relancer |
| p95 soumissions | < 1 500 ms | Lenteur d'écriture : verrou ou index à revoir |
| p95 lectures | < 800 ms | Lenteur de lecture : cache ou instantané à revoir |

Noter le résultat dans Notion (tâche du test de charge) et dans `docs/recette/revue-securite.md` si un seuil est revu.

## Nettoyer (obligatoire après chaque test)

Dans l'éditeur SQL de **hute-staging** (`cbuqrkrrgmjwaclowjky`) :

```sql
-- Vérifier : combien de participations de test
select count(*) from public.playlists where nickname like 'Charge%';

-- Agir : les supprimer et recalculer les classements
begin;
delete from public.playlists where nickname like 'Charge%';
select private.refresh_stats_full();
commit;

-- Vérifier : 0
select count(*) from public.playlists where nickname like 'Charge%';
```
