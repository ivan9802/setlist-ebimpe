# PR develop → main : description proposée

> À coller dans la PR `develop` → `main` (`develop` = `7b447bc`, préproduction déployée le 15/12 à 21:04) une fois la recette faite en préproduction. **Fusionner cette PR déclenche le job de production** : migrations, puis Worker, puis smoke test. Le job attend l'approbation manuelle de l'environnement GitHub « production ».

---

## Mise en production : défis, votes, casting libre, plafonds de composition, cartes complètes

Version en production aujourd'hui : `cf4b23e`. Cette PR apporte les PR #56, #57, #59 à #64, puis `feat/audit-preproduction` (#65 : DEF-29 à DEF-32, revue de sécurité, mesures de performance, procédure de retour arrière) et `feat/cartes-catalogue` (#66 : DEF-33 à DEF-36, cartes complètes, portraits validés, audit du catalogue).

### Ce qui change pour les Ultras

- **Défis quotidiens** (#56, #60) : un défi de set-list en cours, son classement à partir de 10 participations, et l'historique dans `/defis`.
- **Guests et duos** (#57) : guests choisis dans les set-lists, duos guest–titre, présentés comme des souhaits de fans (RG-GST-05).
- **Votes** (#59, #61, #62) : duel de guests, chanson d'entrée, question des Ultras à un ou plusieurs choix ; résultats relus toutes les 10 s ; cartes de vote (ADR-013 à ADR-020).
- **Casting libre** (#64) : `/casting`, des guests et un pseudo sans set-list, avec une carte locale.
- **Images rapatriées** (#63) : 101 images servies depuis `/images/`.
- **Plafonds de 30 titres et 10 guests** (DEF-29), réglables dans *Admin › Campagne*. Ils restent à 20 et 5 par défaut.
- **Après une set-list** (DEF-32) : aperçu de la carte, partage, résultats, puis « COMPOSER UNE NOUVELLE SET-LIST ».
- **Après un vote** : carte, pseudo facultatif, partage, résultats, puis « VOTER ENCORE ». Si le vote est terminé, les autres défis en cours sont proposés.
- **Portraits autorisés** dans les votes (DEF-30), dans l'application.
- **Carte de set-list complète** (DEF-33, #66) : tous les titres et tous les guests, sans « + N autres » ni titre coupé ; 1080 × 1920 au-delà de 30 titres.
- **Cartes de défi lisibles seules** (#66) : campagne, période, question complète, duel « VS », badge « Mon choix », tous les choix de l'Ultra, « Et toi, tu choisis qui ? ».
- **Portraits validés pour les images partagées** (DEF-34, #66) : validation dans *Admin › Guests*, source obligatoire ; monogramme tant qu'un portrait n'est pas validé.

### Migrations (12, toutes additives)

| Migration | Contenu |
|---|---|
| `20261206000100_challenges` | Table `challenges`, rattachement des participations, journal par déclencheur |
| `20261206000200_challenges_admin` | Fonctions admin des défis |
| `20261207000100_submit_v2` | `submit_playlist_v2`, avec `submit_playlist` en enveloppe ; lecture publique des défis |
| `20261208000100_challenge_stats` | Résultats par défi, précalculés |
| `20261209000100_guests_in_challenges` | Défis sur les guests |
| `20261210000100_duos` | Duos guest–titre, `submit_playlist_v3` |
| `20261211000100_votes` | Votes, options, participations |
| `20261212000100_votes_admin` | Participations d'un vote pour l'admin et l'export |
| `20261213000100_defis_configurables` | Moteur de défis configurables |
| `20261214000100_vote_recount_lock` | Verrou entre vote et recalcul (ANO-01) |
| `20261215000100_plafonds_composition` | Bornes 30 / 10, défauts inchangés (DEF-29) |
| `20261216000100_portraits_valides` | `guests.image_source` et `image_validated_at`, déclencheur qui retire la validation d'un portrait remplacé, `imageShareable` dans `get_catalog` (DEF-34) |

L'ancien Worker reste compatible avec le nouveau schéma : `submit_playlist` appelle v2, qui appelle v3, et `get_catalog` et `get_stats` gardent leur forme (`get_catalog` gagne seulement le champ `imageShareable`, que l'ancien frontend ignore).

### Tests (15/12/2026 sur `develop` `7b447bc`, fiche : `docs/recette/recette-preproduction-2026-12-15.md`)

- `npm run ci` : 680 tests unitaires ; JS initial 101,2 Ko sur 110 ; aucun secret.
- pgTAP : 25 fichiers, 630 assertions, 0 échec.
- E2E sur `develop` (`7b447bc`), profil ordinateur : 130 verts et 5 échecs pendant la suite complète (admin « modifier un guest », defis « récapitulatif à 320 px », recette CA-NF-01 et CA-NF-08, share « carte PNG »). Les 5 tests passent quand on les relance seuls : ces échecs viennent de la charge de la machine de test, pas du code. Le profil mobile a été vérifié par suite (votes, partage, recette), pas en suite complète.
- Recette manuelle en préproduction : **à cocher avant la fusion**, y compris :
  - une carte de set-list de 30 titres et une carte de duel téléchargées ;
  - un portrait validé dans *Admin › Guests*, qui apparaît sur la carte de duel ;
  - le partage réel vers WhatsApp, Facebook, Instagram et X depuis un téléphone.

### Risques

| Risque | Prévention |
|---|---|
| Le LCP dépasse 2,5 s sur l'accueil, `/defis` et `/resultats` en 4G lente avec un processeur ×4 (2,56 à 2,79 s en préproduction) | Mesuré, pas bloquant pour le poids (≈ 200 Ko). Une piste est ouverte dans `docs/audit/performance-preproduction.md` |
| La dernière sauvegarde de production date du 14/12 à 14:15, alors que la tâche est prévue toutes les 6 heures, et aucune restauration n'a été testée | **Préalable** : expliquer l'écart, puis tester une restauration (`restauration.md`) |
| Aucun test de charge (k6) | À lancer contre la préproduction, avec accord |
| Les tests E2E `recette.spec.ts` CA-NF-08 et CA-NF-10 échouent parfois quand toutes les suites tournent ensemble | Verts quand on les relance seuls (3 sur 3 pour CA-NF-08) ; à surveiller en CI |
| Guests absents en production : les cartes de défi sur les guests n'ont rien à présenter | Importer les guests avant d'ouvrir un défi sur les guests (voir plus bas) |
| Plafonds relevés puis retour arrière : l'ancien frontend laisserait composer plus de 20 titres, que l'ancien Worker refuserait | La procédure de retour arrière commence par remettre les plafonds à 20 et 5 |

### Retour arrière

`docs/procedures/rollback.md` :

1. Remettre les plafonds à 20 et 5 au plus.
2. Lancer `npx wrangler rollback <version cf4b23e>`.
3. Vérifier `/api/health`.

Les migrations restent en place. On ne contracte la base qu'en dernier recours, par une nouvelle migration passée en revue.

### Après la mise en production (avec accord écrit)

- Exécuter `supabase/restauration/pochettes.sql` (303 mises à jour des chemins d'images).
- Importer les guests en production ; ajouter les 4 pochettes manquantes et les portraits pour lesquels on a le consentement.
- Valider chaque portrait avec sa source dans *Admin › Guests* (DEF-34) ; sans validation, les cartes partagées gardent le monogramme.
- Vérifier puis importer, ou non, les titres de `docs/catalogue/titres-a-confirmer.csv` (DEF-36).


