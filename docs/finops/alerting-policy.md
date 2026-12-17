# Politique d'alerte FinOps

## Niveaux

| Niveau | Utilisation du quota | Réaction attendue |
|---|---|---|
| normal | 0 à 69 % | aucune |
| attention | 70 à 84 % | lire l'issue dans la journée, appliquer l'action recommandée |
| critique | 85 à 94 % | agir dans l'heure (runbook §4) |
| urgent | 95 % et plus | agir tout de suite : panne imminente |

**Vitesse de consommation.** Le niveau retenu est le pire des deux : le pourcentage observé, ou le pourcentage projeté en fin de période au rythme actuel. Exemple : 45 % du quota Workers à midi UTC donnent 90 % projetés à minuit, donc « critique (prévisionnel) ». La projection du jour ne démarre qu'après 3 h écoulées, pour ignorer le bruit du petit matin.

Un indicateur sans quota (erreurs, sous-requêtes) est suivi en valeur absolue et en tendance, sans pourcentage.

## Canal

Des **issues GitHub** avec le libellé `finops`. GitHub envoie un e-mail aux personnes qui suivent le dépôt. Ce canal existe déjà et il est gratuit. Aucun Discord, Telegram ni service payant n'a été ajouté.

## Déduplication et état

- Une seule issue ouverte par indicateur. L'état est inscrit dans l'issue (marque `<!-- finops:<clé>:<niveau> -->`).
- Le niveau ne change pas : rien n'est publié, quel que soit le nombre de passages.
- Le niveau monte ou baisse sans revenir à normal : le titre est mis à jour et un commentaire est ajouté.
- Retour à normal : un commentaire « Retour sous le seuil » est ajouté et l'issue est fermée.
- Un indicateur qui n'est pas évalué à ce passage (le relevé Supabase en contrôle horaire, par exemple) ne ferme jamais son issue.

## Contenu d'une alerte

Service, ressource, niveau (avec la mention « prévisionnel » s'il y a lieu), pourcentage observé et projeté, consommation, quota, évolution par rapport à la période précédente, action recommandée, liens vers ce document et vers le runbook. Jamais de jeton, d'adresse IP ni de donnée personnelle.
