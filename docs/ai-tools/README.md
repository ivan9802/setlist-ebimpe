# Outils IA de l'environnement Claude Code

Intégration du 06/12/2026. Trois plugins sont activés pour tout le dépôt dans `.claude/settings.json` ; deux outils demandés ont été écartés, avec leurs raisons ci-dessous.

| Outil | Version | Fonctionnalités | Installation | Statut |
|---|---|---|---|---|
| Ponytail ([DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail), MIT) | 5.3.3 | Mode « moins de code neuf » ; revue de diff, audit du dépôt, registre de dette | Plugin, portée projet | Installé, testé |
| Elephant-Goldfish ([google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model), Apache 2.0) | 0.2.0 | Rédaction et relecture de spécifications par des relecteurs sans historique | Plugin, portée projet | Installé, testé (chargement) |
| Claude Code Setup ([anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official)) | 1.0.1 | Analyse le dépôt et recommande hooks, compétences, MCP, sous-agents | Plugin, portée projet | Installé, testé |
| Unslop | — | Trois projets différents portent ce nom | — | Écarté |
| Agent Reach ([Panniantong/Agent-Reach](https://github.com/Panniantong/Agent-Reach), MIT) | — | Lecture de X, Reddit, YouTube… avec les comptes connectés de la machine | — | Écarté |

## Rôle de chaque outil dans le projet

- **Ponytail** sert au quotidien : il pousse vers la plus petite modification complète, la réutilisation de l'existant et un test là où la logique l'exige. `/ponytail-review` relit un diff avant une PR ; `/ponytail-audit` relit le dépôt entier. Les gains annoncés par l'auteur (−53 % de code) sont ses propres mesures.
- **Elephant-Goldfish** sert avant de coder une fonctionnalité qui mérite une spécification (un nouveau sprint, un ADR) : des relecteurs qui n'ont pas vu la conversation cherchent les hypothèses non dites. C'est coûteux (une dizaine de sous-agents) : à réserver aux documents qui engagent.
- **Claude Code Setup** sert ponctuellement à revoir l'outillage (`docs/ai-tools/USAGE.md`, « Revoir l'outillage »). Il est en lecture seule.

## Outils écartés

- **Unslop** : le candidat qui vise le code ([howells/skills](https://github.com/howells/skills)) n'a pas de licence, ce qui interdit de le copier ; les deux autres visent le design d'écrans ([0design/unslop-skill](https://github.com/0design/unslop-skill), avec un serveur externe) ou la prose (déjà couverte par la compétence `humanisation-fr`). Ponytail couvre la réduction du code superflu.
- **Agent Reach** : il réutilise les sessions connectées de la machine et ouvre un navigateur en arrière-plan, sans rapport avec la pile du projet. La recherche web de Claude Code et `gh` suffisent pour la documentation technique.

Décision prise avec le porteur le 06/12/2026. Pour revenir dessus, voir `INSTALLATION.md`.

## Limites connues

- Sans graphify installé, ses hooks ne font rien et la session se passe du graphe. Installation : `DEPENDENCIES.md`.
- Les plugins suivent la branche principale de leur dépôt : une mise à jour peut changer leur comportement. `claude plugin details <plugin>` donne la version chargée.
- Coût en contexte ajouté à chaque session : ~640 jetons (Ponytail), ~1 050 (EGM), ~140 (Claude Code Setup).

Voir aussi : [INSTALLATION.md](INSTALLATION.md), [USAGE.md](USAGE.md), [DEPENDENCIES.md](DEPENDENCIES.md).
