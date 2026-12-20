# Architecture de la surveillance des quotas

## 1. Vue d'ensemble

```
GitHub Actions (finops.yml, chaque heure à :23)
  └─ node scripts/finops/finops.ts
       ├─ planifier() : en pic → contrôle horaire + rapport quotidien à 07 h UTC ;
       │                hors pic → rapport hebdomadaire le lundi à 07 h UTC, rien sinon
       ├─ Cloudflare : API GraphQL Analytics, jeu workersInvocationsAdaptive (15 jours, par Worker)
       ├─ Supabase : relevé manuel (variable FINOPS_SUPABASE_RELEVE), évalué dans les rapports
       ├─ rapport : résumé du job + artefact finops-<run> (90 jours)
       └─ alertes : issues GitHub « finops » (API REST, GITHUB_TOKEN du job)
```

Pourquoi ce choix :

- **GitHub Actions** sert déjà à la sauvegarde. Les minutes sont gratuites pour un dépôt public, et un passage horaire qui ne fait rien dure quelques secondes.
- **Pas de Cron Trigger Cloudflare** : chaque passage consommerait le quota que la surveillance protège.
- **Pas de pg_cron** : la base ne connaît pas le quota Workers et n'a pas d'accès réseau sortant prévu pour ça.
- **Supabase sans API** : le point d'accès de métriques n'est pas inclus dans l'offre Free (page de tarifs, relue le 17/12/2026), et aucune API publique ne donne la sortie (egress). Le relevé est donc manuel ; le collecteur le valide, le projette et alerte quand il manque ou date de plus de 8 jours.
- **Aucune requête SQL** : la taille de la base et du Storage se lit dans le relevé, pas dans la base.

## 2. Environnements

| Worker (`scriptName`) | Environnement | Quota |
|---|---|---|
| `tracklist` | production | **commun** : 100 000 requêtes par jour pour tout le compte |
| `hute-staging` | préproduction | idem |
| autre | inconnu, signalé « autre » | idem |

Le rapport détaille les requêtes par Worker ; l'alerte porte sur le total, puisque c'est le total qui coupe le service. Le relevé Supabase porte sur la production ; la préproduction est un autre projet, avec son propre quota.

## 3. Indicateurs

| Clé | Source | Quota | Alerte |
|---|---|---|---|
| `cloudflare-requetes-jour` | GraphQL, somme du jour UTC | 100 000 | observé ou projeté en fin de journée (après 3 h écoulées) |
| `cloudflare-cpu-p99` | GraphQL, `cpuTimeP99` du Worker le plus lourd | 10 ms par requête | observé |
| `supabase-egress`, `supabase-egress-cache` | relevé | 5 Go chacun, par mois de facturation | observé ou projeté en fin de mois |
| `supabase-base`, `supabase-storage`, `supabase-mau` | relevé | 500 Mo, 1 Go, 50 000 | observé |
| `supabase-releve` | relevé | absent ou plus vieux que 8 jours | attention |
| `collecte-cloudflare` | collecteur | jeton absent, API en échec après 3 essais | critique |

Sous-requêtes et erreurs : publiées en valeur absolue dans le rapport, sans pourcentage. La limite de 50 sous-requêtes vaut par requête, et le code en fait 1 à 3.

## 4. Sécurité

- Un seul secret : `CLOUDFLARE_ANALYTICS_TOKEN`, dans l'environnement GitHub `finops`, avec le seul droit **Account › Account Analytics › Read**. Il ne peut ni déployer ni écrire.
- `GITHUB_TOKEN` du job, limité à `contents: read` et `issues: write`.
- Aucun secret Supabase : la surveillance ne touche pas la base.
- Les messages d'erreur ne contiennent que le nom du service et le statut HTTP, jamais d'en-tête ni de jeton.
- Le dépôt est public, donc les issues aussi. Elles ne contiennent que des volumes agrégés.

## 5. Limites connues

- Les données Cloudflare Analytics arrivent avec quelques minutes de retard. La projection du jour démarre à 03 h UTC.
- GitHub peut retarder un passage planifié de quelques minutes, voire le sauter en cas de forte charge. En pic, le passage suivant rattrape.
- Si le workflow cesse complètement de tourner, rien n'avertit automatiquement. Contre-mesure : le runbook (§3) prévoit un coup d'œil quotidien à la page Actions pendant les pics. `shortcut:` pas de sonde externe de bon fonctionnement ; à ajouter si la surveillance doit durer au-delà de janvier.
- Sortie Supabase : la valeur ne vaut que ce que vaut le dernier relevé.
