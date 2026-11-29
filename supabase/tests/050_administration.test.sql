-- Garde-fous et journal de l'administration (RG-CAT-04, RG-VAL-06, RG-MOD-02, architecture §6.1).
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into public.tracks (id, title, track_type) overriding system value values
  (3001, 'Titre déjà choisi', 'solo'), (3002, 'Titre jamais choisi', 'solo');
insert into public.guests (id, artist_name) overriding system value values (3001, 'Guest déjà choisi');
insert into public.playlists (public_code, nickname, track_ids, guest_ids, idempotency_key, notice_version)
values ('ADM1N00001', 'Fan admin', '{3001}', '{3001}', 'dddddddd-0000-4000-8000-000000000001', '1.0');

-- RG-CAT-04 : ce qui a été choisi se désactive, ne se supprime pas.
select throws_ok($$ delete from public.tracks where id = 3001 $$, 'P0001', 'HUTE_ITEM_REFERENCED', 'morceau déjà choisi : suppression refusée');
select throws_ok($$ delete from public.guests where id = 3001 $$, 'P0001', 'HUTE_ITEM_REFERENCED', 'guest déjà choisi : suppression refusée');
select lives_ok($$ update public.tracks set is_active = false where id = 3001 $$, 'morceau déjà choisi : désactivation acceptée');
select lives_ok($$ delete from public.tracks where id = 3002 $$, 'morceau jamais choisi : suppression acceptée');

-- RG-VAL-06 : une participation validée ne change pas, seul son statut peut changer.
select throws_ok(
  $$ update public.playlists set track_ids = '{3002}' where public_code = 'ADM1N00001' $$,
  'P0001', 'HUTE_PLAYLIST_IMMUTABLE', 'titres d''une participation non modifiables'
);
select throws_ok(
  $$ update public.playlists set nickname = 'Autre' where public_code = 'ADM1N00001' $$,
  'P0001', 'HUTE_PLAYLIST_IMMUTABLE', 'pseudo d''une participation non modifiable'
);

-- title_search et updated_at entretenus par trigger.
select is((select title_search from public.tracks where id = 3001), 'titre deja choisi', 'title_search : minuscules sans accents');
update public.tracks set title = 'Éclaté', updated_at = '2000-01-01' where id = 3001;
select is((select title_search from public.tracks where id = 3001), 'eclate', 'title_search mis à jour avec le titre (CA-02)');
select ok((select updated_at > now() - interval '1 minute' from public.tracks where id = 3001), 'updated_at mis à jour par trigger');

-- RG-MOD-02 : journal des écritures sur le catalogue, la campagne et les termes.
select is(
  (select details -> 'changes' -> 'title' from public.admin_actions
   where target_table = 'tracks' and target_id = '3001' and action = 'update' order by id desc limit 1),
  '["Titre déjà choisi", "Éclaté"]'::jsonb,
  'modification d''un morceau journalisée avec l''ancienne et la nouvelle valeur'
);
update public.campaign_settings set is_open = false;
select is(
  (select details ->> 'origin' from public.admin_actions where target_table = 'campaign_settings' order by id desc limit 1),
  'sql',
  'clôture de la campagne journalisée, origine SQL'
);
insert into public.blocked_terms (term, match_mode) values ('termejournal', 'word');
select ok(
  exists (select 1 from public.admin_actions where target_table = 'blocked_terms' and target_id = 'termejournal' and action = 'insert'),
  'ajout d''un terme interdit journalisé'
);

select * from finish();
rollback;
