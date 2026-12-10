# ADR-020 : cartes de partage des défis génériques

| | |
|---|---|
| Statut | Accepté le 10/12/2026 par le porteur (sprint 0 du moteur, D4) ; remplace ADR-015 §4 et DEF-13. Mis en œuvre au sprint 4 du moteur (le carré est la carte réduite à 80 %) |
| Source | `docs/audit/evolution-moteur-defis.md` §9 |

## Décision

1. Deux modèles, `challenge-response-personal` (mes choix) et `challenge-results-collective` (résultats), rendus par le composant de carte des votes rendu générique. Les cartes d'un duel ou d'une chanson d'entrée passent par les mêmes modèles.
2. **Personnelle** : identité HUTE, titre, question, choix du fan (6 au plus, puis « + N autres »), lien court, invitation à participer. Pas de pseudo : le parcours de vote n'en collecte pas (ADR-014).
3. **Collective** : titre, question, classement (6 premiers), participations, pourcentages (ADR-019), heure de calcul, lien. Elle n'existe pas sous le seuil.
4. **Formats** : 1 080 × 1 350, 1 080 × 1 920 et 1 080 × 1 080 (DEF-20).
5. Moteur inchangé : `renderPng`, `useImageShare` (partage natif, téléchargement en secours). Guests en monogrammes, aucun portrait (UC-14, DEF-9).

## Conséquences

- Les chunks des cartes restent hors du premier chargement.
