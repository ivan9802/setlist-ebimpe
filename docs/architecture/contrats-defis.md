# Défis quotidiens : contrats, migrations, déploiement

| | |
|---|---|
| Version | 1.0, sprint 0, 05/12/2026 |
| Décisions | ADR-010 (modèle), ADR-011 (soumission v2) |
| Types normatifs | `shared/api-types.ts` (public), `shared/admin-contracts.ts` (admin), `shared/challenges.ts` (règles partagées) |
| Base de travail | branche `feat/defis-quotidiens`, créée depuis `origin/main` (b32c264) |
| Évolution | Défis de vote et plusieurs défis actifs : [ADR-013](../adr/013-defis-simultanes-series.md) remplace la règle « un seul défi actif » (§2, contrainte `challenges_no_overlap`) ; contrats dans [`docs/api/defis-votes.md`](../api/defis-votes.md). Questions configurables, plusieurs choix et résultats en 15 s au plus : [ADR-017](../adr/017-moteur-defis-configurables.md) à [ADR-019](../adr/019-resultats-rapides.md) (même document d'API, version 1.1) |

« UN JOUR, UN DÉFI. LES ULTRAS DÉCIDENT. » Chaque jour, l'administrateur publie une consigne. Les Ultras y répondent avec le compositeur existant, et chaque participation est rattachée au défi du moment.

## 1. Ce qui ne change pas

| Élément | Garantie |
|---|---|
| `submit_playlist` (6 arguments, `{ code, created }`) | Même signature et même retour ; devient une enveloppe de la v2 |
| `get_stats`, `Stats`, `stats_snapshot`, `/api/stats` | Inchangés. Toutes les participations valides comptent, avec ou sans défi |
| `get_catalog`, `/api/catalog` | Inchangés |
| Turnstile, `SUBMIT_LIMITER`, `SHARE_LIMITER`, champ piège, Zod | Inchangés |
| Idempotence (CA-12, CA-13) | Contrôlée avant tout, y compris avant le défi |
| Participations existantes | `challenge_id = null`, aucune réécriture |
| Générateur d'images (`ShareCard`, `StoryCard`, `renderPng`, `SetlistShare`, `useShare`) | Réutilisé, avec un prop optionnel en plus |
| Compte, points, classement par pseudo | Aucun |

## 2. Schéma de données

Migration `20261206000100_challenges.sql` (sprint 1, additive) pour `challenges` et `playlists.challenge_id` ; les deux tables de statistiques arrivent avec la migration du sprint 3 (§6) :

```sql
create table public.challenges (
  id smallint generated always as identity primary key,
  title text not null check (char_length(title) between 3 and 80),
  description text not null check (char_length(description) between 1 and 400),
  state text not null default 'draft' check (state in ('draft', 'scheduled', 'cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (state <> 'scheduled' or (starts_at is not null and ends_at is not null)),
  check ((state = 'cancelled') = (cancelled_at is not null)),
  constraint challenges_no_overlap
    exclude using gist (tstzrange(starts_at, ends_at) with &&) where (state = 'scheduled')
);

alter table public.playlists
  add column challenge_id smallint references public.challenges (id) on delete restrict;
create index playlists_challenge_idx on public.playlists (challenge_id)
  where challenge_id is not null;

create table public.challenge_track_stats (
  challenge_id smallint not null references public.challenges (id) on delete cascade,
  track_id smallint not null references public.tracks (id) on delete cascade,
  selections integer not null default 0,
  first_positions integer not null default 0,
  primary key (challenge_id, track_id)
);

create table public.challenge_stats_snapshot (
  challenge_id smallint primary key references public.challenges (id) on delete cascade,
  payload jsonb not null,
  computed_at timestamptz not null
);
```

Les longueurs reprennent `CHALLENGE_TITLE_MIN`, `CHALLENGE_TITLE_MAX` et `CHALLENGE_DESCRIPTION_MAX` (`shared/constants.ts`). `tests/unit/sql-contracts.test.ts` vérifiera la concordance.

Autres objets :

- `private.challenge_status(c public.challenges) returns text` : `draft`, `scheduled`, `active`, `completed` ou `cancelled`. C'est la même règle que `challengeStatusAt` (`shared/challenges.ts`) : début inclus, fin exclue.
- `private.active_challenge_id() returns smallint` : le défi actif à `now()`, ou `null`.
- `playlists_guard_update` : `challenge_id` ajouté à la liste immuable (RG-VAL-06).
- RLS : `challenges_admin_select` (`is_admin()`), puis au sprint 3 la même politique sur les deux tables de statistiques. Aucun droit pour `anon`. Pas d'`insert`, `update` ni `delete` pour `authenticated` : `authenticated` n'a que `SELECT` (figé par le test 080).
- `audit_row` est posé sur `challenges` : c'est le journal des défis (§4).

## 3. Contrats publics

### 3.1 `POST /api/submit` (sprint 2)

Le corps actuel (`SubmitRequest`) reçoit un champ **optionnel** :

```ts
challengeId?: number | null   // le défi affiché au moment de composer
```

Le Worker appelle `submit_playlist_v2` avec `p_challenge_id`. Réponses :

| Situation | Réponse |
|---|---|
| Clé d'idempotence déjà connue | 200 `{ code }`, même code qu'avant, quel que soit le défi |
| Campagne fermée | 409 `closed` |
| `challengeId` fourni, défi inconnu, pas commencé, terminé ou annulé | 409 `challenge_closed` (`HUTE_CHALLENGE_CLOSED`) |
| `challengeId` absent, un défi actif | 201, rattachée au défi actif |
| `challengeId` absent, aucun défi actif | 201, sans défi (décision du porteur du 05/12/2026) |
| Toutes les autres règles | Inchangées (`validation`, `nickname_blocked`, `inactive_items`, `notice_outdated`) |

Message affiché pour `challenge_closed` (`src/lib/messages.fr.ts`) : « Ce défi est terminé. Ta set-list est gardée : envoie-la pour le défi en cours. » Le compositeur recharge alors `/api/challenges` et propose de renvoyer la set-list, soit pour le défi en cours, soit sans défi.

### 3.2 `GET /api/challenges` → `Challenges` (sprint 2)

Fonction `public.get_challenges()`, `security definer`, exécutable par `anon` et `service_role`. Elle est servie par la mémoire du Worker (`public-read.ts`, `CHALLENGES_TTL_MS` = 30 s), avec PostgREST en secours (`readPublic`).

```ts
type Challenges = {
  computedAt: string
  current: ChallengeSummary | null   // défi actif
  next: ChallengeSummary | null      // prochain programmé
  history: ChallengeSummary[]        // terminés, du plus récent au plus ancien, 30 au plus
}
type ChallengeSummary = {
  id: number; title: string; description: string
  startsAt: string; endsAt: string
  status: 'scheduled' | 'active' | 'completed'
  participations: number             // tiré de l'instantané
}
```

Les défis `draft` et `cancelled` ne sont jamais renvoyés. L'accueil affiche quatre états : aucun défi (`current` et `next` à null), défi à venir (`next`), défi actif (`current`) et défi terminé (`history[0]` quand rien n'est actif ni à venir). Le navigateur recalcule l'état avec `challengeStatusAt` pour basculer à l'heure dite sans attendre le cache.

### 3.3 `GET /api/challenges/:id/stats` → `ChallengeStats | null` (sprint 3)

Fonction `public.get_challenge_stats(p_id integer)` : lecture d'une ligne de `challenge_stats_snapshot`. Elle renvoie `null` (HTTP 404 côté Worker) si le défi est inconnu, brouillon ou annulé. L'identifiant est validé (`^[1-9][0-9]{0,4}$`) avant tout appel. Mémoire du Worker : une entrée par défi, 30 s.

```ts
type ChallengeStats = {
  challengeId: number
  computedAt: string                     // date de dernière actualisation, affichée
  totals: { participations: number; trackSelections: number }
  top: ChallengeRankedTrack[] | null     // 5 premiers (CHALLENGE_TOP_SIZE)
  ranking: ChallengeRankedTrack[] | null // 20 au plus (CHALLENGE_RANKING_SIZE)
  guests?: { guestId: number; name: string; selections: number; percent: number }[] | null // sprint G3
}
```

Sprint G3 : `guests` donne, pour chaque guest choisi au moins une fois, sa part des set-lists comptées du défi (même forme et même tri que `Stats.guests`), à `null` sous le seuil. Il est compté directement sur les set-lists du défi, sans table de compteurs. `ChallengeSummary` gagne `focus: 'tracks' | 'guests'` : un défi sur les guests ouvre le compositeur sur l'étape Guests, le bandeau de l'étape Titres y renvoie, et `/defis/<id>` montre les guests en premier. Les deux champs sont facultatifs côté client : une réponse plus ancienne vaut « titres », sans guests.

`top` et `ranking` valent `null` sous `RESULTS_THRESHOLD` (10 participations, décision du porteur du 05/12/2026). Le tri est celui des résultats globaux (RG-RES-05) : sélections, puis premières positions, puis titre sans accent. Les participations exclues ne comptent jamais.

Pages : `/defis/:id` (résultats d'un défi, relus toutes les 60 s tant que l'onglet est visible) et `/defis` (défi en cours, prochain, terminés). Le Worker garde au plus 200 défis en mémoire par instance, pour qu'une suite d'identifiants inventés ne la fasse pas grossir.

### 3.4 `get_public_playlist(p_code)` et `/t/:code` (sprint 3)

Champ ajouté au JSON : `challenge: { id: number; title: string } | null`. Les lecteurs actuels l'ignorent ; `PublicPlaylist` le déclarera en optionnel au sprint 3. `ShareCard` et `StoryCard` reçoivent un prop `challengeTitle?: string` : le titre du défi s'affiche sur l'image (1080 × 1350 et 1080 × 1920). Les balises Open Graph de `/t/:code` le reprennent dans la description. Aucune mesure individuelle des visites n'est ajoutée ni annoncée.

## 4. Contrats admin (sprint 1)

Chaque fonction appelle d'abord `private.require_admin()`, s'exécute en `security definer` et n'est exécutable que par `authenticated`. `p_id` est un `integer`, pour qu'un appel en console (`select admin_close_challenge(12)`) fonctionne sans conversion. Chaque écriture est journalisée dans `admin_actions` (`target_table = 'challenges'`) par le déclencheur `audit_row`, avec l'ancien et le nouvel état ; l'écran Journal les regroupe sous « Défis ».

Règles de modification : un brouillon ou un défi à venir se modifie entièrement ; un défi en cours ne se corrige que sur le titre et la consigne (dates figées, `HUTE_CHALLENGE_LOCKED`) ; un défi terminé ou annulé ne change plus.

| Fonction | Rôle | Erreurs |
|---|---|---|
| `admin_list_challenges()` → `AdminChallenge[]` | Historique, état calculé, participations valides et exclues | `HUTE_FORBIDDEN` |
| `admin_save_challenge(p_id, p_title, p_description, p_starts_at, p_ends_at, p_focus = 'tracks')` → `AdminChallenge` | Crée (`p_id` null, brouillon) ou modifie selon les règles ci-dessus ; `p_focus` (sprint G3) est figé comme les dates une fois le défi ouvert (`HUTE_CHALLENGE_LOCKED`, champ `focus`) | `HUTE_CHALLENGE_INVALID`, `HUTE_CHALLENGE_LOCKED`, `HUTE_CHALLENGE_OVERLAP`, `HUTE_NOT_FOUND` |
| `admin_publish_challenge(p_id)` | `draft` → `scheduled` ; dates exigées, pas de chevauchement | `HUTE_CHALLENGE_INVALID`, `HUTE_CHALLENGE_OVERLAP`, `HUTE_CHALLENGE_LOCKED` |
| `admin_close_challenge(p_id)` | Défi actif : `ends_at = now()` (au moins 1 ms après le début) | `HUTE_CHALLENGE_LOCKED` s'il n'est pas actif |
| `admin_cancel_challenge(p_id)` | Brouillon, à venir ou en cours sans aucune participation → `cancelled` (le créneau est libéré) | `HUTE_CHALLENGE_HAS_ENTRIES`, `HUTE_CHALLENGE_LOCKED` |

La violation de `challenges_no_overlap` (SQLSTATE `23P01`) est traduite en `HUTE_CHALLENGE_OVERLAP`. Les clés de message correspondantes sont dans `CHALLENGE_SQL_ERRORS` (`shared/admin-contracts.ts`). Les statistiques par défi de l'écran admin réutilisent `get_challenge_stats`.

## 5. Statistiques (sprint 3, ADR-004 étendu)

- `private.refresh_stats()` : dans le même passage et sous le même verrou (42), les participations non comptées qui ont un `challenge_id` alimentent `challenge_track_stats`. Chaque défi touché reçoit ensuite un nouvel instantané (`private.build_challenge_snapshot(id)`). L'instantané global est construit comme aujourd'hui.
- `private.refresh_stats_full()` : vide `challenge_track_stats` (avec `where true`, pour pg-safeupdate), recalcule à partir des participations valides, puis reconstruit tous les instantanés de défis.
- `ChallengeSummary.participations` est lu dans `challenge_stats_snapshot.payload -> totals`. La lecture publique ne fait jamais de `count(*)` sur `playlists`.
- Un défi sans participation a un instantané vide dès sa publication, pour que l'accueil affiche 0.

## 6. Migrations et ordre de livraison

| Sprint | Migration | Contenu | Compatible avec le frontend précédent |
|---|---|---|---|
| 1 | `20261206000100_challenges.sql` | Table `challenges`, `playlists.challenge_id`, index, RLS, déclencheurs, `challenge_status`, `active_challenge_id` | Oui (ajouts seulement) |
| 1 | `20261206000200_challenges_admin.sql` | Fonctions `admin_*_challenge` | Oui |
| 2 | `20261207000100_submit_v2.sql` | `submit_playlist_v2`, enveloppe `submit_playlist`, `get_challenges` | Oui : la v1 garde son contrat |
| 3 | `20261208000100_challenge_stats.sql` | Tables et calcul des statistiques par défi, `get_challenge_stats`, `get_public_playlist` + défi | Oui : champ JSON ajouté |

Tests pgTAP prévus : `supabase/tests/120_defis.test.sql` (états, chevauchement, droits, journal), `130_soumission_defi.test.sql` (rattachement, refus, idempotence, campagne fermée, immuabilité) et `140_resultats_defi.test.sql` (exactitude, exclusion, non-régression du global). Les tests 080 (droits, `WHERE` obligatoire) et 090 (safeupdate) couvrent automatiquement les nouvelles fonctions.

## 7. Déploiement et rollback

1. **Préproduction uniquement** (`hute-staging`) pour chaque migration et chaque recette.
2. **Production** (`tracklist`) seulement après revue de la PR, sauvegarde vérifiée (`docs/procedures/restauration.md`) et **autorisation explicite du porteur**.
3. Ordre : migration de la base, puis Worker et SPA (même artefact). Chaque migration étant additive, le frontend précédent continue de fonctionner entre les deux étapes.
4. **Rollback applicatif** : redéployer la version précédente du Worker (`wrangler rollback`). La base peut rester en place, puisqu'elle est rétrocompatible.
5. **Rollback de base** : pas de `drop` à chaud. Si un défi pose problème, on le clôture ou on l'annule depuis l'admin. La suppression des objets (« contracter ») passe par une migration dédiée, après un déploiement complet.
6. Interdit : utiliser les scripts de restauration ou de nettoyage de production pour tester les défis.
