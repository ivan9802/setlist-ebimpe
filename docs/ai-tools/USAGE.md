# Utilisation

Les commandes se tapent dans une session Claude Code ouverte à la racine du dépôt. Les règles de `CLAUDE.md` priment toujours sur les consignes d'un plugin.

## Au quotidien (frontend, backend, DevOps)

| Besoin | Commande | Remarque |
|---|---|---|
| Coder avec le moins de code neuf possible | actif par défaut (`/ponytail` pour le réactiver) | `/ponytail lite` est plus souple, `/ponytail ultra` remet aussi la demande en question, `/ponytail off` le coupe |
| Relire son diff avant une PR | `/ponytail-review` | Bugs, sécurité, tests manquants, code à retirer. Ne remplace pas `npm run ci` |
| Repérer le code mort ou redondant | `/ponytail-audit` | Tout le dépôt, classé par priorité. Rien n'est modifié sans demande |
| Suivre les raccourcis assumés | `/ponytail-debt` | Rassemble les commentaires `shortcut:` |

## Avant un sprint ou un ADR

| Besoin | Commande |
|---|---|
| Explorer des pistes | `/egm:egm-brainstorm` |
| Rédiger une spécification avec le contexte du projet | `/egm:egm-draft` |
| Faire relire un document par des relecteurs neufs | `/egm:egm-review docs/<chemin>.md` |
| Version légère, pour un document court | `/egm:egm-lite` |
| Écart entre la doc et le code | `/egm:egm-drift-report` |

EGM écrit ses rapports (`zoom_out_report.md`, `critic_report.md`…) dans le dossier de travail : les lancer depuis un dossier dédié, par exemple `docs/recherche/<sujet>/`, et ne pas les commiter sans les relire.

## Revoir l'outillage

```
/claude-code-setup:claude-automation-recommender
```

En lecture seule. Lors du test du 06/12/2026, il a proposé : un hook Prettier après chaque édition, un hook qui bloque l'édition de `.dev.vars`, `.env.local` et `package-lock.json`, le serveur MCP context7 pour la documentation des versions récentes, des commandes `/migration` et `/ci-local`, et un sous-agent de relecture sécurité (RLS, Worker, Turnstile, admin). **Rien de cela n'est installé** : chaque proposition passe par une décision de l'équipe.

## Ce qu'aucun outil ne fait

- Appliquer une migration, déployer ou écrire dans une base Supabase distante. Le connecteur Supabase de claude.ai, s'il est utilisé, reste en lecture (`list_tables`, `get_advisors`).
- Commiter ou pousser sans qu'on le demande.
