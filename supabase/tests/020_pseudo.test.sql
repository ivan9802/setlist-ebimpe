-- Pseudonyme : normalisation, format et termes interdits (RG-PSE-02 à 07, ADR-006,
-- docs/moderation/termes-interdits.md §1.2, §3 et §5).
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

-- Normalisation (miroir de shared/nickname.ts).
select is(private.normalize_nickname('  Ultra   225  '), 'Ultra 225', 'espaces de bord retirés, espaces multiples réduits');
select is(private.normalize_nickname(E'N’Cho'), 'N''Cho', 'apostrophe typographique ramenée à l''apostrophe droite');
select is(private.normalize_nickname(E'Ultra Fan'), 'Ultra Fan', 'espace insécable traitée comme une espace');
select is(private.normalize_nickname(E'élève'), E'élève', 'normalisation NFC');

-- Format (RG-PSE-02, 03, 07).
select is(private.nickname_issue(''), 'required', 'pseudo vide');
select is(private.nickname_issue('A'), 'too_short', '1 caractère : trop court (CA-08)');
select is(private.nickname_issue(repeat('a', 25)), 'too_long', '25 caractères : trop long (CA-08)');
select is(private.nickname_issue(repeat('é', 24)), null, '24 caractères accentués : accepté');
select is(private.nickname_issue('Fan@225'), 'charset', 'arobase refusée');
select is(private.nickname_issue('Fan<script>'), 'charset', 'chevrons refusés');
select is(private.nickname_issue('...'), 'no_alnum', 'sans lettre ni chiffre');
select is(private.nickname_issue('Tel 07 07 07 07'), 'phone', '8 chiffres séparés : numéro de téléphone');
select is(private.nickname_issue('Fan2007'), null, '4 chiffres : accepté');
select is(private.nickname_issue('www.monsite'), 'link', 'www : lien');
select is(private.nickname_issue('Kouassi.ci'), 'link', 'fin en .ci : lien');
select is(private.nickname_issue('fan.gmail'), 'email', 'nom de messagerie');
select is(private.nickname_issue('Éléonore N''Cho'), null, 'accents, espace et apostrophe : acceptés');
select is(private.nickname_issue('Ultra_225-fan.ci2'), null, 'tiret, point et soulignement : acceptés');

-- Forme comprimée (§1.1).
select is(private.squash_text('C0nn4rd', true), 'connard', 'substitutions de chiffres');
select is(private.squash_text('c.o.n.n.a.r.d', true), 'connard', 'séparateurs retirés en mode substring');
select is(private.squash_text('connnnard', true), 'connard', 'répétitions réduites à 2');
select is(private.squash_text('kkk', false), 'kk', 'kkk réduit à kk, pas à k');
select is(private.squash_text('Pétasse', false), 'petasse', 'minuscules et sans accents');
select is(private.squash_text('$@l0p3!', true), 'salopei', 'symboles $, @, ! remplacés');

-- Exemples du §1.2.
select ok(not private.nickname_is_blocked('Confiance_225'), 'Confiance_225 accepté (con en mode word)');
select ok(private.nickname_is_blocked('Le_Con'), 'Le_Con refusé');
select ok(private.nickname_is_blocked('C0nn4rd'), 'C0nn4rd refusé');
select ok(not private.nickname_is_blocked('Badminton_Fan'), 'Badminton_Fan accepté (admin en mode word)');
select ok(not private.nickname_is_blocked('Technique'), 'Technique accepté (nique en mode word)');
select ok(private.nickname_is_blocked('HIMRA_Officiel'), 'HIMRA_Officiel refusé (usurpation)');
select ok(not private.nickname_is_blocked('Team Himra'), 'Team Himra accepté');
select ok(not private.nickname_is_blocked('ULTRA_225'), 'ULTRA_225 accepté');

-- Autres cas de contournement.
select ok(private.nickname_is_blocked('c.o.n.n.a.r.d'), 'c.o.n.n.a.r.d refusé');
select ok(private.nickname_is_blocked('CONNNNARD'), 'CONNNNARD refusé');
select ok(private.nickname_is_blocked('Le Vrai Himra'), 'vrai himra refusé (expression)');
select ok(private.nickname_is_blocked('fils-de-pute'), 'expression avec tirets refusée');
select ok(private.nickname_is_blocked('Admin'), 'admin seul refusé (mot exact)');

-- §5 : pseudos légitimes à ne jamais bloquer.
select is(
  (select array_agg(n order by n) from unnest(array[
    'Confiance', 'Technique', 'Unique', 'Député', 'Conakry', 'Scunthorpe', 'Team Himra', 'Nazir',
    'Constance', 'Bitey', 'Culture225', 'ULTRA_225', 'Badminton_Fan', 'Jihad', 'Mister K',
    'XXXTentacion_fan'
  ]) as n where private.nickname_is_blocked(n)),
  null,
  'aucun pseudo légitime de la liste de garde-fou n''est refusé'
);

-- Le jeu initial est chargé.
select cmp_ok((select count(*)::int from public.blocked_terms), '>=', 100, 'au moins 100 termes chargés');
select is(
  (select count(*)::int from public.blocked_terms where term_squashed = ''),
  0,
  'aucun terme comprimé vide'
);
select is(
  (select term_squashed from public.blocked_terms where term = 'fils de pute'),
  'filsdepute',
  'forme comprimée calculée en mode substring'
);
select is(
  (select term_squashed from public.blocked_terms where term = 'pédé'),
  'pede',
  'forme comprimée calculée en mode word'
);

-- Un terme ajouté s'applique aussitôt aux nouvelles vérifications, sans redéploiement.
select ok(not private.nickname_is_blocked('Zorglub_225'), 'avant ajout : accepté');
insert into public.blocked_terms (term, match_mode, category) values ('zorglub', 'substring', 'test');
select ok(private.nickname_is_blocked('Zorglub_225'), 'après ajout : refusé');
select throws_ok(
  $$ insert into public.blocked_terms (term, match_mode) values ('...', 'substring') $$,
  'P0001', 'HUTE_TERM_EMPTY', 'un terme vide une fois comprimé est refusé'
);
select ok(private.nickname_is_blocked('le zorglub'), 'mode substring : expression trouvée dans le pseudo');

select * from finish();
rollback;
