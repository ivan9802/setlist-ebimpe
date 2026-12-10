# Maquettes basse fidélité : constructeur de défis et choix multiple (DEF-24)

| | |
|---|---|
| Sprint | 2 du moteur (constructeur admin), 10/12/2026 ; l'écran fan du §6 est livré au sprint 3 |
| Décisions | ADR-017 à ADR-019, DEF-17 à DEF-25, UC-14 (aucun portrait), RG-GST-05 (souhaits de fans) |
| Statut | **À valider par le porteur.** Écrites avant l'implémentation du sprint 2 |

Le constructeur reste dans le panneau latéral actuel de l'admin (`/admin/defis`), découpé en étapes. Un défi de set-list n'a qu'une étape : les informations.

## 1. Bandeau d'étapes (en haut du panneau)

```
NOUVEAU DÉFI
① Informations ─ ② Catalogue ─ ③ Règle ─ ④ Aperçu
   (en cours)       (à faire)     (à faire)  (à faire)
```

Une étape franchie se rouvre d'un clic. « Suivant » vérifie l'étape avant d'avancer. « Enregistrer le brouillon » reste disponible à chaque étape.

## 2. Étape 1 : informations

```
Type de défi       (•) Question des Ultras   ( ) Set-list
Titre *            [Trois sons mélancoliques                  ]  27 / 80
Question *         [Choisis trois sons de Himra qui te...     ]
Début              [12/12/2026 18:00]   Fin [13/12/2026 22:00]
                   Heure d'Abidjan (GMT)
Série (facultatif) [                ]  Pour faire tourner deux questions en même temps
                                        [Enregistrer le brouillon] [Suivant →]
```

## 3. Étape 2 : catalogue

```
Les réponses viennent de   (•) Morceaux   ( ) Guests
[Rechercher un titre…     ]   Projet [Tous ▾]
┌ Catalogue (actifs seulement) ─────────┐  ┌ Options retenues (3) ─────────────┐
│ [x] Nuit de stade      Album A        │  │ 1. Nuit de stade      [↑][↓][✕]  │
│ [ ] Éclaté             Album B        │  │ 2. Tribune nord       [↑][↓][✕]  │
│ [x] Tribune nord       Album A        │  │ 3. Dernier couplet    [↑][↓][✕]  │
│ [x] Dernier couplet    Single         │  └──────────────────────────────────┘
└───────────────────────────────────────┘  De 2 à 60 options. L'ordre est celui que verront les fans.
                          [← Précédent] [Enregistrer le brouillon] [Suivant →]
```

Changer de source ne perd rien : les options retenues sont gardées pour chaque source, seule celle de la source choisie est enregistrée.

## 4. Étape 3 : règle de participation

```
Les fans choisissent   ( ) Une seule réponse   (•) Plusieurs réponses
Minimum [3]   Maximum [3]      Même valeur : un nombre exact de choix.
Aperçu de la consigne : « Choisis exactement 3 réponses. »
Erreurs : minimum ≥ 1 ; maximum ≥ minimum ; maximum ≤ nombre d'options (ici 3).
```

## 5. Étape 4 : aperçu et publication

```
┌ Aperçu mobile (360 px) ────────────────┐   Récapitulatif
│ QUESTION DES ULTRAS                    │   Morceaux · plusieurs réponses (3 exactement)
│ TROIS SONS MÉLANCOLIQUES               │   3 options · du 12/12 18:00 au 13/12 22:00
│ Choisis trois sons de Himra qui…       │
│ Jusqu'au 13/12 à 22:00                 │   [Enregistrer le brouillon]
│ CHOISIS 3 RÉPONSES · 1 / 3             │   [Publier]   (ou « Programmer » si le début
│ [x] NUIT DE STADE                      │                est dans le futur)
│ [ ] TRIBUNE NORD                       │
│ [ ] DERNIER COUPLET                    │
│ Encore 2 choix.                        │
│ [ Valider mon vote ] (inactif)         │
└────────────────────────────────────────┘
```

L'aperçu est le formulaire du fan lui-même (`VoteOptions`), sans envoi. Un défi publié s'ouvre sur cet aperçu, catalogue et règle en lecture seule.

## 6. Écran fan, choix multiple (sprint 3)

Même formulaire que l'aperçu : cases à cocher, compteur « N / max », message « Encore N choix » ou « Tu peux encore en ajouter N », bouton inactif hors des bornes. Au maximum atteint, les cases restantes se désactivent. Choix unique : boutons radio, comme aujourd'hui.

## 7. Résultats détaillés (admin)

```
RÉSULTATS · TROIS SONS MÉLANCOLIQUES                     En cours
Participations valides 128   Exclues 3   Sélections 384
Calculé à 18:42:05 (heure d'Abidjan)                    [Actualiser] [Exporter CSV]
1  Nuit de stade      ████████████████  96 · 75 %
2  Tribune nord       ██████████        61 · 47,7 %
3  Dernier couplet    ████████          49 · 38,3 %
Plusieurs réponses : le total des pourcentages dépasse 100 %.
Évolution (participations par heure)
| 12/12 18:00 | 41 |  | 12/12 19:00 | 87 |
```

Sans seuil pour l'admin. Les participations et leur exclusion restent dans le dialogue « Participations » actuel.
