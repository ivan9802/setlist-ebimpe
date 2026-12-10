# Décisions d'architecture (ADR)

Format : contexte, décision, conséquences. Une décision remplacée n'est pas supprimée : son statut passe à « Remplacée par ADR-xxx ».

| ADR | Décision | Statut |
|---|---|---|
| [001](001-hebergement.md) | Hébergement sur Cloudflare Workers et Static Assets | Accepté |
| [002](002-supabase-source-de-verite.md) | Supabase PostgreSQL comme unique source de vérité, `anon` sans accès aux tables | Accepté |
| [003](003-tracklist-une-ligne.md) | Une set-list = une ligne, avec tableaux d'identifiants | Accepté |
| [004](004-statistiques-precalculees.md) | Statistiques par instantané précalculé et sondage de 60 s | Accepté |
| [005](005-soumission-via-worker.md) | Soumission via le Worker (Turnstile + Zod), puis fonction SQL réservée à `service_role` | Accepté |
| [006](006-termes-interdits-serveur.md) | Termes interdits vérifiés côté serveur uniquement | Accepté |
| [007](007-pas-de-supabase-js-public.md) | Pas de supabase-js dans le bundle public | Accepté |
| [008](008-catalogue-erreurs.md) | Catalogue d'erreurs unique et traduction centralisée | Accepté |
| [009](009-preproduction-worker-distinct.md) | Préproduction sur un Worker distinct (`hute-staging`) | Accepté |
| [010](010-defis-quotidiens.md) | Défis quotidiens : une table, état stocké et état calculé, pas de chevauchement garanti par la base | Accepté (point 3 remplacé par ADR-013) |
| [011](011-soumission-v2-defi.md) | `submit_playlist_v2` et `challengeId` optionnel dans `POST /api/submit` | Accepté |
| [012](012-duo-reve.md) | Duo rêvé : un titre par guest choisi (interface retirée le 07/12/2026) | Accepté |
| [013](013-defis-simultanes-series.md) | Défis simultanés : un seul actif par série (`series_key`, `btree_gist`) | Accepté |
| [014](014-votes-independants.md) | Votes indépendants des set-lists : options, participations, compteurs précalculés | Accepté |
| [015](015-types-defis-cartes.md) | Types de défis, règles des options, verrouillage et cartes de partage | Accepté (§1, §2 remplacés par ADR-017 ; §4 par ADR-020) |
| [016](016-participations-repetees.md) | Participations répétées, idempotence par défi, freins contre les abus | Accepté |
| [017](017-moteur-defis-configurables.md) | Moteur de défis configurables : type `poll`, source, bornes de sélection | Accepté |
| [018](018-participations-plusieurs-choix.md) | Participations à plusieurs choix : sélections, clés composites, `submit_challenge_response_v2` | Accepté |
| [019](019-resultats-rapides.md) | Résultats des votes : compteurs dans la transaction, cache de 5 s, 15 s de retard au plus | Accepté |
| [020](020-cartes-defis-generiques.md) | Cartes de partage des défis génériques, format carré | Accepté (sprint 4) |
