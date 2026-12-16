-- DEF-36 : casting sans set-list compté. Écriture par le Worker seul (service_role), règles revérifiées
-- par la base, aucune donnée personnelle, guests additionnés dans la tribune. Données : ids 2501+.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into public.guests (id, artist_name, is_active) overriding system value
select 2500 + i, 'Guest casting ' || i, i <> 12 from generate_series(1, 12) as i;

update public.campaign_settings
set is_open = true, opens_at = null, closes_at = null, max_guests = 10;

-- Aucune donnée personnelle : la table ne garde que les guests, le statut et la clé.
select is(
  (select array_agg(column_name::text order by column_name) from information_schema.columns
   where table_schema = 'public' and table_name = 'castings'),
  array['created_at', 'guest_ids', 'id', 'idempotency_key', 'status'],
  'castings : ni pseudo ni autre donnée personnelle'
);

-- Écriture publique : jamais directement (ADR-005, ADR-007).
set local role anon;
select throws_ok(
  $$ select public.submit_casting('{2501}', 'dddddddd-0000-4000-8000-000000002500') $$,
  '42501', null, 'anon : submit_casting refusé (seul le Worker écrit)'
);
select throws_ok(
  $$ select count(*) from public.castings $$,
  '42501', null, 'anon : la table castings est illisible'
);
reset role;

set local role service_role;
select is(
  public.submit_casting('{2502,2501}', 'dddddddd-0000-4000-8000-000000002501') ->> 'created',
  'true', 'deux guests : casting compté'
);
select is(
  public.submit_casting('{2502,2501}', 'dddddddd-0000-4000-8000-000000002501') ->> 'created',
  'false', 'même clé : répétition, pas un second casting'
);
select throws_ok(
  $$ select public.submit_casting('{}', 'dddddddd-0000-4000-8000-000000002502') $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'aucun guest : refusé'
);
select throws_ok(
  $$ select public.submit_casting('{2501,2501}', 'dddddddd-0000-4000-8000-000000002503') $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'doublon : refusé'
);
select throws_ok(
  $$ select public.submit_casting(
       (select array_agg((2500 + i)::smallint order by i) from generate_series(1, 11) as i),
       'dddddddd-0000-4000-8000-000000002504') $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'au-delà de la limite de la campagne : refusé'
);
select throws_ok(
  $$ select public.submit_casting('{2501,2512}', 'dddddddd-0000-4000-8000-000000002505') $$,
  'P0001', 'HUTE_INACTIVE_ITEMS', 'guest désactivé : refusé'
);
select throws_ok(
  $$ select public.submit_casting(null, 'dddddddd-0000-4000-8000-000000002506') $$,
  'P0001', 'HUTE_GUESTS_INVALID', 'tableau absent : refusé'
);
reset role;

select is(
  (select guest_ids from public.castings where idempotency_key = 'dddddddd-0000-4000-8000-000000002501'),
  '{2502,2501}'::smallint[], 'ordre de choix conservé'
);

-- Campagne fermée : refusé, mais une répétition garde sa réponse.
update public.campaign_settings set is_open = false;
set local role service_role;
select throws_ok(
  $$ select public.submit_casting('{2501}', 'dddddddd-0000-4000-8000-000000002507') $$,
  'P0001', 'HUTE_CLOSED', 'campagne fermée : refusé'
);
reset role;
update public.campaign_settings set is_open = true;

-- Tribune : 10 castings de plus pour passer le seuil, puis l'instantané.
insert into public.castings (guest_ids, idempotency_key)
select '{2503}', ('dddddddd-0000-4000-8000-0000000026' || lpad(i::text, 2, '0'))::uuid
from generate_series(1, 10) as i;
select private.build_stats_snapshot();

select is(
  (select (payload -> 'totals' ->> 'castings')::integer from public.stats_snapshot where id = 1),
  (select count(*)::integer from public.castings where status = 'valid'),
  'totals.castings : castings valides'
);
select is(
  (select (e ->> 'selections')::integer
   from public.stats_snapshot s, jsonb_array_elements(s.payload -> 'guests') as e
   where s.id = 1 and (e ->> 'guestId')::integer = 2503),
  10, 'top guests : un guest choisi seulement en casting y figure, avec ses 10 choix'
);

-- Guest désactivé (sans portrait autorisé) : retiré du top public, ses choix restent comptés.
update public.guests set is_active = false where id = 2503;
select private.build_stats_snapshot();
select is(
  (select count(*)::integer
   from public.stats_snapshot s, jsonb_array_elements(s.payload -> 'guests') as e
   where s.id = 1 and (e ->> 'guestId')::integer = 2503),
  0, 'top guests : un guest désactivé n''est plus affiché'
);
select is(
  (select (payload -> 'totals' ->> 'castings')::integer from public.stats_snapshot where id = 1),
  (select count(*)::integer from public.castings where status = 'valid'),
  'guest désactivé : les castings qui le citent restent comptés'
);

select * from finish();
rollback;
