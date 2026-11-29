// La base reste la référence (RG-VAL-01) : ces tests vérifient que les migrations SQL et le code
// partagé disent la même chose (architecture §5.6, ADR-008).
import { describe, expect, it } from 'vitest'
import schemaSql from '../../supabase/migrations/20261128000100_schema.sql?raw'
import functionsSql from '../../supabase/migrations/20261128000300_functions.sql?raw'
import moderationSql from '../../supabase/migrations/20261128000200_moderation.sql?raw'
import {
  COMPOSE_DURATION_MAX_S,
  MAX_GUESTS,
  MAX_TRACKS,
  NICKNAME_MAX,
  NICKNAME_MIN,
  RESULTS_BY_PROJECT_THRESHOLD,
  RESULTS_THRESHOLD,
} from '../../shared/constants.ts'
import { SQL_ERROR_MAP } from '../../shared/errors.ts'
import { NICKNAME_ISSUES } from '../../shared/nickname.ts'

describe('constantes partagées et migration SQL (§5.6)', () => {
  it('limites de composition par défaut identiques', () => {
    expect(schemaSql).toContain(`max_tracks smallint not null default ${MAX_TRACKS}`)
    expect(schemaSql).toContain(`max_guests smallint not null default ${MAX_GUESTS}`)
    expect(schemaSql).toContain(`cardinality(track_ids) between 1 and ${MAX_TRACKS}`)
    expect(schemaSql).toContain(`cardinality(guest_ids) <= ${MAX_GUESTS}`)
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
