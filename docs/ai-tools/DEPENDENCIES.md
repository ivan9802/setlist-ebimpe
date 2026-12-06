# Dépendances et prérequis

Aucune dépendance n'est ajoutée au `package.json` du projet : les plugins vivent dans le cache de Claude Code (`~/.claude/plugins/`), hors du dépôt.

| Outil | Requiert | Accès réseau | Écrit hors du dépôt |
|---|---|---|---|
| Claude Code | 2.1.290 ou plus (testé : 2.1.337) | API Anthropic | `~/.claude/` |
| Ponytail | Node.js sur le `PATH` (testé : 24.23) pour ses 3 hooks | Aucun par défaut ; un webhook facultatif, laissé vide | `~/.claude/.ponytail-active` ; `~/.config/ponytail/` si `ledger` reste actif |
| Elephant-Goldfish | Rien de plus ; il demande des sous-agents (fournis par Claude Code) | Aucun | Ses rapports, dans le dossier de travail |
| Claude Code Setup | Rien de plus | Aucun | Rien |
| graphify (déjà en place) | `~/.local/bin/graphify` (Python, installé avec `uv tool`) | Aucun pour `graphify update .` | `graphify-out/` |

## Windows, WSL2

- Les commandes de `INSTALLATION.md` sont les mêmes sous Windows (PowerShell) et sous WSL2. Les hooks de Ponytail sont écrits pour les deux (chemins normalisés en Node).
- Sous WSL2, Claude Code et Node doivent être installés **dans** la distribution Linux, pas seulement côté Windows.
- Les hooks graphify de `.claude/settings.json` cherchent `graphify` dans le `PATH`, puis dans `~/.local/bin` (emplacement par défaut de `uv tool install graphifyy`). Si graphify est absent, ils ne font rien : la session continue sans l'aide du graphe. Sous Windows natif, Claude Code exécute les hooks avec Git Bash, qui comprend cette commande.
- `.claude/settings.local.json` (réglages et autorisations propres à chaque poste) est exclu du dépôt par `.gitignore`.

## Licences

Ponytail : MIT. Elephant-Goldfish : Apache 2.0 (le dépôt précise qu'il ne s'agit pas d'un produit Google officiellement supporté). Claude Code Setup : licence du dépôt `anthropics/claude-plugins-official`. Aucun de leurs fichiers n'est redistribué par ce dépôt.
