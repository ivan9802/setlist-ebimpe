-- DEF-34 : portraits des guests sur les images partagées des défis, seulement s'ils sont validés
-- par l'admin. On garde la source du visuel et la date de validation (UC-14 : « visuel autorisé »).
-- Un portrait remplacé ou retiré perd sa validation, sauf si la même écriture la redonne.
-- Étendre seulement : colonnes facultatives, get_catalog gagne un champ (l'ancien client l'ignore).

alter table public.guests
  add column image_source text
    constraint guests_image_source_length check (char_length(image_source) between 1 and 300),
  add column image_validated_at timestamptz,
  add constraint guests_image_validated_needs_image
    check (image_validated_at is null or image_url is not null);

comment on column public.guests.image_source is
  'Origine du portrait et autorisation (DEF-34), par exemple « Photo officielle, accord du label le 12/12 ».';
comment on column public.guests.image_validated_at is
  'Validation par l''admin pour les images partagées (DEF-34) ; null : monogramme sur les PNG.';

create or replace function private.guests_reset_image_validation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.image_url is distinct from old.image_url
     and new.image_validated_at is not distinct from old.image_validated_at then
    new.image_validated_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.guests_reset_image_validation() from public;

create trigger guests_image_validation before update on public.guests
  for each row execute function private.guests_reset_image_validation();

create or replace function public.get_catalog()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'campaign', (
      select jsonb_build_object(
        'name', c.campaign_name,
        'eventLabel', c.event_label,
        'isOpen', private.campaign_is_open(c),
        'closesAt', c.closes_at,
        'maxTracks', c.max_tracks,
        'maxGuests', c.max_guests,
        'noticeVersion', c.notice_version
      )
      from public.campaign_settings c
      where c.id = 1
    ),
    'projects', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'type', p.project_type,
          'year', p.release_year,
          'coverUrl', p.cover_url
        )
        order by p.display_order nulls last, p.id
      )
      from public.projects p
      where p.is_active
    ), '[]'::jsonb),
    'tracks', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'projectId', t.project_id,
          'title', t.title,
          'type', t.track_type,
          'featuredArtists', t.featured_artists,
          'year', t.release_year,
          'durationS', t.duration_seconds,
          'coverUrl', t.cover_url
        )
        order by t.display_order nulls last, t.id
      )
      from public.tracks t
      left join public.projects p on p.id = t.project_id
      where t.is_active and (t.project_id is null or p.is_active)
    ), '[]'::jsonb),
    'guests', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', g.id,
          'name', g.artist_name,
          'category', g.category,
          'description', g.description,
          'imageUrl', g.image_url,
          -- DEF-34 : portrait validé par l'admin, seul autorisé sur les images partagées.
          'imageShareable', g.image_validated_at is not null
        )
        order by g.display_order nulls last, g.id
      )
      from public.guests g
      where g.is_active
    ), '[]'::jsonb)
  )
$$;
