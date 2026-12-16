# Procédures d'exploitation

Rédigées et testées au sprint 3 (voir `docs/planning/sprints.md`, tâche 3.10).

| Procédure | Fichier | Statut |
|---|---|---|
| Rollback du Worker et migration corrective | `rollback.md` | Rédigée le 15/12 pour la mise en production develop → main ; à répéter en préproduction |
| Sauvegarde et restauration (T-05) | `restauration.md` | Rédigée ; sauvegarde `backup.yml`, répétée en local le 30/11, à répéter en préproduction |
| Exclusion et annulation d'une set-list | `exclusion.md` | Rédigée, testée par `supabase/tests/060_procedures.test.sql` |
| Demande de retrait (D-5 : 7 jours) | `retrait.md` | Rédigée, testée par `supabase/tests/060_procedures.test.sql` |
| Ouverture et clôture de la campagne | `campagne.md` | Rédigée, testée par `supabase/tests/060_procedures.test.sql` |
| Opérations admin par console SQL, du 17 au 22/12 (D-6) | `admin-console-sql.md` | Rédigée, testée par `supabase/tests/060_procedures.test.sql` |
| Test de charge en préproduction (CA-NF-03) | `test-de-charge.md` | Rédigée ; workflow `load-test.yml` |
| Ajouter une pochette ou un portrait (images servies par Cloudflare, T-26) | `images.md` | Rédigée |
| Défis quotidiens : créer, publier, clôturer, annuler, déployer, revenir en arrière (ADR-010, ADR-011) | `defis.md` | Rédigée, testée par `supabase/tests/120` à `140` |
| Recette des défis en préproduction (14 vérifications du cahier) | `recette-defis.md` | À jouer sur `hute-staging` |
| Aligner les guests sur la liste du porteur du 06/12/2026 (57 artistes) | `guests-liste.md` | Rédigée, testée par `supabase/tests/160_guests_liste.test.sql` ; à jouer sur `hute-staging` puis, avec accord, `hute-prod` |

Chaque requête des fiches rédigées est rejouée par `supabase/tests/060_procedures.test.sql` : si une migration casse une procédure, la CI échoue. Toute modification d'une fiche doit être reportée dans ce test.
