# Recette des défis quotidiens en préproduction

Fiche du sprint 4. Elle se joue sur le Worker **`hute-staging`** et sa base, jamais en production. Les données de recette sont créées pour l'occasion : ne pas utiliser les scripts de restauration ni de nettoyage de production.

Ordre de déploiement : les quatre migrations des défis (`20261206000100`, `20261206000200`, `20261207000100`, `20261208000100`), `supabase test db`, puis le Worker et le frontend. Détails et retour arrière : [defis.md](defis.md).

Chaque ligne reprend une vérification du §8 du cahier des défis. La colonne « Automatique » dit ce que la CI prouve déjà ; la colonne « À la main » est ce qu'il reste à voir en préproduction. Cocher, dater, signer.

| # | Vérification | Automatique | À la main en préproduction | OK |
|---|---|---|---|---|
| 1 | Publication et programmation d'un défi | pgTAP 120 ; E2E `admin.spec.ts` « défis quotidiens » | Créer un brouillon dans *Admin › Défis*, le publier pour dans 10 min ; il passe seul « À venir » → « En cours » à l'heure dite (Abidjan) | ☐ |
| 2 | Absence de chevauchement entre défis actifs | pgTAP 120 (contrainte d'exclusion, `HUTE_CHALLENGE_OVERLAP`) | Publier un second défi sur le même créneau : refus affiché, rien n'est enregistré | ☐ |
| 3 | Affichage public du défi actif | Unitaires `home.test.tsx` ; E2E `defis.spec.ts` | Accueil sur téléphone : bloc « DÉFI DU JOUR », état, période, compteur, bouton « RELEVER LE DÉFI » | ☐ |
| 4 | Participation pendant la période autorisée | pgTAP 130 ; Worker `submit.test.ts` ; E2E `defis.spec.ts` | Déposer une set-list depuis « RELEVER LE DÉFI » ; *Admin › Set-lists* : elle porte le défi | ☐ |
| 5 | Refus d'une participation après clôture | pgTAP 130 (`HUTE_CHALLENGE_CLOSED`) ; E2E « défi clôturé pendant la composition » | Ouvrir le récapitulatif, clôturer le défi depuis l'admin, déposer : message « Ce défi est terminé », set-list gardée, « Envoyer sans défi » aboutit | ☐ |
| 6 | Refus si la campagne globale est fermée | pgTAP 130 (`HUTE_CLOSED` avant le défi) | Fermer la campagne : dépôt refusé, bouton « RELEVER LE DÉFI » masqué ; rouvrir | ☐ |
| 7 | Préservation de l'idempotence | pgTAP 130 (même code avant et après clôture) ; unitaire `recap-step` (même clé) | Couper le réseau au dépôt, « Réessayer » : un seul enregistrement, même code | ☐ |
| 8 | Préservation des anciennes set-lists | pgTAP 130 (participation d'avant les défis intacte) ; 040 (page publique) | Ouvrir `/t/<code>` d'une set-list d'avant la migration : identique, sans ligne « Défi » | ☐ |
| 9 | Exclusion des participations modérées des résultats | pgTAP 140 (recalcul après exclusion, passage sous le seuil) ; 090 sur l'image Supabase | Exclure une set-list du défi : `/defis/<id>` perd une participation après le recalcul | ☐ |
| 10 | Exactitude des résultats par défi | pgTAP 140 (égalité avec le calcul direct, ordre compris) | Comparer `/defis/<id>` à la requête ci-dessous | ☐ |
| 11 | Génération des deux formats de partage | Unitaires `share.test.tsx` (titre du défi, 1 et 2 colonnes) ; E2E (carte et story) | Après un dépôt de défi : télécharger l'image (1080 × 1350) et la story (1080 × 1920), le titre du défi est lisible ; WhatsApp, partage natif, copie du lien | ☐ |
| 12 | Fonctionnement sur mobile | E2E 320 px et axe sur 8 états des défis ; CA-NF-01 (CLS) | Android d'entrée de gamme en 4G, navigateur intégré de WhatsApp et d'Instagram : accueil, composition, dépôt, `/defis/<id>` | ☐ |
| 13 | Permissions administratives | pgTAP 120 (`HUTE_FORBIDDEN`, RLS) ; 080 (droits exacts, `anon` limité aux 5 lectures) | Compte authentifié non admin : aucune lecture ni écriture des défis ; chaque action admin figure dans *Journal › Défis* | ☐ |
| 14 | Absence de régression sur les résultats globaux | pgTAP 140 (`get_stats` égal au calcul direct) ; 040 inchangé | `/resultats` avant et après la migration sur la même base : mêmes chiffres | ☐ |

## Défis de vote (sprint 5 des votes)

Migrations `20261211000100_votes.sql` et `20261212000100_votes_admin.sql`, puis Worker. Préparer en admin un duel de guests et une chanson d'entrée (séries distinctes), publiés et en cours, en même temps que le défi de set-lists du jour.

| # | Vérification | Automatique | À la main en préproduction | OK |
|---|---|---|---|---|
| V1 | Plusieurs défis actifs, un seul par série | pgTAP 180 (exclusion `btree_gist`) ; E2E `votes.spec.ts` 8 | Accueil sur téléphone : défi du jour et « Votes en cours » (2 cartes) ; publier un 2e vote dans la même série au même moment : refus affiché | ☐ |
| V2 | Duel : vote, confirmation, revote | pgTAP 180 ; Worker `vote.test.ts` ; E2E 1 et 2 | Voter, lire la confirmation, « Voter encore » : deux participations dans *Admin › Participations* | ☐ |
| V3 | Chanson d'entrée, réseau coupé | unitaires `votes.test.ts` (même clé) ; E2E 3 | Couper le réseau au vote, « Réessayer » : une seule participation | ☐ |
| V4 | Vote fermé | pgTAP 180 (`HUTE_CHALLENGE_CLOSED`) ; E2E 9 | Clôturer le vote depuis l'admin pendant qu'une page de vote est ouverte, voter : message de fin, rien d'enregistré | ☐ |
| V5 | Turnstile et limite de débit | Worker `vote.test.ts` | Widget Turnstile visible et validé ; 31 votes en une minute depuis une même connexion : le 31e est refusé avec le message de limite | ☐ |
| V6 | Seuil de 10 et instantané | pgTAP 200 ; E2E 5 | À 9 participations : total seul ; à 10, après le passage de pg_cron (1 min au plus) : répartition en pourcentages, classée | ☐ |
| V7 | Exactitude des résultats | pgTAP 200 (incrémental = recalcul complet) | Comparer `/defis/<id>` à la requête « Répartition d'un vote » ci-dessous | ☐ |
| V8 | Exclusion d'un vote | pgTAP 180 et 190 ; E2E `admin.spec.ts` 7 | Exclure une participation avec un motif : elle disparaît des compteurs, l'action figure dans *Journal* | ☐ |
| V9 | Options figées à la publication | pgTAP 180 ; E2E `admin.spec.ts` 6 et 6 bis | Après publication, les options ne se modifient plus en admin | ☐ |
| V10 | Cartes PNG | unitaires `vote-card.test.tsx` ; E2E 4 et 5 (1 080 × 1 350 et 1 080 × 1 920) | Télécharger la carte et la story d'un vote, puis celles des résultats : monogrammes, aucun pseudo sauf celui saisi pour la carte personnelle (V13), « souhaits de fans », texte lisible | ☐ |
| V11 | Partage sur de vrais téléphones | E2E 4 (partage natif simulé) | « Partager l'image » envoie le PNG sur Android Chrome, iPhone Safari, et dans les navigateurs intégrés de WhatsApp et d'Instagram ; sinon le lien part et le téléchargement reste possible. Noter appareil et version | ☐ |
| V12 | Set-lists inchangées | E2E 10 ; pgTAP 130 et 140 inchangés | Composer et déposer une set-list avec des votes ouverts : rattachée au défi du jour, jamais à un vote ; `/resultats` inchangé | ☐ |
| V13 | Carte au pseudo (DEF-27) | unitaires `vote-page.test.tsx`, `vote-card.test.tsx` ; E2E 4 et 18 | Après un vote, saisir un pseudo, « Générer ma carte » : aperçu, puis carte, story et carré portent « Les choix de » et le pseudo ; le modifier refait la carte sans revoter ; sans pseudo, la carte d'avant. Dans les outils réseau, le pseudo n'apparaît dans aucune requête. Partager depuis un vrai téléphone | ☐ |

## Requêtes de contrôle (console SQL de préproduction)

Résultats d'un défi recalculés directement, à comparer à `/defis/<id>` :

```sql
select t.title, count(*) as selections, count(*) filter (where x.position = 1) as premieres
from public.playlists pl, unnest(pl.track_ids) with ordinality as x(track_id, position)
join public.tracks t on t.id = x.track_id
where pl.challenge_id = <id> and pl.status = 'valid'
group by t.title, t.title_search
order by selections desc, premieres desc, t.title_search
limit 20;
```

Répartition d'un vote, à comparer à `/defis/<id>` après le passage de pg_cron :

```sql
select o.position, coalesce(g.artist_name, t.title) as option, count(r.id) as votes
from public.challenge_options o
left join public.challenge_responses r on r.option_id = o.id and r.status = 'valid'
left join public.guests g on g.id = o.guest_id
left join public.tracks t on t.id = o.track_id
where o.challenge_id = <id>
group by o.position, g.artist_name, t.title
order by votes desc, o.position;
```

Durée d'un passage de calcul (à noter dans `TASKS.md`) :

```sql
explain analyze select private.refresh_stats();
```

## Avant la production

- [ ] Les 14 lignes et les lignes V1 à V13 cochées, avec la date et le nom de la personne qui a vérifié.
- [ ] CI verte sur la branche (dont `supabase test db` et le test 090 avec pg-safeupdate).
- [ ] Test de charge k6 sur `/api/challenges` et `/api/challenges/<id>/stats` ([test-de-charge.md](test-de-charge.md)).
- [ ] Test de charge des votes : vote p95 < 1 s, lectures p95 < 500 ms ([test-de-charge.md](test-de-charge.md), section *Votes*).
- [ ] Sauvegarde de production vérifiée (restauration testée, [restauration.md](restauration.md)).
- [ ] **Accord écrit du porteur** pour la mise en production (Worker `tracklist`).
