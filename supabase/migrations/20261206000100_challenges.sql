-- Défis quotidiens, sprint 1 : table, rattachement des participations, état calculé (ADR-010,
-- docs/architecture/contrats-defis.md §2). Migration additive : le frontend en place continue de
-- fonctionner (§5.7.3), submit_playlist ne change pas avant le sprint 2.

-- ---------------------------------------------------------------------------------------------
-- Table des défis
-- ---------------------------------------------------------------------------------------------

-- État stocké : draft, scheduled ou cancelled. « Actif » et « terminé » se déduisent de l'heure
-- (private.challenge_status) : aucune tâche planifiée ne fait passer un défi d'un état à l'autre.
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
  -- Jamais deux défis publiés sur le même instant, donc jamais deux défis actifs. Bornes [début, fin).
  constraint challenges_no_overlap
    exclude using gist (tstzrange(starts_at, ends_at) with &&) where (state = 'scheduled')
);

create index challenges_starts_at_idx on public.challenges (starts_at) where state = 'scheduled';

create trigger challenges_touch before update on public.challenges
  for each row execute function private.touch_updated_at();

-- RG-MOD-02 : chaque écriture est journalisée dans admin_actions, depuis l'API comme depuis la
-- console SQL. Les procédures admin_*_challenge s'appuient sur ce journal (pas de double ligne).
create trigger challenges_audit after insert or update or delete on public.challenges
  for each row execute function private.audit_row();

alter table public.challenges enable row level security;
revoke all on public.challenges from anon, authenticated, service_role;
grant select on public.challenges to authenticated;
create policy challenges_admin_select on public.challenges
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------------------------
-- Rattachement des participations (nullable : les participations existantes n'ont pas de défi)
-- ---------------------------------------------------------------------------------------------

alter table public.playlists
  add column challenge_id smallint references public.challenges (id) on delete restrict;

create index playlists_challenge_idx on public.playlists (challenge_id, status)
  where challenge_id is not null;

-- RG-VAL-06 : une participation validée ne change jamais, seul son statut peut changer.
-- challenge_id rejoint la liste : une participation ne change pas de défi.
create or replace function private.playlists_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.public_code, new.nickname, new.track_ids, new.guest_ids, new.idempotency_key,
      new.notice_version, new.compose_duration_s, new.created_at, new.challenge_id)
     is distinct from
     (old.public_code, old.nickname, old.track_ids, old.guest_ids, old.idempotency_key,
      old.notice_version, old.compose_duration_s, old.created_at, old.challenge_id) then
    raise exception 'HUTE_PLAYLIST_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- État calculé (même règle que challengeStatusAt, shared/challenges.ts)
-- ---------------------------------------------------------------------------------------------

-- Début inclus, fin exclue. Stable : now() est l'heure de début de la transaction.
create or replace function private.challenge_status(p_challenge public.challenges)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_challenge.state <> 'scheduled' then p_challenge.state
    when now() < p_challenge.starts_at then 'scheduled'
    when now() < p_challenge.ends_at then 'active'
    else 'completed'
  end
$$;

-- Le défi actif à cet instant, ou null. La contrainte d'exclusion garantit qu'il y en a au plus un.
create or replace function private.active_challenge_id()
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.challenges c
  where c.state = 'scheduled' and c.starts_at <= now() and now() < c.ends_at
$$;

revoke all on function private.challenge_status(public.challenges) from public;
revoke all on function private.active_challenge_id() from public;
