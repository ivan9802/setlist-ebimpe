// Options d'un vote, telles que le fan les voit (ADR-017) : boutons radio pour un choix unique,
// cases à cocher, compteur et jauge pour un choix multiple. Blocs numérotés ; l'option choisie
// prend la feuille crème des cartes et son rang dans l'ordre du fan. Composant partagé par la page de vote et
// l'aperçu du constructeur admin, pour que l'aperçu soit le formulaire lui-même. Guests : portrait
// autorisé du catalogue s'il existe (DEF-30, dans l'application seulement), sinon monogramme.
import type { ChallengeOption } from '../../../shared/api-types.ts'
import { GuestPortrait } from '../../components/guests/GuestPortrait.tsx'
import { cx } from '../../lib/cx.ts'
import { pad2 } from '../share/CardPaper.tsx'
import { t } from '../../lib/messages.fr.ts'

const v = t.vote

type Props = {
  options: readonly ChallengeOption[]
  selected: readonly number[]
  onChange: (ids: number[]) => void
  min: number
  max: number
  /** Duel de guests d'avant le moteur : deux monogrammes face à face. */
  duel?: boolean
  /** Nom du groupe de boutons radio, unique dans la page. */
  name?: string
  describedBy?: string | undefined
  /** guestId → portrait autorisé (catalogue, UC-14). Absent : monogrammes seulement. */
  portraits?: ReadonlyMap<number, string> | undefined
}

/** Une sélection qui respecte les bornes : le bouton de validation n'est actif qu'à cette condition. */

export const selectionIsValid = (selected: readonly unknown[], min: number, max: number) =>
  selected.length >= min && selected.length <= max

export function VoteOptions({
  options,
  selected,
  onChange,
  min,
  max,
  duel = false,
  name = 'option',
  describedBy,
  portraits,
}: Props) {
  const multiple = max > 1
  const full = selected.length >= max
  const toggle = (id: number) =>
    onChange(
      multiple
        ? selected.includes(id)
          ? selected.filter((x) => x !== id)
          : [...selected, id]
        : [id],
    )

  return (
    <fieldset aria-describedby={describedBy}>
      <legend className="flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase">
          {multiple ? v.rule(min, max) : v.legend}
        </span>{' '}
        {multiple && (
          <span className="font-display text-[1.75rem] leading-none font-black text-paper tabular-nums">
            {v.counter(selected.length, max)}
          </span>
        )}
      </legend>
      {multiple && <SelectionMeter count={selected.length} min={min} max={max} />}
      <ul
        className={cx(
          'mt-4 grid gap-2.5',
          duel && 'grid-cols-[1fr_auto_1fr] items-stretch gap-x-2',
        )}
      >
        {options.map((option, i) => {
          const checked = selected.includes(option.id)
          const rank = selected.indexOf(option.id) + 1
          return (
            <li key={option.id} className={cx(duel && 'contents')}>
              {duel && i === 1 && (
                <span
                  aria-hidden="true"
                  className="self-center font-display text-[1.5rem] font-black text-signal uppercase"
                >
                  {v.vs}
                </span>
              )}
              <label
                data-checked={checked || undefined}
                className={cx(
                  'group relative flex min-h-16 cursor-pointer items-center gap-3 rounded-paper border-2 px-3 py-3',
                  'motion-safe:transition-[background-color,border-color,color,transform] motion-safe:duration-150',
                  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-signal',
                  'has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50',
                  // Choisie : la feuille crème des cartes, impossible à confondre avec les autres.
                  checked
                    ? 'border-paper bg-paper text-ink shadow-paper motion-safe:-rotate-[0.6deg]'
                    : 'border-paper/15 bg-stage hover:border-paper/40',
                  duel && 'flex-col justify-center py-5 text-center',
                )}
              >
                <input
                  type={multiple ? 'checkbox' : 'radio'}
                  name={name}
                  value={option.id}
                  checked={checked}
                  disabled={multiple && !checked && full}
                  onChange={() => toggle(option.id)}
                  className="size-5 shrink-0 accent-signal-ink"
                />
                {!duel && (
                  <span
                    aria-hidden="true"
                    className={cx(
                      'w-8 shrink-0 font-display text-[1.25rem] leading-none font-black tabular-nums',
                      checked ? 'text-signal-ink' : 'text-muted',
                    )}
                  >
                    {pad2(i + 1)}
                  </span>
                )}
                {duel ? (
                  <GuestPortrait
                    src={option.guestId !== null ? portraits?.get(option.guestId) : null}
                    name={option.label}
                    className="size-24"
                    monogramClassName={cx(
                      'grid size-24 place-items-center font-display text-[2.5rem] leading-none font-black',
                      checked ? 'bg-ink text-paper' : 'bg-concrete text-tape',
                    )}
                  />
                ) : (
                  option.guestId !== null &&
                  portraits?.has(option.guestId) && (
                    <GuestPortrait
                      src={portraits.get(option.guestId)}
                      name={option.label}
                      className="size-11"
                      monogramClassName="grid size-11 shrink-0 place-items-center font-display text-[1.25rem] font-black text-tape"
                    />
                  )
                )}
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[1.25rem] leading-[1.05] font-black uppercase [overflow-wrap:anywhere]">
                    {option.label}
                  </span>
                  {option.detail && (
                    <span
                      className={cx(
                        'mt-0.5 block text-caption',
                        checked ? 'text-ink/70' : 'text-muted',
                      )}
                    >
                      {option.detail}
                    </span>
                  )}
                </span>
                {/* Rang dans mon ordre (choix multiple) ou repère du choix : redit par la case cochée. */}
                {checked && (
                  <span
                    aria-hidden="true"
                    className={cx(
                      'shrink-0 bg-signal-ink px-2 py-1 text-[0.75rem] leading-none font-semibold tracking-[0.06em] text-paper uppercase',
                      duel && 'absolute -top-2.5',
                    )}
                  >
                    {multiple ? v.rank(rank) : v.picked}
                  </span>
                )}
              </label>
            </li>
          )
        })}
      </ul>
      {multiple && (
        <p aria-live="polite" className="mt-3 text-[0.875rem] font-semibold">
          {v.remaining(selected.length, min, max)}
        </p>
      )}
    </fieldset>
  )
}

/** Jauge du choix multiple : un cran par réponse jusqu'à 10, une barre au-delà. Décorative. */
function SelectionMeter({ count, min, max }: { count: number; min: number; max: number }) {
  const reached = count >= min
  if (max <= 10)
    return (
      <span aria-hidden="true" className="mt-2 flex gap-1">
        {Array.from({ length: max }, (_, i) => (
          <span
            key={i}
            className={cx(
              'h-1.5 flex-1 motion-safe:transition-colors motion-safe:duration-150',
              i < count ? (reached ? 'bg-signal' : 'bg-paper') : 'bg-concrete',
            )}
          />
        ))}
      </span>
    )
  return (
    <span aria-hidden="true" className="mt-2 block h-1.5 bg-concrete">
      <span
        className={cx('block h-full', reached ? 'bg-signal' : 'bg-paper')}
        style={{ width: `${Math.min(100, (count / max) * 100)}%` }}
      />
    </span>
  )
}
