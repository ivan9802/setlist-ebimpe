-- Statistiques, modération et lectures publiques (ADR-004, RG-RES-01 à 05, RG-MOD-01 à 03,
-- RG-PUB-01 et 02, RG-PAR-03, CA-16, CA-17).
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

delete from public.playlists;
delete from public.track_stats;
delete from public.guest_stats;

insert into public.projects (id, name, project_type) overriding system value values (2001, 'Projet stats', 'album');
insert into public.tracks (id, project_id, title, track_type, featured_artists) overriding system value values
  (2001, 2001, 'Alpha', 'solo', null),
  (2002, 2001, 'Beta', 'collaboration', 'Artiste invité'),
  (2003, null, 'Écho', 'freestyle', null),
  (2004, 2001, 'Fox', 'solo', null);
insert into public.guests (id, artist_name) overriding system value values (2001, 'Guest stats 1'), (2002, 'Guest stats 2');

create function pg_temp.add(p_tracks smallint[], p_guests smallint[] default '{}', p_status text default 'valid')
returns void language sql as $$
  insert into public.playlists (public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version,
                                status, excluded_reason, excluded_at)
  values (private.gen_public_code(), 'Fan stats', p_tracks, p_guests, extensions.gen_random_uuid(), '1.0',
          p_status, case when p_status = 'excluded' then 'other' end, case when p_status = 'excluded' then now() end)
$$;

-- Sous 10 participations : seuls les totaux (RG-RES-04).
select pg_temp.add('{2001,2002}', '{2001}');
select pg_temp.add('{2002,2001}', '{2001}');
select pg_temp.add('{2002,2001}', '{2001}');
select pg_temp.add('{2001}', '{}', 'excluded');
select private.refresh_stats();

select is(
  public.get_stats() -> 'totals',
  '{"participations": 3, "trackSelections": 6, "castings": 0}'::jsonb,
  'totaux : participations valides seulement (RG-RES-01)'
);
select ok(
  public.get_stats() -> 'topTracks' = 'null'::jsonb and public.get_stats() -> 'guests' = 'null'::jsonb,
  'sous 10 participations : classements masqués (RG-RES-04)'
);
select is(
  (select count(*)::int from public.playlists where counted),
  3,
  'les participations valides sont marquées comptées, pas l''exclue'
);

-- 12 participations : 4 × [Alpha, Beta], 6 × [Beta, Alpha], [Fox, Écho], [Écho, Fox].
select pg_temp.add('{2001,2002}');
select pg_temp.add('{2001,2002}');
select pg_temp.add('{2001,2002}');
select pg_temp.add('{2002,2001}', '{2002}');
select pg_temp.add('{2002,2001}');
select pg_temp.add('{2002,2001}');
select pg_temp.add('{2002,2001}');
select pg_temp.add('{2004,2003}');
select pg_temp.add('{2003,2004}');
select private.refresh_stats();

select is((public.get_stats() -> 'totals' ->> 'participations')::int, 12, 'passage incrémental : 12 participations');
select is((public.get_stats() -> 'totals' ->> 'trackSelections')::int, 24, 'passage incrémental : 24 sélections');
select is(
  public.get_stats() -> 'topTracks',
  '[{"trackId": 2002, "title": "Beta", "selections": 10, "firstPositions": 6},
    {"trackId": 2001, "title": "Alpha", "selections": 10, "firstPositions": 4},
    {"trackId": 2003, "title": "Écho", "selections": 2, "firstPositions": 1},
    {"trackId": 2004, "title": "Fox", "selections": 2, "firstPositions": 1}]'::jsonb,
  'top titres : égalité départagée par les premières positions, puis l''ordre alphabétique sans accents (RG-RES-05)'
);
select is(
  public.get_stats() -> 'topOpeners',
  '[{"trackId": 2002, "title": "Beta", "firstPositions": 6},
    {"trackId": 2001, "title": "Alpha", "firstPositions": 4},
    {"trackId": 2003, "title": "Écho", "firstPositions": 1},
    {"trackId": 2004, "title": "Fox", "firstPositions": 1}]'::jsonb,
  'titres d''ouverture : premières positions seulement'
);
select is(
  public.get_stats() -> 'guests',
  '[{"guestId": 2001, "name": "Guest stats 1", "selections": 3, "percent": 25.0},
    {"guestId": 2002, "name": "Guest stats 2", "selections": 1, "percent": 8.3}]'::jsonb,
  'guests : sélections et pourcentage du total des participations (RG-RES-02)'
);
select is(public.get_stats() -> 'byProject', 'null'::jsonb, 'sous 50 participations : classement par projet masqué');

-- CA-16 : un recalcul complet donne exactement les mêmes chiffres que les passages incrémentaux.
create temp table incremental as select public.get_stats() - 'computedAt' as payload;
select private.refresh_stats_full();
select is(public.get_stats() - 'computedAt', (select payload from incremental), 'recalcul complet identique aux passages incrémentaux (CA-16)');

-- 50 participations : le classement par projet apparaît, « Hors projet » compris.
select pg_temp.add('{2003}') from generate_series(1, 38);
select private.refresh_stats();
select is(
  public.get_stats() -> 'byProject',
  '[{"projectId": null, "name": "Hors projet", "selections": 40},
    {"projectId": 2001, "name": "Projet stats", "selections": 22}]'::jsonb,
  'à 50 participations : classement par projet, morceaux sans projet dans « Hors projet » (RG-CAT-02)'
);
select cmp_ok(
  (select count(*)::int from jsonb_array_elements(public.get_stats() -> 'topTracks')), '<=', 10,
  'top titres limité à 10'
);

-- ---------------------------------------------------------------------------------------------
-- Modération (connexion SQL directe de l'admin)
-- ---------------------------------------------------------------------------------------------
select pg_temp.add('{2004}', '{2002}');
select private.refresh_stats();
create temp table target as
  select public_code::text as code from public.playlists where track_ids = '{2004}' and status = 'valid' limit 1;

select isnt(public.get_public_playlist((select code from target)), null, 'avant exclusion : page publique disponible');
select throws_ok(
  format($$ select public.admin_set_playlist_status(%L, 'excluded', null, null) $$, (select code from target)),
  'P0001', 'HUTE_REASON_INVALID', 'exclusion sans motif refusée (RG-MOD-01)'
);
select is(
  public.admin_set_playlist_status((select code from target), 'excluded', 'insulting', '  Pseudo visé  ') ->> 'status',
  'excluded',
  'exclusion avec motif acceptée'
);
select is(public.get_public_playlist((select code from target)), null, 'après exclusion : page publique introuvable (CA-17, RG-PUB-02)');
select is((public.get_stats() -> 'totals' ->> 'participations')::int, 50, 'après exclusion : plus comptée, recalcul immédiat (RG-MOD-03)');
select results_eq(
  format($$ select excluded_reason, excluded_comment, excluded_at is not null, counted
            from public.playlists where public_code = %L $$, (select code from target)),
  $$ values ('insulting'::text, 'Pseudo visé'::text, true, false) $$,
  'motif, commentaire nettoyé et date enregistrés ; plus comptée'
);
select is(
  (select details ->> 'reason' from public.admin_actions where action = 'playlist_exclude' and target_id = (select code from target)),
  'insulting',
  'exclusion inscrite au journal (RG-MOD-02)'
);
select is(
  public.admin_set_playlist_status((select code from target), 'valid') ->> 'status',
  'valid',
  'rétablissement accepté'
);
select is((public.get_stats() -> 'totals' ->> 'participations')::int, 51, 'après rétablissement : comptée à nouveau');
select throws_ok(
  $$ select public.admin_set_playlist_status('ZZZZZZZZZZ', 'excluded', 'other') $$,
  'P0001', 'HUTE_NOT_FOUND', 'code inconnu : refusé'
);

-- ---------------------------------------------------------------------------------------------
-- Lectures publiques
-- ---------------------------------------------------------------------------------------------
select pg_temp.add('{2002,2003}', '{2002,2001}');
create temp table pub as
  select public_code::text as code from public.playlists where track_ids = '{2002,2003}' limit 1;
select is(
  public.get_public_playlist((select code from pub)) - 'createdAt',
  '{"nickname": "Fan stats",
    "tracks": [{"position": 1, "title": "Beta", "projectName": "Projet stats", "featuredArtists": "Artiste invité"},
               {"position": 2, "title": "Écho", "projectName": null, "featuredArtists": null}],
    "guests": [{"name": "Guest stats 2"}, {"name": "Guest stats 1"}],
    "challenge": null}'::jsonb,
  'page publique : pseudo, titres ordonnés, guests dans l''ordre choisi, défi (null), rien d''autre (RG-PUB-01)'
);
update public.tracks set is_active = false where id = 2003;
select is(
  public.get_public_playlist((select code from pub)) -> 'tracks' -> 1 ->> 'title',
  'Écho',
  'un titre désactivé depuis reste affiché sur la page publique (RG-CAT-04)'
);
select is(public.get_public_playlist('pas-un-code'), null, 'code mal formé : null');
select is(public.get_public_playlist('0000000000'), null, 'code inconnu : null');

-- Catalogue public : éléments actifs, champs publics.
select ok(
  not exists (select 1 from jsonb_array_elements(public.get_catalog() -> 'tracks') t where (t ->> 'id')::int = 2003),
  'get_catalog : titre inactif absent (RG-CAT-01)'
);
update public.projects set is_active = false where id = 2001;
select ok(
  not exists (select 1 from jsonb_array_elements(public.get_catalog() -> 'tracks') t where (t ->> 'id')::int in (2001, 2002, 2004)),
  'get_catalog : titres d''un projet inactif absents'
);
select set_eq(
  $$ select jsonb_object_keys(public.get_catalog() -> 'tracks' -> 0) $$,
  array['id', 'projectId', 'title', 'type', 'featuredArtists', 'year', 'durationS', 'coverUrl'],
  'get_catalog : un titre n''expose que ses champs publics'
);

-- Partages (RG-PAR-03).
select public.increment_share('whatsapp');
select public.increment_share('canal-inconnu');
select is((select count from public.share_counters where channel = 'whatsapp'), 1::bigint, 'partage WhatsApp compté');
select is((select count(*)::int from public.share_counters), 4, 'canal inconnu ignoré en silence');

select * from finish();
rollback;
