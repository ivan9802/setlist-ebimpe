// Schéma de la soumission (architecture §4.7 et §5.6), compilé dans le navigateur ET le Worker.
// Zod mini : mêmes règles que Zod, découpable, pour tenir le budget du chunk du parcours.
// Les limites sont les plafonds absolus (MAX_TRACKS et MAX_GUESTS, DEF-29) ; la base vérifie les limites réglées par
// l'admin, les éléments actifs, la campagne ouverte et la version de notice (RG-VAL-01).
import * as z from 'zod/mini'
import type { CastingRequest, SubmitRequest, VoteRequest } from './api-types.ts'
import { MAX_GUESTS, MAX_SELECTIONS, MAX_TRACKS, MIN_TRACKS } from './constants.ts'
import { nicknameIssue } from './nickname.ts'

const unique = (ids: number[]) => new Set(ids).size === ids.length
const id = z.int().check(z.positive())

/** ADR-012 : chaque duo vise un guest choisi et un titre de la set-list, un duo par guest. */
export function duosAreValid(s: {
  trackIds: number[]
  guestIds: number[]
  duos?: { guestId: number; trackId: number }[] | undefined
}): boolean {
  const duos = s.duos ?? []
  return (
    unique(duos.map((d) => d.guestId)) &&
    duos.every((d) => s.guestIds.includes(d.guestId) && s.trackIds.includes(d.trackId))
  )
}

/** Le Worker accepte jusqu'à un jour ; la base arrondit à 5 s et plafonne à 3 600 s (D-2). */
export const COMPOSE_DURATION_ACCEPTED_MAX_S = 86_400

export const SubmissionSchema = z
  .strictObject({
    // La saisie brute est bornée ; le détail de la règle enfreinte vient de nicknameIssue().
    nickname: z.string().check(
      z.maxLength(64),
      z.refine((v) => nicknameIssue(v) === null, 'nickname'),
    ),
    trackIds: z
      .array(id)
      .check(z.minLength(MIN_TRACKS), z.maxLength(MAX_TRACKS), z.refine(unique, 'trackIds')),
    guestIds: z.array(id).check(z.maxLength(MAX_GUESTS), z.refine(unique, 'guestIds')),
    noticeVersion: z.string().check(z.regex(/^\d{1,3}(\.\d{1,3}){0,2}$/)),
    idempotencyKey: z.uuidv4(),
    composeDurationS: z.nullable(z.int().check(z.gte(0), z.lte(COMPOSE_DURATION_ACCEPTED_MAX_S))),
    turnstileToken: z.string().check(z.minLength(1), z.maxLength(2048)),
    /** Champ piège : un robot qui remplit tout le remplit aussi. */
    website: z.string().check(z.maxLength(0)),
    /** ADR-011 : défi affiché ; la base vérifie qu'il est actif. */
    challengeId: z.optional(z.nullable(id)),
    /** ADR-012 : la cohérence avec guestIds et trackIds est vérifiée juste dessous. */
    duos: z.optional(
      z.array(z.strictObject({ guestId: id, trackId: id })).check(z.maxLength(MAX_GUESTS)),
    ),
  })
  .check(z.refine(duosAreValid, { message: 'duos', path: ['duos'] }))

export type Submission = z.infer<typeof SubmissionSchema>

// Le schéma et le contrat normatif (api-types) ne peuvent pas diverger sans erreur de compilation.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
export const SCHEMA_MATCHES_CONTRACT: Same<Submission, SubmitRequest> = true

// Plafond de `integer` : un identifiant plus grand ne peut pas exister.
const optionId = id.check(z.lte(2_147_483_647))

/**
 * Corps de `POST /api/challenges/:id/responses` (ADR-014, ADR-018). Forme seulement : 1 à
 * `MAX_SELECTIONS` choix sans doublon, ou l'ancien `optionId` seul. La base vérifie le défi, ses
 * bornes et l'appartenance des options (DEF-25).
 */
export const VoteSchema = z
  .strictObject({
    optionIds: z.optional(
      z
        .array(optionId)
        .check(z.minLength(1), z.maxLength(MAX_SELECTIONS), z.refine(unique, 'optionIds')),
    ),
    optionId: z.optional(optionId),
    idempotencyKey: z.uuidv4(),
    turnstileToken: z.string().check(z.minLength(1), z.maxLength(2048)),
    website: z.string().check(z.maxLength(0)),
  })
  .check(
    z.refine((v) => (v.optionIds === undefined) !== (v.optionId === undefined), {
      message: 'optionIds',
      path: ['optionIds'],
    }),
  )

/** Choix d'un vote validé, quel que soit le corps reçu. */
export const voteOptionIds = (v: z.infer<typeof VoteSchema>): number[] =>
  v.optionIds ?? (v.optionId === undefined ? [] : [v.optionId])

export const VOTE_SCHEMA_MATCHES_CONTRACT: Same<z.infer<typeof VoteSchema>, VoteRequest> = true

/** Corps de `POST /api/casting` (DEF-36) : de 1 à MAX_GUESTS guests sans doublon ; la base vérifie le reste. */
export const CastingSchema = z.strictObject({
  guestIds: z
    .array(id)
    .check(z.minLength(1), z.maxLength(MAX_GUESTS), z.refine(unique, 'guestIds')),
  idempotencyKey: z.uuidv4(),
  turnstileToken: z.string().check(z.minLength(1), z.maxLength(2048)),
  website: z.string().check(z.maxLength(0)),
})

export const CASTING_SCHEMA_MATCHES_CONTRACT: Same<
  z.infer<typeof CastingSchema>,
  CastingRequest
> = true
