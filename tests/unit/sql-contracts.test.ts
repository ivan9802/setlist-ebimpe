// La base reste la référence (RG-VAL-01) : ces tests vérifient que les migrations SQL et le code
// partagé disent la même chose (architecture §5.6, ADR-008).
import { describe, expect, it } from 'vitest'
import schemaSql from '../../supabase/migrations/20261128000100_schema.sql?raw'
import functionsSql from '../../supabase/migrations/20261128000300_functions.sql?raw'
import moderationSql from '../../supabase/migrations/20261128000200_moderation.sql?raw'
import lot4Sql from '../../supabase/migrations/20261129000100_admin_lot4.sql?raw'
import templateCsv from '../../docs/modele-import-catalogue.csv?raw'
import { IMPORT_COLUMNS, IMPORT_ISSUES, IMPORT_MAX_ROWS } from '../../shared/admin-contracts.ts'
import challengesSql from '../../supabase/migrations/20261206000100_challenges.sql?raw'
import challengesAdminSql from '../../supabase/migrations/20261206000200_challenges_admin.sql?raw'
import imagePathsSql from '../../supabase/migrations/20261130000100_image_paths.sql?raw'
import votesSql from '../../supabase/migrations/20261211000100_votes.sql?raw'
import engineSql from '../../supabase/migrations/20261213000100_defis_configurables.sql?raw'
import ceilingsSql from '../../supabase/migrations/20261215000100_plafonds_composition.sql?raw'
import { IMAGE_URL_PATTERN, isImageUrl } from '../../shared/image-url.ts'
import { CHALLENGE_SQL_ERRORS } from '../../shared/admin-contracts.ts'
import {
  CHALLENGE_DESCRIPTION_MAX,
  CHALLENGE_TITLE_MAX,
  CHALLENGE_TITLE_MIN,
  COMPOSE_DURATION_MAX_S,
  ENTRANCE_SONG_OPTIONS_MAX,
  ENTRANCE_SONG_OPTIONS_MIN,
  GUEST_DUEL_OPTIONS,
  DEFAULT_MAX_GUESTS,
  DEFAULT_MAX_TRACKS,
  MAX_GUESTS,
  MAX_SELECTIONS,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  MAX_TRACKS,
  NICKNAME_MAX,
  NICKNAME_MIN,
  RESULTS_BY_PROJECT_THRESHOLD,
  RESULTS_THRESHOLD,
  SERIES_KEY_PATTERN,
} from '../../shared/constants.ts'
import { SQL_ERROR_MAP } from '../../shared/errors.ts'
import { CHALLENGE_KINDS } from '../../shared/api-types.ts'
import { NICKNAME_ISSUES } from '../../shared/nickname.ts'

describe('constantes partagées et migration SQL (§5.6)', () => {
  it('limites de composition par défaut identiques', () => {
    expect(schemaSql).toContain(`max_tracks smallint not null default ${DEFAULT_MAX_TRACKS}`)
    expect(schemaSql).toContain(`max_guests smallint not null default ${DEFAULT_MAX_GUESTS}`)
  })

  it('plafonds absolus de composition identiques (DEF-29)', () => {
    expect(ceilingsSql).toContain(`check (max_tracks between 1 and ${MAX_TRACKS})`)
    expect(ceilingsSql).toContain(`check (max_guests between 0 and ${MAX_GUESTS})`)
    expect(ceilingsSql).toContain(`check (cardinality(track_ids) between 1 and ${MAX_TRACKS})`)
    expect(ceilingsSql).toContain(`check (cardinality(guest_ids) <= ${MAX_GUESTS})`)
  })

  it('longueur du pseudo identique', () => {
    expect(schemaSql).toContain(
      `nickname varchar(${NICKNAME_MAX}) not null check (char_length(nickname) between ${NICKNAME_MIN} and ${NICKNAME_MAX})`,
    )
  })

  it('plafond de la durée de composition identique (D-2)', () => {
    expect(schemaSql).toContain(
      `compose_duration_s smallint check (compose_duration_s between 0 and ${COMPOSE_DURATION_MAX_S})`,
    )
  })

  it('seuils de publication des classements identiques (RG-RES-04)', () => {
    expect(functionsSql).toContain(`v_participations >= ${RESULTS_THRESHOLD} then`)
    expect(functionsSql).toContain(`v_participations >= ${RESULTS_BY_PROJECT_THRESHOLD} then`)
  })
})

describe('codes d’erreur SQL (ADR-008)', () => {
  const submit = functionsSql.slice(
    functionsSql.indexOf('create or replace function public.submit_playlist'),
    functionsSql.indexOf('-- Statistiques (ADR-004)'),
  )
  const raised = [
    ...new Set([...submit.matchAll(/raise exception '(HUTE_[A-Z_]+)'/g)].map((m) => m[1] ?? '')),
  ]

  it('submit_playlist lève au moins les codes attendus', () => {
    expect(raised).toEqual(
      expect.arrayContaining([
        'HUTE_CLOSED',
        'HUTE_NICKNAME_INVALID',
        'HUTE_NICKNAME_BLOCKED',
        'HUTE_TRACKS_INVALID',
        'HUTE_GUESTS_INVALID',
        'HUTE_INACTIVE_ITEMS',
        'HUTE_NOTICE_OUTDATED',
      ]),
    )
  })

  it('chaque code levé par submit_playlist a sa traduction pour le Worker', () => {
    for (const code of raised) expect(SQL_ERROR_MAP, code).toHaveProperty(code)
  })

  it('les règles du pseudo renvoyées par la base sont des clés de message connues', () => {
    const issues = [...moderationSql.matchAll(/return '([a-z_]+)';/g)].map((m) => m[1] ?? '')
    expect(issues.length).toBeGreaterThan(0)
    for (const issue of issues) expect(NICKNAME_ISSUES).toContain(issue)
  })
})

describe('import du catalogue : SQL, contrat partagé et modèle CSV (lot 4)', () => {
  it('les colonnes acceptées par la base sont celles du contrat', () => {
    const declared = /c_columns constant text\[\] := array\[([^\]]+)\]/.exec(lot4Sql)?.[1] ?? ''
    const columns = [...declared.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] ?? '')
    expect(columns).toEqual([...IMPORT_COLUMNS, '_line'])
  })

  it('le modèle CSV a exactement les en-têtes du contrat', () => {
    const header = templateCsv.split(/\r?\n/)[0] ?? ''
    expect(header.split(',')).toEqual([...IMPORT_COLUMNS])
  })

  it('chaque erreur renvoyée par la base a sa clé de message', () => {
    const issues = [
      ...new Set([...lot4Sql.matchAll(/'issue', '([a-z_]+)'/g)].map((m) => m[1] ?? '')),
    ]
    expect(issues.length).toBeGreaterThan(5)
    for (const issue of issues) expect(IMPORT_ISSUES).toContain(issue)
  })

  it('même nombre de lignes maximal', () => {
    expect(lot4Sql).toContain(`c_max_rows constant integer := ${IMPORT_MAX_ROWS};`)
  })
})

describe("adresses d'images : même règle dans la base et dans l'écran admin (T-26)", () => {
  it("chaque contrainte et l'import reprennent le motif de shared/image-url.ts", () => {
    const uses = imagePathsSql.split(`'${IMAGE_URL_PATTERN}'`).length - 1
    expect(uses).toBe(4)
  })

  it.each([
    ['/images/projets/omega.webp', true],
    ['/images/guests/la-fouine.png', true],
    ['/images/titres/a/b_1.jpeg', true],
    ['https://exemple.ci/a.webp', true],
    ['/images/../secret.webp', false],
    ['/images/.cache/a.webp', false],
    ['/images/a.gif', false],
    ['/autre/a.webp', false],
    ['http://exemple.ci/a.webp', false],
  ])('%s → %s', (value, expected) => {
    expect(isImageUrl(value)).toBe(expected)
  })
})

describe('défis quotidiens : SQL et contrats partagés (ADR-010)', () => {
  it('longueurs du titre et de la consigne identiques dans la table et la procédure', () => {
    expect(challengesSql).toContain(
      `title text not null check (char_length(title) between ${CHALLENGE_TITLE_MIN} and ${CHALLENGE_TITLE_MAX})`,
    )
    expect(challengesSql).toContain(
      `description text not null check (char_length(description) between 1 and ${CHALLENGE_DESCRIPTION_MAX})`,
    )
    expect(challengesAdminSql).toContain(
      `char_length(btrim(p_title)) not between ${CHALLENGE_TITLE_MIN} and ${CHALLENGE_TITLE_MAX}`,
    )
    expect(challengesAdminSql).toContain(
      `char_length(btrim(p_description)) not between 1 and ${CHALLENGE_DESCRIPTION_MAX}`,
    )
  })

  it('chaque code levé par les procédures de défis a sa clé de message admin', () => {
    const raised = [
      ...new Set(
        [...challengesAdminSql.matchAll(/raise exception '(HUTE_[A-Z_]+)'/g)].map(
          (m) => m[1] ?? '',
        ),
      ),
    ]
    expect(raised.length).toBeGreaterThan(3)
    for (const code of raised) expect(CHALLENGE_SQL_ERRORS, code).toHaveProperty(code)
  })
})

describe('défis de vote (ADR-013 à ADR-016)', () => {
  /** Corps d'une fonction de la migration des votes, de sa création à la fin du `$$`. */
  const bodyOf = (name: string) => {
    const start = votesSql.indexOf(`create or replace function ${name}(`)
    const open = votesSql.indexOf('$$', start)
    return votesSql.slice(start, votesSql.indexOf('$$', open + 2))
  }
  const raisedIn = (sql: string) => [
    ...new Set([...sql.matchAll(/raise exception '(HUTE_[A-Z_]+)'/g)].map((m) => m[1] ?? '')),
  ]

  it('même motif de série dans la table, la procédure et le contrat', () => {
    expect(votesSql.split(`'${SERIES_KEY_PATTERN}'`).length - 1).toBe(2)
  })

  it('types de défi des votes : ceux du contrat, poll excepté (moteur, ADR-017)', () => {
    const list = CHALLENGE_KINDS.filter((k) => k !== 'poll')
      .map((k) => `'${k}'`)
      .join(', ')
    expect(votesSql).toContain(`check (kind in (${list}))`)
  })

  it("mêmes bornes d'options que OPTION_RULES", () => {
    expect([GUEST_DUEL_OPTIONS, ENTRANCE_SONG_OPTIONS_MIN, ENTRANCE_SONG_OPTIONS_MAX]).toEqual([
      2, 2, 20,
    ])
    expect(bodyOf('public.admin_publish_challenge')).toContain(
      `when 'guest_duel' then ${GUEST_DUEL_OPTIONS} else ${ENTRANCE_SONG_OPTIONS_MAX} end`,
    )
    expect(votesSql).toContain(`position between 1 and ${ENTRANCE_SONG_OPTIONS_MAX}`)
  })

  it('seuil de publication des résultats identique', () => {
    expect(bodyOf('private.vote_stats_payload')).toContain(`v_total >= ${RESULTS_THRESHOLD}`)
  })

  it('chaque code levé par submit_challenge_response a sa traduction pour le Worker', () => {
    const raised = raisedIn(bodyOf('public.submit_challenge_response'))
    expect(raised).toContain('HUTE_OPTION_INVALID')
    for (const code of raised) expect(SQL_ERROR_MAP, code).toHaveProperty(code)
  })

  it('chaque code levé par les procédures admin des votes a sa clé de message admin', () => {
    const raised = [
      'public.admin_save_challenge',
      'public.admin_set_challenge_options',
      'public.admin_publish_challenge',
      'public.admin_cancel_challenge',
      'public.admin_exclude_response',
      'private.challenge_options_guard',
      'private.challenges_guard_kind',
    ].flatMap((name) => raisedIn(bodyOf(name)))
    expect(raised).toContain('HUTE_CHALLENGE_OPTIONS_INVALID')
    for (const code of raised) expect(CHALLENGE_SQL_ERRORS, code).toHaveProperty(code)
  })
})

describe('moteur de défis configurables (ADR-017 à ADR-019)', () => {
  const bodyOf = (name: string) => {
    const start = engineSql.indexOf(`create or replace function ${name}(`)
    expect(start, name).toBeGreaterThan(-1)
    const open = engineSql.indexOf('$$', start)
    return engineSql.slice(start, engineSql.indexOf('$$', open + 2))
  }
  const raisedIn = (sql: string) => [
    ...new Set([...sql.matchAll(/raise exception '(HUTE_[A-Z_]+)'/g)].map((m) => m[1] ?? '')),
  ]
  const list = CHALLENGE_KINDS.map((k) => `'${k}'`).join(', ')

  it('mêmes types de défi dans la table, la procédure et le contrat', () => {
    expect(engineSql).toContain(`check (kind in (${list}))`)
    expect(bodyOf('public.admin_save_challenge')).toContain(`v_kind not in (${list})`)
  })

  it("mêmes bornes d'options et de choix que les constantes", () => {
    expect(engineSql).toContain(`position between 1 and ${POLL_OPTIONS_MAX}`)
    expect(engineSql).toContain(`max_selections between min_selections and ${MAX_SELECTIONS}`)
    const publish = bodyOf('public.admin_publish_challenge')
    expect(publish).toContain(`else ${POLL_OPTIONS_MIN} end`)
    expect(publish).toContain(
      `when 'guest_duel' then ${GUEST_DUEL_OPTIONS} else ${POLL_OPTIONS_MAX} end`,
    )
  })

  it('seuil de publication des résultats identique', () => {
    expect(bodyOf('private.vote_stats_payload')).toContain(`v_total >= ${RESULTS_THRESHOLD}`)
  })

  it('chaque code levé par une participation a sa traduction pour le Worker', () => {
    const raised = [
      'public.submit_challenge_response_v2',
      'private.challenge_response_items_guard',
    ].flatMap((name) => raisedIn(bodyOf(name)))
    expect(raised).toContain('HUTE_SELECTION_COUNT')
    for (const code of raised.filter((c) => c !== 'HUTE_RESPONSE_IMMUTABLE'))
      expect(SQL_ERROR_MAP, code).toHaveProperty(code)
  })

  it('chaque code levé par les procédures admin a sa clé de message admin', () => {
    const raised = [
      'public.admin_save_challenge',
      'public.admin_set_challenge_options',
      'public.admin_publish_challenge',
      'public.admin_exclude_response',
      'public.admin_challenge_results',
      'public.admin_challenge_timeline',
      'private.challenge_options_guard',
      'private.challenges_guard_kind',
    ].flatMap((name) => raisedIn(bodyOf(name)))
    for (const code of raised) expect(CHALLENGE_SQL_ERRORS, code).toHaveProperty(code)
  })

  it('aucune lecture publique ne compte les participations (DEF-18)', () => {
    for (const name of [
      'private.vote_stats_payload',
      'private.challenge_public_json',
      'public.get_challenge_stats',
    ])
      expect(bodyOf(name), name).not.toMatch(/from public\.challenge_responses/)
  })
})
