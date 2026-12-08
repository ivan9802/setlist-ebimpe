# Maquettes basse fidélité : défis de vote (DEF-16)

| | |
|---|---|
| Sprint | 2 (écrans publics) et 3 (admin) des votes, 07/12/2026 |
| Décisions | ADR-013 à ADR-016, DEF-9 (monogrammes), RG-GST-05 (souhaits de fans) |
| Statut | **À valider par le porteur.** Écrites en même temps que l'implémentation, pas avant : elles décrivent ce qui est livré, pour qu'on puisse le corriger. |

Identité HUTE reprise telle quelle : capitales Anton, bordure rouge `signal` pour ce qui est ouvert, papier sur fond scène, aucun portrait d'artiste.

## 1. Accueil, bloc « Votes en cours » (sous « Défi du jour »)

```
VOTES EN COURS
Un choix, un geste. Tu peux voter autant de fois que tu veux.
┌────────────────────────────┐ ┌────────────────────────────┐
│ DUEL DE GUESTS             │ │ CHANSON D'ENTRÉE           │
│ QUI DOIT MONTER SUR SCÈNE ?│ │ LA CHANSON D'ENTRÉE        │
│ Deux guests, un seul choix │ │ Le titre qui doit lancer…  │
│ Jusqu'au 08/12 à 22:00 ·   │ │ Jusqu'au 08/12 à 22:00 ·   │
│ 42 participations          │ │ 8 participations           │
│ [          VOTER         ] │ │ [          VOTER         ] │
└────────────────────────────┘ └────────────────────────────┘
```

Une colonne sous 1 024 px, deux au-delà. Rien n'est affiché sans vote ouvert.

## 2. Vote, `/defis/:id/voter`

```
DUEL DE GUESTS                         CHANSON D'ENTRÉE
QUI DOIT MONTER SUR SCÈNE ?            LA CHANSON D'ENTRÉE
Jusqu'au 08/12 à 22:00                 ( ) GAFFER AU SOL   Projet test
Souhaits de fans, pas une annonce.     ( ) ÉCLATÉ          Projet test
TON CHOIX                              (•) NUIT DE STADE   Projet test
┌──────────┐        ┌──────────┐
│ ( )  AR  │ contre │ (•)  AR  │       [     Valider mon vote      ]
│ ARTISTE  │        │ ARTISTE  │       Les résultats comptent des
│ ALPHA    │        │ BÊTA     │       participations, pas des personnes.
└──────────┘        └──────────┘
[        Valider mon vote        ]
```

Après validation :

```
┌ VOTE ENREGISTRÉ ───────────────────────┐   (le titre reçoit le focus)
│ Ton choix : Artiste Test Bêta          │
│ Tu peux voter à nouveau : chaque       │
│ participation compte.                  │
│ [          Voter encore          ]     │   (clé d'idempotence neuve)
│ [       Voir les résultats       ]     │
└────────────────────────────────────────┘
```

Vote terminé : « Ce vote est terminé. Merci pour ta participation. », sans formulaire. Refus 409 pendant le choix : « Ce vote vient de se terminer : ton choix n'a pas été compté. »

## 3. Résultats d'un vote, `/defis/:id`

```
DUEL DE GUESTS
QUI DOIT MONTER SUR SCÈNE ?
┌──────────────┐
│ 42           │  participations
└──────────────┘
RÉSULTATS DU VOTE
1 ARTISTE TEST ALPHA         61,9 % · 26  ████████████
2 ARTISTE TEST BÊTA          38,1 % · 16  ███████
Mis à jour à 14:02           Actualiser       (relu toutes les 30 s)
[               VOTER               ]
```

Sous 10 participations : « 8 participations pour l'instant. La répartition s'affiche à partir de 10. »

## 4. Admin, panneau « Nouveau défi »

```
Type de défi   (•) Set-list  ( ) Duel de guests  ( ) Chanson d'entrée
Série (facultatif)  [ duel-nouvel-an ]       (votes seulement)
Options du vote
  Duel :     Guest 1 [ Artiste Test Alpha ▾ ]   Guest 2 [ — Choisir — ▾ ]
  Chanson :  Filtrer les titres [        ]   2 / 20 titres choisis
             [x] Gaffer au sol  [x] Éclaté  [ ] Nuit de stade …
Publié : « Options figées depuis la publication. » et la liste numérotée.
```

## 5. Admin, « Participations : <défi> »

```
11 valides · 1 exclue
N°   Option               Reçue le          Statut   Action
912  Artiste Test Bêta    07/12 12:11       Exclue
911  Artiste Test Alpha   07/12 12:10       Valide   Exclure
…
[ Exporter en CSV ]  [ Fermer ]
Exclure → motif facultatif, confirmation, journal « Participation exclue ».
```
