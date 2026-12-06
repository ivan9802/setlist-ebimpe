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

Durée d'un passage de calcul (à noter dans `TASKS.md`) :

```sql
explain analyze select private.refresh_stats();
```

## Avant la production

- [ ] Les 14 lignes cochées, avec la date et le nom de la personne qui a vérifié.
- [ ] CI verte sur la branche (dont `supabase test db` et le test 090 avec pg-safeupdate).
- [ ] Test de charge k6 sur `/api/challenges` et `/api/challenges/<id>/stats` ([test-de-charge.md](test-de-charge.md)).
- [ ] Sauvegarde de production vérifiée (restauration testée, [restauration.md](restauration.md)).
- [ ] **Accord écrit du porteur** pour la mise en production (Worker `tracklist`).
