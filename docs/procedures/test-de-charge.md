# Test de charge (CA-NF-03)

| | |
|---|---|
| **Objectif** | 20 soumissions par seconde et 300 lectures par seconde pendant 10 minutes, 0 % d'erreur serveur (cadrage OT-3 et CA-NF-03, seuils révisables après le premier test) |
| **Où** | Préproduction uniquement (`hute-staging`). Le workflow refuse toute autre cible |
| **Outil** | k6, `tests/load/charge.js`, lancé par `.github/workflows/load-test.yml` |

## Ce qui est mesuré

- **Soumissions** : `submit_playlist` appelée sur l'API Supabase avec la clé secrète, comme le fait le Worker. La base, l'écriture, l'unicité et le recalcul planifié sont donc sous charge. Turnstile refuse toute soumission automatisée par `/api/submit`, et c'est voulu : la vérification Turnstile du Worker n'est pas mesurée (un appel à Cloudflare par participation, sans état).
- **Lectures**, réparties comme le trafic réel (architecture §3.4) : 45 % `/api/catalog`, 45 % `/api/stats` et 10 % `/t/:code`, toutes sur le Worker, comme le front. Le Worker sert le catalogue et les classements depuis sa mémoire et ne relit la base qu'une fois par minute (catalogue) ou toutes les 30 s (classements) par instance (`worker/routes/public-read.ts`). « Lectures relues en base par le Worker » dit combien de lectures ont atteint la base.
- Les pages, scripts et images sont servis par le CDN de Cloudflare et ne sont pas testés.

## Prérequis

1. **Secret `SUPABASE_SECRET_KEY`** dans GitHub → Settings → Environments → `staging` : la clé `sb_secret_…` de hute-staging (la même que celle du Worker). Seul un admin du dépôt peut l'ajouter.
2. **Campagne ouverte** et **catalogue non vide** en préproduction (`campagne.md` §2). Le test s'arrête dès le départ sinon.
3. **Personne ne fait de recette en même temps** : les classements de la préproduction seront noyés sous les participations de test jusqu'au nettoyage.
4. **Quota du Worker** (offre gratuite : **100 000 requêtes par jour pour tout le compte**, préproduction et production comprises) : chaque lecture du test compte. 300 lectures/s pendant 1 minute font 18 000 requêtes ; pendant 10 minutes, 180 000, au-delà du quota. Une fois la production ouverte, un test en préproduction consomme le quota des fans : le lancer hors des heures d'affluence, et pas plus d'une fois par jour. **Le workflow refuse de partir pendant les périodes de pic** de `scripts/finops/config.json` (DEF-37) ; pour passer outre en connaissance de cause, mettre la variable de dépôt `FINOPS_MODE` à `normal` le temps du test, ce qui coupe aussi la surveillance horaire.

   | Essai | Requêtes au Worker (environ) |
   |---|---|
   | `1m`, 300 lectures/s | 18 000 |
   | `10m`, 100 lectures/s | 60 000 |
   | `10m`, 300 lectures/s | 180 000 : **impossible** sur l'offre gratuite |

## Lancer

1. GitHub → **Actions** → **Test de charge (préproduction)** → **Run workflow**, branche `develop`.
2. **D'abord un essai** : `duration` = `1m`, autres valeurs par défaut. S'il passe, relancer avec `10m` et `read_rate` = `100` au plus (quota, prérequis 4).
3. Compter 12 minutes. Le job est **vert** si tous les seuils sont tenus, **rouge** sinon.

## Lire le résultat

Le résumé s'affiche sur la page du job (« Summary ») et le détail est dans l'artefact `k6-summary`.

| Seuil | Attendu | Si ça échoue |
|---|---|---|
| Erreurs serveur (5xx ou coupure) | 0 | Base ou Worker saturés : noter l'heure, regarder les journaux Supabase (API, Postgres) et Cloudflare |
| Soumissions refusées par la base | 0 | Un refus métier (pseudo, campagne fermée en cours de test) : lire les journaux, ce n'est pas une panne |
| Itérations abandonnées | 0 | Le générateur n'a pas tenu la cadence (côté GitHub, pas côté site) : relancer |
| p95 soumissions | < 1 500 ms | Lenteur d'écriture : verrou ou index à revoir |
| p95 lectures | < 800 ms | Lenteur de lecture : regarder « Lectures relues en base ». Proche de 0 : la lenteur vient du Worker ou du réseau. Élevé : la copie en mémoire ne joue pas (journaux du Worker, champ `cache`) |

Noter le résultat dans Notion (tâche du test de charge) et dans `docs/recette/revue-securite.md` si un seuil est revu.

## Trouver le goulot

Le résumé donne, sous le tableau des seuils, la **médiane, le p95 et le maximum par type de requête** (`submit_playlist`, `get_catalog`, `get_stats`, `/t/:code`). La requête dont le p95 décroche est le goulot.

Pour l'isoler, relancer avec :

- `submit_rate` = `0` : lectures seules ;
- `read_rate` = `0` : soumissions seules ;
- `read_target` = `get_catalog`, `get_stats` ou `/t/:code` : toutes les lectures sur une seule requête.

Commencer bas (par exemple 50 lectures/s, `1m`) et monter par paliers : le débit au-delà duquel le p95 décroche est la capacité réelle de la préproduction.

## Résultats

| Date | Réglages | Résultat |
|---|---|---|
| 01/12/2026 (Ivan) | 1 min, 20 soumissions/s, 300 lectures/s, trafic réel | **Échec des seuils de latence.** 0 erreur serveur, 0 soumission refusée, 100 % de réponses correctes, mais **environ 52 requêtes/s traitées** sur 320 demandées (15 127 itérations abandonnées) et p95 d'environ 40 s (lectures 40,5 s, soumissions 42,0 s). La préproduction, sur l'offre gratuite de Supabase, sature bien en dessous de l'objectif. Mesure par type de requête ajoutée ensuite pour désigner le goulot. |

## Votes (défis de vote, sprint 5)

Objectifs du cahier : **vote p95 < 1 s**, **lectures des pages de vote p95 < 500 ms**, 0 erreur serveur.

- **Votes** : `submit_challenge_response` sur l'API Supabase avec la clé secrète, comme le Worker, sur le premier vote en cours. Turnstile et `VOTE_LIMITER` (300 par minute et par IP) ne sont pas mesurés, pour la même raison que les soumissions.
- **Lectures** (`read_target` = `votes`) : `/api/challenges`, `/api/challenges/<id>/options` et `/api/challenges/<id>/stats` sur le Worker, à parts égales.

Prérequis en plus de ceux ci-dessus : **un vote de test publié et en cours** en préproduction (*Admin › Défis*, titre « Charge … », une série à part, par exemple `charge`). Le test s'arrête dès le départ s'il n'en trouve pas.

Lancer :

1. Essai : `duration` = `1m`, `submit_rate` = `0`, `vote_rate` = `20`, `read_rate` = `50`, `read_target` = `votes`.
2. S'il passe : `10m`, mêmes cadences (environ 30 000 lectures au Worker, prérequis 4), puis un passage mixte avec `submit_rate` = `20` et `read_target` = `mix` pour voir les deux écritures ensemble.
3. Pendant le test, dans la console SQL : `explain analyze select private.refresh_stats();` donne la durée d'un passage avec des votes en attente, à noter dans le tableau des résultats.

Le script a été vérifié contre un faux serveur local (k6 1.4.2, 5 s, 10 votes et 20 lectures par seconde) : seuils évalués, 100 % des contrôles réussis. Il n'a pas encore tourné en préproduction.

Nettoyage des votes de test, dans la console SQL (un défi qui a des participations ne s'annule pas : `HUTE_CHALLENGE_HAS_ENTRIES`) :

```sql
-- Vérifier : combien de votes de test (remplacer <id>)
select count(*) from public.challenge_responses where challenge_id = <id>;

-- Agir : les supprimer et recalculer les résultats
begin;
delete from public.challenge_responses where challenge_id = <id>;
select private.refresh_stats_full();
commit;
```

Puis annuler le vote « Charge … » depuis *Admin › Défis* : il n'a plus de participation.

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
