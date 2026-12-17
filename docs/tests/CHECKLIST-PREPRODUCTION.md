# Checklist de préproduction : moteur de défis configurables

Cocher seulement ce qui a été vérifié, avec la date et la preuve. État au 11/12/2026 d'après [`RAPPORT-DE-TESTS.md`](RAPPORT-DE-TESTS.md).

## 1. Vérifications finales

- [x] `npm run ci` vert sur la branche (11/12, lint, format, types, 646 tests, build, budgets, secrets)
- [x] pgTAP vert sur le banc local (11/12, 599 assertions, 7 sautées)
- [ ] `supabase test db` vert en CI, y compris `090_safeupdate`
- [x] E2E Playwright verts sur l'API simulée (11/12, 215 réussis, 0 relance)
- [x] Préproduction sur le commit attendu (`/api/health` → `15d61d7`, 11/12)
- [x] Migration `20261213000100_defis_configurables.sql` appliquée en préproduction (type `poll` servi, 11/12)
- [ ] `supabase migration list` sur `hute-staging` identique au dépôt
- [ ] Fiche `docs/procedures/recette-defis.md` V1 à V12 jouée en préproduction
- [ ] Admin en préproduction : créer, programmer, publier, modifier un brouillon, annuler, clôturer, exclure, exporter ; chaque action visible dans le journal
- [ ] Deux défis actifs en même temps (séries différentes) visibles et votables
- [ ] Cartes PNG personnelle et collective générées et partagées depuis la préproduction

## 2. Sécurité

- [x] Origine, type de contenu, taille, champ piège et jeton Turnstile refusés avant la base (S-10 à S-19)
- [x] Aucune clé secrète dans le bundle (S-21, `check:secrets`)
- [x] `anon` sans accès aux tables ni aux fonctions admin (S-22, S-23)
- [x] En-têtes de sécurité présents (S-20)
- [ ] Vote réel avec le widget Turnstile de préproduction accepté (le jeton inventé est refusé ; vérifier qu'un vrai jeton passe le contrôle d'action `vote` et de nom d'hôte)
- [x] Limite de votes du jour J décidée : 300 par minute et par IP (ANO-03, DEF-26, 11/12)
- [ ] Limitation de débit observée en préproduction : 429 visible dans les journaux du Worker au-delà de la limite
- [ ] Admin : MFA exigée, compte sans droit refusé, en préproduction
- [ ] ANO-04 acceptée ou corrigée, consignée dans `docs/recette/revue-securite.md`

## 3. Performance

- [ ] k6 en préproduction : 50 votes/s, vote p95 < 1 s, lectures p95 < 500 ms, 0 erreur serveur (`docs/procedures/test-de-charge.md`)
- [ ] `explain analyze select private.refresh_stats();` en préproduction après la charge
- [x] Décision sur le quota du Worker : ANO-02, DEF-37 (offre gratuite, relecture des votes à 30 s, alertes de quota)
- [x] ANO-01 corrigée sur la branche (11/12, `20261214000100_vote_recount_lock.sql`, pgTAP 220 : 7/7 en local)
- [ ] Migration `20261214000100` appliquée en préproduction et `220_verrou_votes` exécuté sans `# SKIP` en CI
- [x] Budgets de chargement respectés (100,3 Ko de JS initial)

## 4. Non-régression

- [x] Composition, envoi et partage de set-list inchangés avec des votes ouverts (E2E 10, `compose`, `recette`, `share`)
- [x] Résultats publics et classements historiques (E2E `public-results`, pgTAP 040, 140)
- [x] Duel de guests et chanson d'entrée historiques toujours servis (pgTAP 180, 210 ; préproduction : défi n° 2 `entrance_song`)
- [x] Ancien corps de vote `optionId` accepté (`vote.test.ts`)
- [ ] Recette manuelle de la set-list en préproduction sur un vrai téléphone

## 5. Conditions de mise en production

Toutes obligatoires (CLAUDE.md) :

- [ ] Sections 1 à 4 entièrement cochées
- [ ] Aucune anomalie bloquante, critique ou majeure ouverte ; anomalies moyennes corrigées ou acceptées par écrit
- [ ] Sauvegarde de production récente **vérifiée** par une restauration (`docs/procedures/restauration.md`)
- [ ] Procédure de retour arrière relue (`docs/procedures/defis.md`), ordre : base puis Worker
- [ ] Revue de la PR `develop` → `main`
- [ ] **Accord écrit du porteur**
