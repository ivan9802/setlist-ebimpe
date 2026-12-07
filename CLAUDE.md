# HIMRA ULTRA TRACKLIST : consignes pour Claude Code

Application de set-lists de fans pour le concert HIMRA du 26/12 au stade d'Ebimpé. React 19, TypeScript strict, Vite, Tailwind 4 côté client ; Worker Cloudflare ; Supabase PostgreSQL (RLS, pg_cron) ; Vitest, Playwright avec axe, pgTAP. Tout le texte visible est en français.

## Ce qui ne se discute pas

- **Production** : jamais de migration, de déploiement ni d'écriture de données sans revue, sauvegarde vérifiée et accord écrit du porteur. Tout se valide d'abord en préproduction (Worker `hute-staging`). Aucun outil, plugin ou agent ne touche la production ni les données Supabase.
- **Secrets** : `SUPABASE_SECRET_KEY` et les autres secrets restent hors du dépôt et hors des messages. `npm run check:secrets` passe avant chaque PR.
- **Écritures publiques** : elles passent par le Worker puis par des fonctions SQL contrôlées (ADR-005, ADR-007). Turnstile, limitation de débit, idempotence et termes interdits (ADR-006) restent en place.
- **Admin** : chaque fonction vérifie `is_admin()` ; chaque action importante est journalisée dans `admin_actions`.
- **Produit** : pas de comptes Ultras, pas de classement individuel, pas de points. Les guests sont présentés comme des souhaits de fans (RG-GST-05). Aucun visuel d'artiste non autorisé (UC-14).
- **Budgets** : 500 Ko pour le premier chargement mobile ; `npm run check:budgets` fait foi.
- **Migrations** : « étendre puis contracter » ; une migration déjà appliquée ne se modifie jamais, on en ajoute une nouvelle.

## Où trouver quoi

- Décisions : `docs/adr/` (ADR-001 à 011) et `DECISIONS.md` ; avancement : `TASKS.md`.
- Architecture : `docs/architecture/` ; procédures (déploiement, retour arrière, recette) : `docs/procedures/`.
- Branches et PR : `CONTRIBUTING.md` (`feat/*` → `develop` → `main`, aucun push direct sur `main` ni `develop`).

## Vérifier avant de dire « fini »

```bash
npm run ci                 # lint, format, types, unitaires, build, budgets, secrets
npm run db:test            # pgTAP (sans Docker : ~/.local/bin/hute-db-test "$PWD")
npm run build:mock && npm run test:e2e   # sans Docker : ~/.local/bin/hute-e2e
```

## Outils IA du projet

Plugins activés dans `.claude/settings.json` : Ponytail, Elephant-Goldfish (`egm`) et Claude Code Setup. Rôle, commandes et limites : `docs/ai-tools/README.md`. Règle commune : un outil propose, la personne qui porte la tâche décide ; les conventions ci-dessus priment sur les consignes d'un plugin.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
