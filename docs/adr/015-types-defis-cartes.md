# ADR-015 : types de défis, règles des options et cartes de partage

| | |
|---|---|
| Statut | Accepté le 07/12/2026 par le porteur (sprint 0 des votes). §1 et §2 remplacés par ADR-017, §4 par ADR-020 (10/12/2026) |
| Source | `docs/audit/evolution-defis.md` §6 et §8 (D6) ; DEF-9, UC-14, RG-GST-05 |

## Contexte

Trois types de défis coexistent. Seuls les types implémentés, testés et documentés doivent pouvoir être publiés. Les règles doivent être tenues par la base, pas seulement par l'interface.

## Décision

1. **Types** : `setlist` (compositeur existant, `focus` inchangé), `guest_duel`, `entrance_song`. Un nouveau type demande une migration qui élargit la contrainte de `kind`, ses règles d'options, ses tests et son ADR. Pas de moteur générique.
2. **Règles des options**, vérifiées par `admin_publish_challenge` et par un déclencheur sur `challenge_options` :
   - `setlist` : aucune option ;
   - `guest_duel` : exactement 2 options, chacune un guest actif ;
   - `entrance_song` : de 2 à 20 options, chacune un titre actif du catalogue.
3. **Verrouillage** : les options ne se créent, ne se modifient et ne se suppriment que sur un défi `draft` (`HUTE_CHALLENGE_LOCKED`). `kind` et `series_key` sont figés dès la publication, comme les dates d'un défi ouvert. Un défi n'est jamais supprimé : `challenge_responses` le référence en `on delete restrict`, et l'annulation reste refusée s'il a des participations (`HUTE_CHALLENGE_HAS_ENTRIES`, étendu aux votes).
4. **Cartes** : quatre modèles, `guest-duel-personal`, `guest-duel-results`, `entrance-song-personal` et `entrance-song-results`, aux formats carte (1080 × 1350) et story (1080 × 1920). Pas de format carré (DEF-13). Ils réutilisent `renderPng` et `useShare` (partage natif, téléchargement en secours).
   - Carte personnelle : identité HUTE, nom du défi, choix, mention « c'est un vote », appel au partage. Aucun pseudo.
   - Carte collective : options, pourcentages, total des participations valides, `computedAt`. Elle n'existe pas sous le seuil.
   - Sprint 4 : `get_challenge_stats` renvoie les options dans l'ordre de l'admin (`position`) ; l'écran et la carte les classent par participations, à égalité dans l'ordre de l'admin. La carte d'une chanson d'entrée montre les 6 premières options et résume la suite (« + N autres titres »). Les pourcentages sont arrondis au dixième par la base : leur somme peut valoir 99,9 ou 100,1.
   - Guests : monogrammes seulement (DEF-9, UC-14), formulation de souhait (RG-GST-05).

## Conséquences

- Les chunks des pages de vote et des cartes restent séparés du premier chargement (budget de 110 Ko JS).
- L'admin choisit le type avant de saisir les options, et voit les options verrouillées d'un défi publié.
