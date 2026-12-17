# Runbook FinOps

## 1. Mise en service (une fois, par le porteur)

1. **Jeton Cloudflare en lecture seule.** Cloudflare → My Profile → API Tokens → Create Token → Custom token. Une seule permission : *Account › Account Analytics › Read*, limitée au compte du projet. Pas de date d'expiration avant février.
2. **Environnement GitHub `finops`.** Settings → Environments → New environment `finops`, sans règle d'approbation.
   - Secret `CLOUDFLARE_ANALYTICS_TOKEN` : le jeton de l'étape 1.
   - Variable `CLOUDFLARE_ACCOUNT_ID` : l'identifiant du compte, visible dans la colonne de droite de la page d'accueil de Workers.
3. **Premier contrôle.** Actions → FinOps → Run workflow → `quotidien`. Le résumé du job doit afficher les requêtes de `tracklist` et de `hute-staging`. Tant que l'étape 2 n'est pas faite, chaque passage en pic ouvre (une fois) l'issue « Collecte des métriques Workers ».
4. **Premier relevé Supabase** : §2.

## 2. Relevé Supabase (chaque lundi, et chaque jour pendant un pic)

Supabase → organisation → **Usage**, projet `hute-prod`. Puis, depuis le dépôt :

```bash
gh variable set FINOPS_SUPABASE_RELEVE --body '{"date":"2026-12-17","debutPeriode":"2026-12-05","finPeriode":"2027-01-05","egressGo":0.8,"egressCacheGo":0.1,"baseMo":40,"storageMo":12,"mau":1}'
```

`debutPeriode` et `finPeriode` : le cycle de facturation affiché en haut de la page Usage. Volumes en Go ou en Mo, tels qu'affichés. Le contrôle suivant valide le relevé et le projette ; un relevé illisible ouvre une issue.

## 3. Pendant un pic

- Les pics sont listés dans `scripts/finops/config.json` (`pics`), à modifier par PR. Actuellement : du 17 au 28/12.
- Forcer ou couper le mode intensif sans PR : variable de dépôt `FINOPS_MODE` = `intensif` ou `normal`. La supprimer pour revenir au calendrier.
- Chaque jour : un coup d'œil à Actions → FinOps. Un passage par heure doit apparaître ; s'il n'y en a plus depuis 2 h, lancer le workflow à la main.
- Pas de test de charge : le workflow refuse (DEF-37).

## 4. Réagir à une alerte

| Alerte | Action |
|---|---|
| Requêtes Workers, attention | Ouvrir Workers → `tracklist` → Metrics, repérer le pic ; vérifier qu'aucun test ni robot ne tourne sur `hute-staging` |
| Requêtes Workers, critique ou urgent | Couper ce qui consomme sans servir les fans : aucun déploiement de prévisualisation, aucun test. Si la journée ne peut pas tenir, **décision du porteur** : relecture des résultats plus lente (constante `VOTE_STATS_POLL_INTERVAL_MS`, PR puis déploiement), ou passage temporaire à Workers Paid, à 5 $ (contraire à DEF-37) |
| Quota Workers atteint (erreur 1027) | Les API reprennent à minuit UTC. Le site reste lisible grâce au secours PostgREST, mais les envois de set-lists et de votes échouent. Prévenir les fans sur les réseaux |
| CPU P99 | Workers → Metrics → requêtes `exceededCpu` ; ouvrir une anomalie |
| Sortie Supabase | Lister les plus gros fichiers du seau `catalogue` et appliquer O-4 ([stratégie](strategie-optimisation.md)), avec l'accord du porteur |
| Collecte en échec | Vérifier le jeton (expiré, droits), puis https://www.cloudflarestatus.com. L'issue se ferme d'elle-même au premier passage réussi |

## 5. Désactiver la surveillance

- Temporairement : Actions → FinOps → `…` → *Disable workflow*.
- Définitivement : supprimer `.github/workflows/finops.yml` par PR, révoquer le jeton Cloudflare, supprimer l'environnement `finops` et les variables `FINOPS_*`.
- Les issues ouvertes restent : les fermer à la main.

## 6. Maintenance

- Quotas ou seuils : `scripts/finops/config.json`, par PR, avec la source et la date de vérification dans `commentaire`.
- Nouveau Worker : l'ajouter dans `workers` pour qu'il apparaisse sous son nom d'environnement.
- Tests : `npx vitest run tests/scripts/finops.test.ts` (données simulées, aucun appel réseau).
