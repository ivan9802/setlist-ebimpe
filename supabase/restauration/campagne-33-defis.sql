-- Campagne « Les 33 défis d'Ebimpé » (16 → 26/12/2026), calendrier validé le 16/12/2026
-- (docs/planning/campagne-33-defis.md). Un seul bloc : à lancer en entier dans l'éditeur SQL.
-- Rejouable : un défi déjà présent (même série, même titre, même début) est ignoré, de même
-- qu'un jour déjà terminé. Lancé un autre jour que le 16, il ne crée que les jours restants.
--
-- Reproduit les contrôles de admin_publish_challenge (titre, description, dates, options
-- disponibles, au moins 2 options, max_selections <= nombre d'options). La base garde ses propres
-- contraintes (un défi actif par série, ADR-013 ; configuration figée après publication).
-- Toute option introuvable ou ambiguë arrête tout : rien n'est écrit.
-- Écritures journalisées par le déclencheur d'audit (admin_actions, origine « sql »).
--
-- Séries : musique (A), guests (B), culture (C), setlist (25A). Jours en heure d'Abidjan (UTC),
-- de 00:00 à 23:59:59. 16/12 : du lancement du script à 23:59:59.
-- Appliqué en préproduction le 16/12/2026 à 14:02 UTC. Ce premier passage a fermé les 3 défis
-- du 16 à minuit le 17 ; les dates ne se modifient plus une fois un défi en cours. 24B et 26A restent en brouillon : leurs options
-- dépendent des résultats (créer le 23/12 et le 25/12, puis publier depuis l'admin).
do $campagne$
declare
  v_spec jsonb := $spec$[
{
"day": 16,
"code": "16A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le son qui ouvre Ebimpé",
"description": "Un seul titre pour lancer le concert. Lequel doit retentir en premier ?",
"options": [
"Coulibaly & Diabaté",
"Tiens Ça Là-Bas",
"BANGER",
"Top Boy",
"Pitbull",
"KABA",
"DJOROBITE",
"NUMBER ONE"
],
"publish": true
},
{
"day": 16,
"code": "16B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 1,
"max": 1,
"title": "Ton guest numéro un",
"description": "Si un seul invité devait monter sur scène avec HIMRA, ce serait qui ? Un souhait de fan, pas une annonce.",
"options": "all",
"publish": true
},
{
"day": 16,
"code": "16C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le son de ton année 2026",
"description": "Quel titre de 2026 résume le mieux ton année ?",
"options": [
"BARA BARA",
"DJOROBITE",
"PLUS DE LOVE",
"CANALISER",
"STRIP",
"BITCH & MONEY",
"C'est pas un jeu",
"GNAGAMI",
"WAWA",
"Thomas Sankara",
"Kpakassez les !",
"Legend"
],
"publish": true
},
{
"day": 17,
"code": "17A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 3,
"title": "Le cœur de SORRY I'M BAD",
"description": "Choisis jusqu'à 3 titres de l'album qui doivent absolument être joués à Ebimpé.",
"options": [
"KABA",
"BARA BARA",
"PLUS DE LOVE",
"MA HAINE",
"STRIP",
"CANALISER",
"ANXIETE",
"DESTRESSE JAZZ",
"TRANSITION",
"NAIGAIDJAN",
"BITCH & MONEY",
"YOUNG RICH PAPI",
"DJOROBITE",
"NO FIFA",
"DYCOCO",
"N'TAXAIRE",
"WILFRIED ZAHA"
],
"publish": true
},
{
"day": 17,
"code": "17B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 1,
"max": 1,
"title": "L'invité de l'album",
"description": "Parmi les invités de SORRY I'M BAD, qui voudrais-tu voir sur scène ? Un souhait de fan, pas une annonce.",
"options": [
"Gazo",
"ElGrandeToto",
"La Fouine",
"Leto",
"M24",
"Enfant Noir",
"Philipayne"
],
"publish": true
},
{
"day": 17,
"code": "17C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le son que tu as le plus partagé",
"description": "Quel titre as-tu le plus envoyé à tes proches cette année ?",
"options": [
"BARA BARA",
"DJOROBITE",
"PLUS DE LOVE",
"CANALISER",
"NUMBER ONE",
"RASTA",
"BANGER",
"STRIP"
],
"publish": true
},
{
"day": 18,
"code": "18A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le classique qu'on n'oublie pas",
"description": "Quel classique les ULTRA refusent-ils de laisser de côté ?",
"options": [
"Inch'Allah",
"Pitbull",
"Coulibaly & Diabaté",
"Tiens Ça Là-Bas",
"Top Boy",
"Dizap",
"N'zala N'zala",
"Gater Nanina",
"Jaloux",
"Dolce & Gabbana",
"Grrr pa",
"Yafoy"
],
"publish": true
},
{
"day": 18,
"code": "18B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 3,
"max": 3,
"title": "Ton casting en trois noms",
"description": "Compose ton trio d'invités idéal pour Ebimpé. Un souhait de fan, pas une annonce.",
"options": "all",
"publish": true
},
{
"day": 18,
"code": "18C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Prédiction : le plus réclamé",
"description": "Selon toi, quel titre les ULTRA vont-ils réclamer le plus d'ici le 26 décembre ?",
"options": [
"DJOROBITE",
"BANGER",
"NUMBER ONE",
"PLUS DE LOVE",
"DAGBACHI",
"BARA BARA",
"Inch'Allah",
"YOROBO DRILL ACTE 3",
"CANALISER",
"BITCH & MONEY"
],
"publish": true
},
{
"day": 19,
"code": "19A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le featuring à faire vivre sur scène",
"description": "Quel featuring mérite un moment spécial à Ebimpé ?",
"options": [
"NUMBER ONE",
"RASTA",
"STRIP",
"ANXIETE",
"OK K",
"SÉCURITÉ",
"TIENS MA MONEY",
"TAPER CREER",
"YOUNG RICH PAPI",
"LE TEMPS",
"225BROOKLYN",
"GNAGAMI"
],
"publish": true
},
{
"day": 19,
"code": "19B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 1,
"max": 1,
"title": "Le crew d'Abidjan",
"description": "Quel artiste ivoirien doit partager la scène avec HIMRA ? Un souhait de fan, pas une annonce.",
"options": "ci",
"publish": true
},
{
"day": 19,
"code": "19C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "La sortie récente qui t'a marqué",
"description": "Parmi les sorties de 2026, quel titre t'a le plus marqué ?",
"options": [
"C'est pas un jeu",
"GNAGAMI",
"WAWA",
"BEDO",
"Legend",
"Thomas Sankara",
"Kpakassez les !",
"Armageddon",
"Birdman & Weezy",
"DÉCALÉ TRAP",
"Ça mousse",
"ANYTHING"
],
"publish": true
},
{
"day": 20,
"code": "20A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "DJOROBITE ou NUMBER ONE ?",
"description": "Le n° 1 des ULTRA contre le titre le plus écouté de HIMRA sur Spotify. Lequel doit résonner à Ebimpé ?",
"options": [
"DJOROBITE",
"NUMBER ONE"
],
"publish": true
},
{
"day": 20,
"code": "20B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 1,
"max": 1,
"title": "L'invité venu d'ailleurs",
"description": "Quel artiste venu d'ailleurs voudrais-tu voir à Ebimpé ? Un souhait de fan, pas une annonce.",
"options": "hors_ci",
"publish": true
},
{
"day": 20,
"code": "20C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le trésor caché",
"description": "Quel titre moins connu mérite une place dans ta set-list ?",
"options": [
"Grrr pa",
"Yafoy",
"Yeux de foule",
"CPM",
"Si tu es garçon",
"C'est le wei",
"S'envolement",
"TP",
"Watao",
"Santiago"
],
"publish": true
},
{
"day": 21,
"code": "21A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "L'hymne drill d'Ebimpé",
"description": "Quel son drill doit faire bouger tout le stade ?",
"options": [
"YOROBO DRILL ACTE 3",
"TCHOUMAKAYA DRILL",
"Freestyle Drill Ivoire 2",
"Freestyle Drill Ivoire 3",
"Freestyle Drill Ivoire 4",
"Freestyle Drill Ivoire 5",
"Drill Décalé",
"Tchoukou Tchoukou Drill",
"Grrr pa"
],
"publish": true
},
{
"day": 21,
"code": "21B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 2,
"max": 2,
"title": "Le duo de scène",
"description": "Choisis deux invités pour un moment à trois avec HIMRA. Un souhait de fan, pas une annonce.",
"options": "all",
"publish": true
},
{
"day": 21,
"code": "21C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le refrain du stade",
"description": "Quel refrain tout le stade doit-il chanter d'une seule voix ?",
"options": [
"BARA BARA",
"PLUS DE LOVE",
"DJOROBITE",
"Inch'Allah",
"CANALISER",
"BANGER",
"NUMBER ONE",
"DAGBACHI"
],
"publish": true
},
{
"day": 22,
"code": "22A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "BARA BARA contre DJOROBITE",
"description": "Deux géants de l'année face à face. Lequel doit absolument résonner à Ebimpé ?",
"options": [
"BARA BARA",
"DJOROBITE"
],
"publish": true
},
{
"day": 22,
"code": "22B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 1,
"max": 1,
"title": "Le compagnon de route",
"description": "Quel fidèle de HIMRA mérite sa place sur scène ? Un souhait de fan, pas une annonce.",
"options": [
"J-Haine",
"Philipayne",
"Kadja",
"Albinny",
"Tchaikabo",
"døpelym",
"AsapJo",
"Gazo"
],
"publish": true
},
{
"day": 22,
"code": "22C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Spotify ou les ULTRA ?",
"description": "Favoris des ULTRA ou titres forts des plateformes : lequel mérite plus d'amour à Ebimpé ?",
"options": [
"DAGBACHI",
"Inch'Allah",
"YOROBO DRILL ACTE 3",
"STRIP",
"RASTA"
],
"publish": true
},
{
"day": 23,
"code": "23A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le dernier son de la soirée",
"description": "Quel titre doit fermer le concert ?",
"options": [
"NUMBER ONE",
"BARA BARA",
"DJOROBITE",
"PLUS DE LOVE",
"NOSTALGIE",
"LE TEMPS",
"Inch'Allah",
"Top Boy (Live Version)"
],
"publish": true
},
{
"day": 23,
"code": "23B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 1,
"max": 5,
"title": "Ton casting de cinq",
"description": "Ton casting complet : jusqu'à 5 invités. Un souhait de fan, pas une annonce.",
"options": "all",
"publish": true
},
{
"day": 23,
"code": "23C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le moment qui fera le tour des réseaux",
"description": "Sur quel titre vivra-t-on LE moment viral d'Ebimpé ?",
"options": [
"DJOROBITE",
"BARA BARA",
"C'est pas un jeu",
"STRIP",
"BANGER",
"Banger (UzyJack beat EDM Remix)"
],
"publish": true
},
{
"day": 24,
"code": "24A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 3,
"max": 3,
"title": "Tes trois incontournables",
"description": "Trois titres, pas un de plus : lesquels ne peuvent pas manquer à Ebimpé ?",
"options": [
"DJOROBITE",
"BANGER",
"NUMBER ONE",
"PLUS DE LOVE",
"DAGBACHI",
"BARA BARA",
"Inch'Allah",
"YOROBO DRILL ACTE 3",
"CANALISER",
"BITCH & MONEY",
"STRIP",
"RASTA"
],
"publish": true
},
{
"day": 24,
"code": "24B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 1,
"max": 1,
"title": "Le guest incontournable",
"description": "La finale des invités : qui doit être à Ebimpé ? Un souhait de fan, pas une annonce.",
"options": null,
"publish": false
},
{
"day": 24,
"code": "24C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le son de ton réveillon",
"description": "Quel titre va faire danser ton 24 décembre ?",
"options": [
"BANGER",
"BARA BARA",
"PLUS DE LOVE",
"SEXY",
"Piña Colada",
"Ça mousse",
"Coupé Décalé",
"DÉCALÉ TRAP",
"SÉCURITÉ",
"CA COORDONNE"
],
"publish": true
},
{
"day": 25,
"code": "25A",
"series": "setlist",
"kind": "setlist",
"source": null,
"min": null,
"max": null,
"title": "Ta set-list finale",
"description": "Dernière ligne droite : compose ta set-list pour Ebimpé.",
"options": null,
"publish": true
},
{
"day": 25,
"code": "25B",
"series": "guests",
"kind": "poll",
"source": "guests",
"min": 1,
"max": 1,
"title": "Le guest que tu espères",
"description": "Un seul souhait pour demain soir : quel invité ? Un souhait de fan, pas une annonce.",
"options": "all",
"publish": true
},
{
"day": 25,
"code": "25C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le son de la route d'Ebimpé",
"description": "Quel titre écouteras-tu en route vers le stade ?",
"options": [
"C'est pas un jeu",
"GNAGAMI",
"DJOROBITE",
"BARA BARA",
"YOROBO DRILL ACTE 3",
"NUMBER ONE",
"KABA",
"Kpakassez les !"
],
"publish": true
},
{
"day": 26,
"code": "26A",
"series": "musique",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le son qui doit faire trembler Ebimpé",
"description": "Ce soir, un titre doit faire trembler le stade. Lequel ?",
"options": null,
"publish": false
},
{
"day": 26,
"code": "26B",
"series": "guests",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le featuring de la soirée",
"description": "Quel featuring veux-tu vivre ce soir ?",
"options": [
"NUMBER ONE",
"RASTA",
"STRIP",
"ANXIETE",
"OK K",
"SÉCURITÉ",
"GNAGAMI",
"TIENS MA MONEY"
],
"publish": true
},
{
"day": 26,
"code": "26C",
"series": "culture",
"kind": "poll",
"source": "tracks",
"min": 1,
"max": 1,
"title": "Le son qui restera",
"description": "Après Ebimpé, quel titre restera dans ta tête ?",
"options": [
"DJOROBITE",
"BARA BARA",
"PLUS DE LOVE",
"NUMBER ONE",
"BANGER",
"C'est pas un jeu",
"Inch'Allah",
"CANALISER"
],
"publish": true
}
]$spec$::jsonb;
  v_d jsonb;
  v_id smallint;
  v_start timestamptz;
  v_end timestamptz;
  v_opt text;
  v_pos integer;
  v_target integer;
  v_n integer;
  v_count integer;
  v_created integer := 0;
  v_published integer := 0;
  v_skipped integer := 0;
  v_past integer := 0;
begin
  for v_d in select * from jsonb_array_elements(v_spec) loop
    v_start := case when (v_d->>'day')::int = 16
                    then greatest(date_trunc('minute', now()), timestamptz '2026-12-16 00:00+00')
                    else make_timestamptz(2026, 12, (v_d->>'day')::int, 0, 0, 0, 'UTC') end;
    -- Fin à 23:59:59 le jour même, pour que l'appli affiche « 17/12 → 17/12 » et non « → 18/12 ».
    v_end := make_timestamptz(2026, 12, (v_d->>'day')::int, 23, 59, 59, 'UTC');

    if exists (select 1 from public.challenges
               where series_key = v_d->>'series' and title = v_d->>'title'
                 and starts_at::date = v_start::date and state <> 'cancelled') then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    -- Jour déjà terminé : ignoré, pour que le script puisse être lancé n'importe quel jour.
    if v_end <= now() then
      v_past := v_past + 1;
      continue;
    end if;
    perform private.challenge_check_input(v_d->>'title', v_d->>'description', v_start, v_end, true);

    insert into public.challenges (title, description, state, starts_at, ends_at, kind, series_key,
                                   answer_source, min_selections, max_selections, focus)
    values (v_d->>'title', v_d->>'description', 'draft', v_start, v_end, v_d->>'kind', v_d->>'series',
            v_d->>'source', (v_d->>'min')::smallint, (v_d->>'max')::smallint, 'tracks')
    returning id into v_id;
    v_created := v_created + 1;

    -- Options : titres au titre exact (un seul titre actif et disponible), ou guests actifs.
    v_pos := 0;
    if jsonb_typeof(v_d->'options') = 'array' and v_d->>'source' = 'tracks' then
      for v_opt in select * from jsonb_array_elements_text(v_d->'options') loop
        select count(*), min(t.id) into v_n, v_target from public.tracks t
        where t.title = v_opt and private.track_is_available(t.id);
        if v_n <> 1 then
          raise exception 'Défi % : titre « % » introuvable ou ambigu (% résultat)', v_d->>'code', v_opt, v_n;
        end if;
        v_pos := v_pos + 1;
        insert into public.challenge_options (challenge_id, track_id, position) values (v_id, v_target, v_pos);
      end loop;
    elsif jsonb_typeof(v_d->'options') = 'array' and v_d->>'source' = 'guests' then
      for v_opt in select * from jsonb_array_elements_text(v_d->'options') loop
        select count(*), min(g.id) into v_n, v_target from public.guests g
        where g.artist_name = v_opt and g.is_active;
        if v_n <> 1 then
          raise exception 'Défi % : guest « % » introuvable ou ambigu (% résultat)', v_d->>'code', v_opt, v_n;
        end if;
        v_pos := v_pos + 1;
        insert into public.challenge_options (challenge_id, guest_id, position) values (v_id, v_target, v_pos);
      end loop;
    elsif v_d->>'options' in ('all', 'ci', 'hors_ci') then
      insert into public.challenge_options (challenge_id, guest_id, position)
      select v_id, g.id, row_number() over (order by g.display_order nulls last, g.artist_name)
      from public.guests g
      where g.is_active
        and case v_d->>'options'
              when 'ci' then coalesce(g.category, '') like 'Côte d''Ivoire%'
              when 'hors_ci' then coalesce(g.category, '') not like 'Côte d''Ivoire%'
              else true end;
    end if;

    if (v_d->>'publish')::boolean then
      if v_d->>'kind' <> 'setlist' then
        select count(*) into v_count from public.challenge_options where challenge_id = v_id;
        if v_count < 2 or v_count > 60 or (v_d->>'max')::int > v_count then
          raise exception 'Défi % : % option(s) pour max %', v_d->>'code', v_count, v_d->>'max';
        end if;
      end if;
      update public.challenges set state = 'scheduled' where id = v_id;
      v_published := v_published + 1;
    end if;
  end loop;
  raise notice 'Campagne : % créé(s), % publié(s), % déjà présent(s), % jour(s) passé(s) ignoré(s)',
    v_created, v_published, v_skipped, v_past;
end;
$campagne$;

-- Contrôle : 33 défis (31 programmés, 2 brouillons), une ligne par défi.
select to_char(c.starts_at at time zone 'UTC', 'DD/MM HH24:MI') as debut, c.series_key, c.state,
       c.title, c.min_selections || '-' || c.max_selections as regle,
       (select count(*) from public.challenge_options o where o.challenge_id = c.id) as options
from public.challenges c
where c.starts_at >= timestamptz '2026-12-16 00:00+00' and c.series_key in ('musique', 'guests', 'culture', 'setlist')
order by c.starts_at, c.series_key;
