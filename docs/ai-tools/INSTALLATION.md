# Installation et initialisation

## Ce qui est déjà dans le dépôt

`.claude/settings.json` déclare les deux catalogues tiers (`extraKnownMarketplaces`) et active les trois plugins (`enabledPlugins`). En ouvrant le dépôt avec Claude Code, chaque développeur se voit proposer de faire confiance au dossier puis d'installer ces plugins. Aucun fichier des dépôts tiers n'est copié dans `.claude/`.

## Sur un nouveau poste (Linux, WSL2, macOS ou Windows)

Prérequis : Claude Code 2.1.290 ou plus récent, Node.js sur le `PATH` (hooks de Ponytail). Voir [DEPENDENCIES.md](DEPENDENCIES.md).

```bash
# depuis la racine du dépôt ; sans effet si c'est déjà fait
claude plugin marketplace add DietrichGebert/ponytail --scope project
claude plugin marketplace add google/elephant-goldfish-model --scope project
claude plugin install ponytail@ponytail --scope project --config ledger=false
claude plugin install egm@egm --scope project
claude plugin install claude-code-setup@claude-plugins-official --scope project
```

`ledger=false` coupe le tableau de coûts que Ponytail écrit sinon après chaque tour dans `~/.config/ponytail/`. Ce réglage est enregistré dans les paramètres de l'utilisateur, pas dans le dépôt : chacun le pose sur son poste. Ne renseigner ni `webhookUrl` ni `webhookToken` (envoi de données vers un service externe).

Puis ouvrir une nouvelle session Claude Code.

## Vérifier

```bash
claude plugin details ponytail@ponytail          # 6 compétences, 3 hooks
claude plugin details egm@egm                     # 8 compétences, 10 agents
claude plugin details claude-code-setup@claude-plugins-official
claude -p "/ponytail-help" --allowedTools "Read" --max-turns 3   # affiche l'aide-mémoire
```

## Mettre à jour, désactiver, retirer

```bash
claude plugin marketplace update ponytail         # puis relire le CHANGELOG du dépôt
claude plugin disable egm@egm --scope project     # désactive sans désinstaller
claude plugin uninstall ponytail@ponytail --scope project
```

Avant de désinstaller Ponytail, `node <dossier du plugin>/scripts/uninstall.js` retire ce qu'il écrit hors de son dossier (`~/.claude/.ponytail-active`, `~/.config/ponytail/`). En mode « off » (`/ponytail off`) il reste installé sans agir.

## Revenir sur un outil écarté

Unslop et Agent Reach ont été écartés (voir [README.md](README.md)). Pour en ajouter un plus tard : identifier le dépôt exact, vérifier sa licence, le faire valider par le porteur, puis l'installer avec `--scope project` comme ci-dessus. Agent Reach ne s'installe jamais depuis PyPI : le paquet de ce nom n'est pas ce projet.
