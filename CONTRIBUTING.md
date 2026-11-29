# Conventions Git de l'équipe

Ce document fixe la façon de travailler à trois sur le dépôt. Les protections GitHub appliquent déjà une partie de ces règles. Le reste repose sur la discipline de chacun.

## Les branches

| Branche            | Rôle                                                        | Qui écrit dedans                                       |
| ------------------ | ----------------------------------------------------------- | ------------------------------------------------------ |
| `main`             | Production. Chaque commit est une version déployable.       | Personne en direct. Uniquement par PR depuis `develop` ou `hotfix/*`. |
| `develop`          | Intégration. C'est la cible de toutes les PR courantes.     | Personne en direct. Uniquement par PR.                 |
| `feature/frontend` | Fil de travail frontend (`src/`, `public/`, tests front).   | Push direct autorisé, force push interdit.             |
| `feature/backend`  | Fil de travail backend (`worker/`, `supabase/`, `shared/`). | Push direct autorisé, force push interdit.             |
| `feat/<sujet>`, `fix/<sujet>` | Branches courtes pour un sujet précis.           | Son auteur. Supprimée après fusion.                    |
| `hotfix/<sujet>`   | Correctif urgent de production, créé depuis `main`.         | Son auteur.                                            |

Les noms sont en minuscules, avec des tirets : `feat/carte-story`, `fix/compteur-guests`.

Git ne permet pas d'avoir à la fois `feature/frontend` et `feature/frontend/xxx`. Pour une branche courte, utilisez donc `feat/…` ou `fix/…`.

## Le circuit d'une modification

```
feat/xxx ──PR──▶ feature/frontend ──PR──▶ develop ──PR (release)──▶ main
                 feature/backend  ──PR──▶
hotfix/xxx (depuis main) ──PR──▶ main, puis main est refusionnée dans develop
```

Pour un petit sujet isolé, une branche `feat/xxx` partie de `develop` peut viser `develop` directement.

Une PR vers `main` qui ne vient ni de `develop` ni d'une branche `hotfix/*` est bloquée par le contrôle « Garde de branche » de la CI.

## Démarrer une tâche

```bash
git switch develop
git pull --ff-only
git switch feature/frontend        # ou feature/backend
git merge develop                  # récupérer ce que les autres ont intégré
git switch -c feat/mon-sujet       # facultatif, pour un sujet bien délimité
```

## Les commits

On suit [Conventional Commits](https://www.conventionalcommits.org/fr/), comme dans l'historique existant :

```
<type>(<portée>): <résumé à l'impératif, en français>
```

- Types : `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `perf`, `style`.
- Portées courantes : `front`, `worker`, `db`, `shared`, `ci`, `maquettes`.
- Exemples : `feat(worker): route POST /api/submit`, `fix(front): focus perdu après suppression d'un titre`.

Un commit couvre un seul changement cohérent. Lancez `npm run ci` avant de pousser. On ne commite jamais de `.env`, de jeton ni de donnée réelle.

## Les Pull Requests

1. La cible par défaut est `develop`. Le dépôt est réglé pour la proposer d'office.
2. Remplissez le modèle de PR : objet, type, cases cochées, et comment tester.
3. Une PR doit rester petite : visez moins de 400 lignes hors fichiers générés. Une PR plus grosse se découpe.
4. Toute PR demande **une approbation** d'un autre membre de l'équipe. On ne s'approuve pas soi-même.
5. Les contrôles de la CI doivent être verts : lint, types, tests, build et budgets, tests SQL, bout en bout et accessibilité.
6. Toutes les conversations de revue doivent être résolues avant la fusion.
7. Après une approbation, un nouveau push annule cette approbation sur `main` : il faut redemander une revue.

### Relire une PR

- Récupérez la branche et testez-la : `gh pr checkout <numéro>`, puis `npm run ci`.
- Vérifiez trois choses : le comportement par rapport à la maquette ou au cahier des charges, la présence des tests, et la sécurité (entrées validées, pas de secret côté front).
- Choisissez « Approve » si c'est bon, ou « Request changes » avec un commentaire précis et actionnable.

### Méthode de fusion

- PR vers `develop` : **Squash and merge**, pour obtenir un commit propre par sujet.
- Release de `develop` vers `main` : **Create a merge commit**, pour garder la trace de la version.

## Mettre une version en production

1. Vérifiez que `develop` est vert et testé.
2. Ouvrez une PR de `develop` vers `main`, intitulée `release: vX.Y.Z`, avec le résumé du `CHANGELOG.md`.
3. Après approbation et CI verte, fusionnez. Le workflow `Deploy` se lance sur `main`.
4. Taguez la version : `git tag vX.Y.Z origin/main && git push origin vX.Y.Z`.

## Rester synchronisé

- Chaque matin, et avant d'ouvrir une PR, récupérez `develop` dans votre branche : `git fetch origin && git merge origin/develop`.
- Utilisez `git pull --ff-only` sur `develop` et `main` : votre copie locale de ces branches ne doit jamais diverger.
- N'utilisez jamais `git push --force` sur une branche partagée. Sur votre propre branche `feat/…`, réservez `--force-with-lease` aux cas où personne d'autre ne l'utilise.

## Résoudre un conflit

1. Récupérez la cible dans votre branche : `git fetch origin && git merge origin/develop`.
2. Ouvrez chaque fichier signalé par `git status` et choisissez le bon contenu entre les marqueurs `<<<<<<<` et `>>>>>>>`. Ne gardez pas les deux côtés à l'aveugle.
3. Si le conflit touche du code d'un collègue, parlez-en avec lui avant de trancher.
4. Relancez `npm run ci`, puis `git add`, `git commit`, `git push`.
5. En cas de doute, `git merge --abort` remet tout comme avant le merge.

## Correctif urgent

```bash
git switch -c hotfix/description origin/main
# corriger, tester, commit
git push -u origin hotfix/description
gh pr create --base main
```

Une fois le hotfix fusionné, ouvrez tout de suite une PR de `main` vers `develop` pour que le correctif ne se perde pas.
