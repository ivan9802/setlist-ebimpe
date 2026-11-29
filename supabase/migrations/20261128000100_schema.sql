-- Sprint 1, 0001 : tables métier (architecture §6.2, ADR-002 et ADR-003).
-- RLS est activée sur toutes les tables ; les politiques arrivent avec 0004_admin. Les droits que
-- Supabase accorde par défaut à anon et authenticated sur le schéma public sont retirés ici : anon
-- n'a accès à aucune table (ADR-002), il ne passe que par les quatre fonctions publiques.

create extension if not exists pgcrypto with schema extensions;

-- unaccent n'est pas IMMUTABLE ; cette enveloppe l'est, en fixant le dictionnaire.
create or replace function private.immutable_unaccent(p_value text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, p_value)
$$;

-- updated_at maintenu par trigger sur toutes les tables qui l'ont (§6.1).
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------------------------

create table public.projects (
  id smallint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 120),
  project_type text not null check (project_type in ('album', 'ep', 'single', 'autre')),
  release_year smallint check (release_year between 1990 and 2100),
  cover_url text check (cover_url ~ '^https://'),
  is_active boolean not null default true,
  display_order integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tracks (
  id smallint generated always as identity primary key,
  project_id smallint references public.projects (id) on delete restrict,
  title text not null check (char_length(title) between 1 and 120),
  -- Rempli par trigger (et non GENERATED) : une colonne générée vérifierait les droits sur la
  -- fonction de normalisation au moment de l'écriture par l'admin via l'API.
  title_search text not null default '',
  track_type text not null check (track_type in ('solo', 'collaboration', 'freestyle', 'autre')),
  featured_artists text check (char_length(featured_artists) <= 160),
  release_year smallint check (release_year between 1990 and 2100),
  duration_seconds integer check (duration_seconds > 0),
  cover_url text check (cover_url ~ '^https://'),
  is_active boolean not null default true,
  display_order integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tracks_active_project_order_idx on public.tracks (is_active, project_id, display_order);

create table public.guests (
  id smallint generated always as identity primary key,
  artist_name text not null check (char_length(artist_name) between 1 and 80),
  category text check (char_length(category) <= 40),
  description text check (char_length(description) <= 200),
  image_url text check (image_url ~ '^https://'),
  reference_url text check (reference_url ~ '^https://'),
  is_active boolean not null default true,
  display_order integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.tracks_set_title_search()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.title_search := lower(private.immutable_unaccent(new.title));
  return new;
end;
$$;

create trigger tracks_title_search
  before insert or update of title on public.tracks
  for each row execute function private.tracks_set_title_search();

create trigger projects_touch before update on public.projects
  for each row execute function private.touch_updated_at();
create trigger tracks_touch before update on public.tracks
  for each row execute function private.touch_updated_at();
create trigger guests_touch before update on public.guests
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Campagne (une seule ligne, RG-CAM-04)
-- ---------------------------------------------------------------------------------------------

create table public.campaign_settings (
  id smallint primary key default 1 check (id = 1),
  campaign_name text not null check (char_length(campaign_name) between 1 and 120),
  event_label text not null check (char_length(event_label) between 1 and 120),
  event_date date,
  is_open boolean not null default false,
  opens_at timestamptz,
  closes_at timestamptz,
  max_tracks smallint not null default 20 check (max_tracks between 1 and 20),
  max_guests smallint not null default 5 check (max_guests between 0 and 5),
  notice_version text not null check (notice_version ~ '^\d{1,3}(\.\d{1,3}){0,2}$'),
  updated_at timestamptz not null default now(),
  check (closes_at is null or opens_at is null or closes_at > opens_at)
);

create trigger campaign_settings_touch before update on public.campaign_settings
  for each row execute function private.touch_updated_at();

-- Campagne fermée par défaut : l'admin renseigne le libellé, les dates et l'ouvre (RG-CAM-03).
insert into public.campaign_settings (campaign_name, event_label, notice_version)
values ('HIMRA ULTRA TRACKLIST EXPERIENCE', 'HIMRA ULTRA', '1.0');

-- ---------------------------------------------------------------------------------------------
-- Participations (ADR-003 : une ligne, tableaux d'identifiants)
-- ---------------------------------------------------------------------------------------------

create table public.playlists (
  id bigint generated always as identity primary key,
  public_code char(10) not null unique check (public_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$'),
  nickname varchar(24) not null check (char_length(nickname) between 2 and 24),
  track_ids smallint[] not null check (cardinality(track_ids) between 1 and 20),
  guest_ids smallint[] not null default '{}' check (cardinality(guest_ids) <= 5),
  idempotency_key uuid not null unique,
  notice_version text not null,
  compose_duration_s smallint check (compose_duration_s between 0 and 3600),
  status text not null default 'valid' check (status in ('valid', 'excluded')),
  excluded_reason text check (
    excluded_reason in ('insulting', 'impersonation', 'automated', 'author_request', 'other')
  ),
  excluded_comment text check (char_length(excluded_comment) <= 500),
  excluded_at timestamptz,
  counted boolean not null default false,
  created_at timestamptz not null default now(),
  check ((status = 'excluded') = (excluded_reason is not null and excluded_at is not null))
);

create index playlists_created_at_idx on public.playlists (created_at);
create index playlists_to_count_idx on public.playlists (id) where counted = false and status = 'valid';
create index playlists_nickname_lower_idx on public.playlists (lower(nickname));

-- ---------------------------------------------------------------------------------------------
-- Statistiques (ADR-004)
-- ---------------------------------------------------------------------------------------------

create table public.track_stats (
  track_id smallint primary key references public.tracks (id) on delete cascade,
  selections integer not null default 0,
  first_positions integer not null default 0
);

create table public.guest_stats (
  guest_id smallint primary key references public.guests (id) on delete cascade,
  selections integer not null default 0
);

create table public.stats_snapshot (
  id smallint primary key default 1 check (id = 1),
  payload jsonb not null,
  computed_at timestamptz not null
);

create table public.share_counters (
  channel text primary key check (channel in ('whatsapp', 'native', 'download', 'copy')),
  count bigint not null default 0
);

insert into public.share_counters (channel) values ('whatsapp'), ('native'), ('download'), ('copy');

-- ---------------------------------------------------------------------------------------------
-- Administration
-- ---------------------------------------------------------------------------------------------

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.blocked_terms (
  term text primary key check (char_length(term) between 1 and 60),
  match_mode text not null check (match_mode in ('word', 'substring')),
  category text check (char_length(category) <= 40),
  -- Forme comprimée (docs/moderation/termes-interdits.md §1.1), remplie par trigger (0002).
  term_squashed text not null default '',
  created_at timestamptz not null default now()
);

create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid,
  action text not null,
  target_table text not null,
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

create index admin_actions_created_at_idx on public.admin_actions (created_at);

-- ---------------------------------------------------------------------------------------------
-- RLS partout, aucun droit pour anon (ADR-002). authenticated garde des droits de table que les
-- politiques de 0004 restreignent à l'admin.
-- ---------------------------------------------------------------------------------------------

alter table public.projects enable row level security;
alter table public.tracks enable row level security;
alter table public.guests enable row level security;
alter table public.campaign_settings enable row level security;
alter table public.playlists enable row level security;
alter table public.track_stats enable row level security;
alter table public.guest_stats enable row level security;
alter table public.stats_snapshot enable row level security;
alter table public.share_counters enable row level security;
alter table public.admin_users enable row level security;
alter table public.blocked_terms enable row level security;
alter table public.admin_actions enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select, insert, update, delete on public.projects, public.tracks, public.guests to authenticated;
grant usage on sequence public.projects_id_seq, public.tracks_id_seq, public.guests_id_seq
  to authenticated;
grant select, update on public.campaign_settings to authenticated;
grant select on public.playlists to authenticated;
grant select on public.track_stats, public.guest_stats, public.stats_snapshot, public.share_counters
  to authenticated;
grant select, insert, delete on public.blocked_terms to authenticated;
grant select on public.admin_actions, public.admin_users to authenticated;
