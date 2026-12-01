-- Sprint 1, 0002 : pseudonyme et termes interdits (RG-PSE-02 à 07, ADR-006,
-- docs/moderation/termes-interdits.md). Tout vit dans private : rien n'est appelable par l'API.

-- RG-PSE-02 : NFC, apostrophes typographiques ramenées à l'apostrophe droite, espaces de début et
-- de fin retirés, espaces multiples réduits. Miroir de shared/nickname.ts (normalizeNickname).
create or replace function private.normalize_nickname(p_raw text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    regexp_replace(
      translate(normalize(coalesce(p_raw, ''), nfc), E'‘’ʼ', $q$'''$q$),
      '^[[:space:]  -​  　﻿]+|[[:space:]  -​  　﻿]+$',
      '',
      'g'
    ),
    '[[:space:]  -​  　﻿]+',
    ' ',
    'g'
  )
$$;

-- Première règle de format enfreinte (clé de message de shared/nickname.ts), ou null.
-- Le pseudo reçu doit déjà être normalisé.
create or replace function private.nickname_issue(p_nickname text)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  v_lower text := lower(p_nickname);
begin
  if p_nickname is null or p_nickname = '' then
    return 'required';
  end if;
  if char_length(p_nickname) > 24 then
    return 'too_long';
  end if;
  if char_length(p_nickname) < 2 then
    return 'too_short';
  end if;
  if p_nickname !~ '^[[:alpha:][:digit:] _.''-]+$' then
    return 'charset';
  end if;
  if p_nickname !~ '[[:alpha:][:digit:]]' then
    return 'no_alnum';
  end if;
  if char_length(regexp_replace(p_nickname, '[^[:digit:]]', '', 'g')) >= 8 then
    return 'phone';
  end if;
  if v_lower ~ 'www|http|\.(com|ci|net|org|fr)$' then
    return 'link';
  end if;
  if v_lower ~ 'gmail|yahoo|hotmail|outlook|icloud' then
    return 'email';
  end if;
  return null;
end;
$$;

-- Forme comprimée (termes-interdits.md §1.1) : minuscules sans accents, chiffres et symboles de
-- camouflage remplacés, en mode substring tout ce qui n'est ni lettre ni chiffre retiré, puis
-- répétitions de 3 lettres ou plus réduites à 2.
create or replace function private.squash_text(p_value text, p_strip boolean)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  v text := translate(lower(private.immutable_unaccent(coalesce(p_value, ''))), '01345789@$!', 'oieastbgasi');
begin
  if p_strip then
    v := regexp_replace(v, '[^[:alnum:]]', '', 'g');
  end if;
  return regexp_replace(v, '(.)\1\1+', '\1\1', 'g');
end;
$$;

create or replace function private.blocked_terms_set_squashed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.term_squashed := private.squash_text(new.term, new.match_mode = 'substring');
  if new.term_squashed = '' then
    raise exception 'HUTE_TERM_EMPTY' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger blocked_terms_squashed
  before insert or update of term, match_mode on public.blocked_terms
  for each row execute function private.blocked_terms_set_squashed();

-- RG-PSE-05 : vrai si le pseudo (normalisé) contient un terme interdit.
-- word : un mot du pseudo, comprimé, est exactement le terme ; substring : le pseudo comprimé
-- entier contient le terme.
create or replace function private.nickname_is_blocked(p_nickname text)
returns boolean
language sql
stable
set search_path = ''
as $$
  with words as (
    select private.squash_text(w, false) as word
    from regexp_split_to_table(p_nickname, $re$[ _.'-]+$re$) as w
    where w <> ''
  )
  select exists (
    select 1
    from public.blocked_terms b
    where (b.match_mode = 'substring'
           and strpos(private.squash_text(p_nickname, true), b.term_squashed) > 0)
       or (b.match_mode = 'word'
           and b.term_squashed in (select word from words))
  )
$$;

revoke all on function private.normalize_nickname(text) from public;
revoke all on function private.nickname_issue(text) from public;
revoke all on function private.squash_text(text, boolean) from public;
revoke all on function private.nickname_is_blocked(text) from public;

-- Jeu initial, généré depuis docs/moderation/termes-interdits.md §2 (version 1.0). Le porteur le
-- complète depuis l'admin ; la table fait foi en production.
insert into public.blocked_terms (term, match_mode, category) values
  ('connard', 'substring', 'injure'),
  ('connasse', 'substring', 'injure'),
  ('con', 'word', 'injure'),
  ('conne', 'word', 'injure'),
  ('salope', 'substring', 'injure'),
  ('salaud', 'substring', 'injure'),
  ('pute', 'word', 'injure'),
  ('putain', 'substring', 'injure'),
  ('pétasse', 'substring', 'injure'),
  ('enculé', 'substring', 'injure'),
  ('enculer', 'substring', 'injure'),
  ('enfoiré', 'substring', 'injure'),
  ('bâtard', 'substring', 'injure'),
  ('fdp', 'word', 'injure'),
  ('fils de pute', 'substring', 'injure'),
  ('ntm', 'word', 'injure'),
  ('nique', 'word', 'injure'),
  ('niquer', 'word', 'injure'),
  ('nique ta mère', 'substring', 'injure'),
  ('ta mère la', 'substring', 'injure'),
  ('ta gueule', 'substring', 'injure'),
  ('tg', 'word', 'injure'),
  ('ferme ta gueule', 'substring', 'injure'),
  ('merde', 'word', 'injure'),
  ('chienne', 'substring', 'injure'),
  ('bite', 'word', 'injure'),
  ('couille', 'substring', 'injure'),
  ('couilles', 'substring', 'injure'),
  ('chatte', 'word', 'injure'),
  ('cul', 'word', 'injure'),
  ('branleur', 'substring', 'injure'),
  ('branleuse', 'substring', 'injure'),
  ('abruti', 'substring', 'injure'),
  ('débile', 'word', 'injure'),
  ('crétin', 'substring', 'injure'),
  ('bouffon', 'substring', 'injure'),
  ('clochard', 'word', 'injure'),
  ('sale race', 'substring', 'injure'),
  ('djandjou', 'substring', 'injure_locale'),
  ('bangala', 'substring', 'injure_locale'),
  ('ta maman', 'substring', 'injure_locale'),
  ('fuck', 'substring', 'injure_en'),
  ('fucker', 'substring', 'injure_en'),
  ('motherfucker', 'substring', 'injure_en'),
  ('shit', 'word', 'injure_en'),
  ('bitch', 'substring', 'injure_en'),
  ('asshole', 'substring', 'injure_en'),
  ('bastard', 'substring', 'injure_en'),
  ('whore', 'substring', 'injure_en'),
  ('slut', 'word', 'injure_en'),
  ('cunt', 'word', 'injure_en'),
  ('dick', 'word', 'injure_en'),
  ('pussy', 'word', 'injure_en'),
  ('nègre', 'substring', 'haine'),
  ('négro', 'word', 'haine'),
  ('nigga', 'substring', 'haine'),
  ('nigger', 'substring', 'haine'),
  ('bougnoule', 'substring', 'haine'),
  ('sale noir', 'substring', 'haine'),
  ('sale blanc', 'substring', 'haine'),
  ('sale arabe', 'substring', 'haine'),
  ('macaque', 'substring', 'haine'),
  ('singe', 'word', 'haine'),
  ('bamboula', 'substring', 'haine'),
  ('pédé', 'word', 'haine'),
  ('pd', 'word', 'haine'),
  ('tapette', 'substring', 'haine'),
  ('tarlouze', 'substring', 'haine'),
  ('gouine', 'substring', 'haine'),
  ('faggot', 'substring', 'haine'),
  ('nazi', 'word', 'haine'),
  ('hitler', 'substring', 'haine'),
  ('heil', 'word', 'haine'),
  ('kkk', 'word', 'haine'),
  ('terroriste', 'substring', 'haine'),
  ('porn', 'substring', 'sexuel'),
  ('porno', 'substring', 'sexuel'),
  ('sexe', 'word', 'sexuel'),
  ('sex', 'word', 'sexuel'),
  ('xxx', 'word', 'sexuel'),
  ('pédophile', 'substring', 'sexuel'),
  ('pedo', 'word', 'sexuel'),
  ('viol', 'word', 'sexuel'),
  ('violeur', 'substring', 'sexuel'),
  ('officiel', 'substring', 'usurpation'),
  ('officielle', 'substring', 'usurpation'),
  ('official', 'substring', 'usurpation'),
  ('vrai himra', 'substring', 'usurpation'),
  ('real himra', 'substring', 'usurpation'),
  ('himra officiel', 'substring', 'usurpation'),
  ('the real', 'substring', 'usurpation'),
  ('admin', 'word', 'usurpation'),
  ('administrateur', 'substring', 'usurpation'),
  ('moderateur', 'substring', 'usurpation'),
  ('modérateur', 'substring', 'usurpation'),
  ('moderator', 'substring', 'usurpation'),
  ('staff', 'word', 'usurpation'),
  ('support', 'word', 'usurpation'),
  ('organisateur', 'substring', 'usurpation'),
  ('organisation', 'substring', 'usurpation'),
  ('management', 'substring', 'usurpation'),
  ('manager', 'word', 'usurpation'),
  ('label', 'word', 'usurpation'),
  ('certifié', 'substring', 'usurpation'),
  ('verified', 'substring', 'usurpation');
