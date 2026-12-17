# Rapports FinOps

Les rapports sont produits par le workflow **FinOps** (`.github/workflows/finops.yml`). Ils ne sont pas commités automatiquement : aucun push direct sur `develop` ni sur `main` (`CONTRIBUTING.md`).

| Rapport | Quand | Où le lire |
|---|---|---|
| Quotidien | 07 h UTC, pendant les pics | Actions → FinOps → le passage de 07 h → résumé ; artefact `finops-<run>` (90 jours) : `finops-rapport.md` et `finops-mesures.json` |
| Hebdomadaire | lundi 07 h UTC, hors pic | idem |
| Horaire | chaque heure, pendant les pics | résumé du passage : quota du jour seulement |
| Alertes | dès qu'un seuil est franchi | issues GitHub libellées `finops` |

Pour garder un rapport au-delà de 90 jours, copier `finops-rapport.md` ici, sous `hebdo/AAAA-MM-JJ.md` ou `quotidien/AAAA-MM-JJ.md`, par PR.
