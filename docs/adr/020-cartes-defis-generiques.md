# ADR-020 : cartes de partage des défis génériques

| | |
|---|---|
| Statut | Accepté le 10/12/2026 par le porteur (sprint 0 du moteur, D4) ; remplace ADR-015 §4 et DEF-13. Mis en œuvre au sprint 4 du moteur (le carré est la carte réduite à 80 %). §2 amendé le 11/12/2026 (DEF-27 : pseudo sur la carte personnelle, voir §6) |
| Source | `docs/audit/evolution-moteur-defis.md` §9 |

## Décision

1. Deux modèles, `challenge-response-personal` (mes choix) et `challenge-results-collective` (résultats), rendus par le composant de carte des votes rendu générique. Les cartes d'un duel ou d'une chanson d'entrée passent par les mêmes modèles.
2. **Personnelle** : identité HUTE, titre, question, choix du fan (6 au plus, puis « + N autres »), lien court, invitation à participer. Pseudo facultatif, saisi après le vote pour la carte seulement (§6, DEF-27). Le vote, lui, n'en collecte toujours pas (ADR-014).
3. **Collective** : titre, question, classement (6 premiers), participations, pourcentages (ADR-019), heure de calcul, lien. Elle n'existe pas sous le seuil.
4. **Formats** : 1 080 × 1 350, 1 080 × 1 920 et 1 080 × 1 080 (DEF-20).
5. Moteur inchangé : `renderPng`, `useImageShare` (partage natif, téléchargement en secours). Guests en monogrammes, aucun portrait (UC-14, DEF-9).

6. **Pseudo de la carte (DEF-27, 11/12/2026)**. Après la confirmation d'un vote, le fan peut saisir un pseudo (« Entre ton pseudo Ultra »), puis « Générer ma carte » : la carte personnelle affiche « Les choix de » et le pseudo en grand, au-dessus des choix. Le pseudo est une **donnée de présentation**, pas une donnée de participation :
   - il vit dans l'état de la page de vote seulement : ni `useVote`, ni requête au Worker, ni `challenge_responses`, ni table, ni stockage du navigateur ; il disparaît au rechargement ;
   - il n'est relié à aucune participation, adresse IP ou appareil : rien ne permet de dire qui a voté quoi ; « Voter encore » crée une participation sans pseudo, comme avant ;
   - il est facultatif : sans pseudo, la carte est celle d'avant (« Mon choix », « Mes choix ») ;
   - il suit les règles de format des pseudos de set-list (`shared/nickname.ts` : 2 à 24 caractères, alphabet, ni téléphone, ni lien, ni e-mail). Les termes interdits (ADR-006) ne sont **pas** vérifiés : leur liste reste en base et ce pseudo n'y va jamais. Le fan génère et partage lui-même sa carte ; le site ne la publie nulle part ;
   - jamais sur la carte collective : le type le refuse ;
   - la carte se refait sans nouveau vote quand le pseudo change ; l'aperçu montre le PNG même qui sera partagé.

## Conséquences

- Les chunks des cartes restent hors du premier chargement.
- Pseudo (§6) : une carte peut porter un pseudo choquant que la modération ne voit pas, comme toute image que le fan fabriquerait lui-même ; elle n'est servie par aucune page de HUTE. Le pseudo d'une carte n'apparaît dans aucun classement ni aucune statistique (pas de classement individuel). Risque accepté par le porteur le 11/12/2026 : pas de vérification des termes interdits, qui obligerait le pseudo à quitter le téléphone.
- Le texte de partage (WhatsApp, partage natif) reste « J'ai voté… » sans le pseudo, qui ne figure que sur l'image (décision du porteur, 11/12/2026).
