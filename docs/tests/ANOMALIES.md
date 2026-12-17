# Anomalies : campagne du 11/12/2026

Échelle de criticité : **Bloquante** (empêche un parcours critique), **Critique** (perte ou fuite de données, faille exploitable), **Majeure** (dégradation forte, contournement possible), **Moyenne** (risque réel sous conditions), **Faible** (gêne ou durcissement).

Aucune anomalie bloquante ou critique n'a été trouvée. ANO-01 a été corrigée à la demande du porteur ; les autres corrections attendent sa décision.

| ID | Titre | Criticité | Statut | Preuve |
|---|---|---|---|---|
| ANO-01 | Interblocage ou échec possible entre un vote et le recalcul complet | Moyenne | **Corrigée** (11/12, branche `feat/moteur-defis`), à déployer en préproduction | `220_verrou_votes.test.sql` |
| ANO-02 | Quota quotidien du Worker exposé à la relecture des résultats toutes les 10 s | Moyenne | **Corrigée** (17/12, DEF-37 : relecture à 30 s, alertes de quota), à déployer | calcul |
| ANO-03 | Limite de 30 votes par minute et par adresse IP face au CGNAT des opérateurs mobiles | Moyenne | **Corrigée** (11/12, DEF-26 : 300 par minute), à déployer | `wrangler deploy --dry-run` |
| ANO-04 | Messages d'erreur détaillés de PostgREST visibles avec la clé publiable | Faible | Ouverte, à accepter ou durcir | préproduction |

---

## ANO-01 : interblocage ou échec possible entre un vote et `refresh_stats_full`

**Composants** : `public.submit_challenge_response_v2` et `private.recount_votes` (`supabase/migrations/20261213000100_defis_configurables.sql`, l. 189-230 et 235-317).

**Description.** `refresh_stats_full` (lancée par `admin_set_playlist_status`, c'est-à-dire l'exclusion ou le rétablissement d'une set-list, et par `admin_refresh_stats_full`) prend le verrou consultatif 42 puis vide et recalcule `challenge_option_stats` et `challenge_vote_totals`. Le vote, lui, ne prend pas ce verrou. Les deux transactions touchent les mêmes lignes dans un ordre différent :

- vote : sélections → `challenge_option_stats` (insertion si l'option n'a encore aucune ligne) → `challenge_vote_totals` ;
- recalcul : `delete` des options → `delete` des totaux (lignes verrouillées) → `insert` des options → `insert` des totaux.

**Reproduction (deux sessions, banc local ou préproduction de test).**

1. Défi de vote actif dont une option n'a encore reçu aucun vote (pas de ligne dans `challenge_option_stats`).
2. Session A : `begin; select private.refresh_stats_full();` en ralentissant l'exécution (par exemple sur une base chargée de 100 000 sélections, ou en scindant à la main `recount_votes` après les deux `delete`).
3. Session B, pendant A : vote pour cette option seule par `submit_challenge_response_v2`.
4. B insère la ligne de l'option puis attend la ligne de totaux verrouillée par A ; A arrive à l'`insert` de la même option et attend B.

**Résultat attendu.** Le vote est compté une fois et le recalcul se termine.

**Résultat probable.** PostgreSQL détecte l'interblocage et annule l'une des deux transactions :

- si c'est le vote : le Worker renvoie `internal`, le front garde la clé et le fan peut renvoyer le même vote (aucune perte, aucun double comptage) ;
- si c'est le recalcul : l'exclusion de la set-list par l'admin échoue et doit être relancée.

Variante sans interblocage : si B valide entre le `delete` et l'`insert` de A, l'`insert` de A rencontre la ligne de B (`unique_violation`) et le recalcul échoue.

**Impact.** Utilisateur : un vote refusé rarement, rattrapé par un nouvel essai. Technique : action admin en échec et bruit dans Sentry. Aucune donnée perdue ni faussée : les deux chemins s'annulent proprement. Fenêtre courte (le recalcul complet dure ~1,4 s pour 118 800 votes sur le banc), mais elle s'ouvre précisément quand l'admin modère pendant un pic.

**Correction appliquée (11/12/2026).** Migration additive `supabase/migrations/20261214000100_vote_recount_lock.sql` : verrou consultatif **44**, réservé aux compteurs de votes, pris en exclusif par `private.recount_votes` et en partagé par `submit_challenge_response_v2` (après le contrôle d'idempotence, donc une répétition n'attend rien). Le verrou 42 de pg_cron n'a pas été réutilisé : les votes auraient attendu chaque passage planifié. Ordre global 42 puis 44, l'exclusion admin ne prend jamais 44 : aucun cycle possible.

**Vérification.** `supabase/tests/220_verrou_votes.test.sql` (7 assertions, deux sessions par `dblink`) : un vote attend un recalcul en cours (`55P03` sous `lock_timeout`), reprend une fois le verrou rendu, deux votes ne s'attendent pas, un recalcul attend un vote en cours. Sur le banc local : **7/7 avec la migration**, sans aucun saut (rejoué avec les sauts transformés en échecs) ; **3/7 sans la migration** (le vote n'attend pas, le recalcul non plus) : le test détecte bien le défaut. Suite pgTAP complète verte (23 fichiers). Reste à faire : vérifier en CI que la seconde session `dblink` se connecte (sinon les 4 tests à deux sessions y sont sautés).

---

## ANO-02 : quota du Worker et relecture des résultats toutes les 10 s

**Composants** : `VOTE_STATS_POLL_INTERVAL_MS = 10_000` (`shared/constants.ts:61`), `usePolling` (`src/features/results/useStats.ts`), offre gratuite Workers (`docs/audit-production/COST_ESTIMATE.md` : 100 000 requêtes par jour pour tout le compte, préproduction comprise).

**Description.** Une page de résultats de vote visible émet 6 requêtes `/api/challenges/:id/stats` par minute. Le cache de 5 s du Worker protège la base, pas le quota : chaque requête compte.

**Estimation.** 1 000 fans qui gardent les résultats ouverts 10 minutes : 60 000 requêtes, soit 60 % du quota quotidien, hors autres lectures, votes et set-lists. Au-delà du quota, `/api/*` et `/t/*` échouent jusqu'au lendemain (le statique reste servi).

**Reproduction.** Ouvrir `/defis/:id/resultats` d'un vote, onglet visible ; compter les requêtes dans les outils réseau sur 60 s (6 attendues). La relecture s'arrête bien quand l'onglet est masqué.

**Impact.** Utilisateur : panne de toutes les API le jour du concert si le quota est atteint. Technique : aucune alerte automatique documentée en dehors du contrôle manuel de la page Usage.

**Correction recommandée.** Passer Workers en offre payante (5 $/mois, déjà prévu par `COST_ESTIMATE.md`) avant le 26/12, ou porter la relecture à 30 s. Décision du porteur ; aucune modification de code nécessaire dans le premier cas.

**Décision (17/12, DEF-37).** Offre gratuite gardée. Relecture portée à 30 s (`VOTE_STATS_POLL_INTERVAL_MS`) : 1 000 fans pendant 10 minutes font 20 000 requêtes au lieu de 60 000. Quota surveillé chaque heure pendant les pics, alerte à 70 % du quota ou de sa projection en fin de journée (`docs/finops/`).

---

## ANO-03 : `VOTE_LIMITER` à 30 par minute et par adresse IP

**Composants** : `wrangler.toml` (`VOTE_LIMITER`, `limit = 30, period = 60`), `worker/rate-limit.ts`.

**Description.** Les opérateurs mobiles partagent une même adresse publique entre de nombreux abonnés (CGNAT, rappelé dans `wrangler.toml`). Au stade, plusieurs centaines de fans peuvent sortir par quelques adresses. La limite des votes est la plus basse des trois (set-lists 60, partages 120).

**Reproduction.** 31 votes valides en moins de 60 s depuis la même adresse → le 31e reçoit 429 `rate_limited`. Non exécuté en préproduction (écritures) ; comportement couvert par `tests/worker/vote.test.ts`.

**Impact.** Utilisateur : votes légitimes refusés aux heures de pointe, message « trop de tentatives ». Technique : aucun, la base est protégée par Turnstile et ses propres contrôles.

**Correction appliquée (11/12/2026, décision du porteur DEF-26).** `VOTE_LIMITER` porté de 30 à **300** votes par minute et par adresse IP, en production et en préproduction (`wrangler.toml`), Turnstile restant exigé à chaque vote. Contrepartie acceptée : un robot qui résout Turnstile peut envoyer jusqu'à 5 votes/s par adresse ; l'exclusion par l'admin reste le recours. `wrangler deploy --dry-run` (production et `--env staging`) lit bien `VOTE_LIMITER (300 requests/60s)`. Aucun code applicatif ne change : le comportement au-delà de la limite (429) reste couvert par `tests/worker/vote.test.ts`. Prend effet au prochain déploiement du Worker. À observer pendant la recette en groupe : les 429 dans les journaux du Worker.

---

## ANO-04 : messages d'erreur détaillés de PostgREST

**Composant** : API PostgREST du projet Supabase (préproduction vérifiée), appelée avec la clé publiable présente dans le bundle (lecture de secours, `src/lib/api.ts`).

**Reproduction.** `GET https://cbuqrkrrgmjwaclowjky.supabase.co/rest/v1/challenge_responses?select=*` avec l'en-tête `apikey` publiable → 401/403 avec `hint: "Grant the required privileges ... TO anon"` ; `GET .../rest/v1/admins` → `PGRST205 Could not find the table 'public.admins'`.

**Résultat attendu.** Refus d'accès (obtenu : aucune donnée lue).

**Résultat obtenu.** Refus correct, mais les messages confirment l'existence et le nom des tables et fonctions.

**Impact.** Faible : énumération du schéma, déjà public dans le dépôt. Aucune donnée exposée ; les droits sont corrects.

**Correction recommandée.** Accepter et consigner dans `docs/recette/revue-securite.md`, ou exposer à `anon` uniquement les fonctions de lecture publique (schéma dédié) si la lecture de secours est conservée.
