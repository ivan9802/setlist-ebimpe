// Options d'un vote, telles que le fan les voit (ADR-017) : boutons radio pour un choix unique,
// cases à cocher et compteur pour un choix multiple. Composant partagé par la page de vote et
// l'aperçu du constructeur admin, pour que l'aperçu soit le formulaire lui-même. Guests : portrait
// autorisé du catalogue s'il existe (DEF-30, dans l'application seulement), sinon monogramme.
import { useState } from 'react'
import type { ChallengeOption } from '../../../shared/api-types.ts'
import { guestMonogram } from '../../components/guests/GuestCard.tsx'
import { cx } from '../../lib/cx.ts'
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

/** Portrait d'un guest ; monogramme si l'image manque ou ne se charge pas. Décoratif : le nom suit. */
export function GuestPortrait({
  src,
  name,
  className,
  monogramClassName,
}: {
  src: string | null | undefined
  name: string
  className: string
  monogramClassName: string
}) {
  const [failed, setFailed] = useState(false)
  if (!src || failed)
    return (
      <span aria-hidden="true" className={monogramClassName}>
        {guestMonogram(name)}
      </span>
    )
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cx('shrink-0 rounded-paper object-cover', className)}
    />
  )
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
      <legend className="text-[0.8125rem] font-semibold tracking-[0.08em] text-muted uppercase">
        {multiple ? (
          <>
            {v.rule(min, max)}{' '}
            <span className="text-paper tabular-nums">{v.counter(selected.length, max)}</span>
          </>
        ) : (
          v.legend
        )}
      </legend>
      <ul className={cx('mt-3 grid gap-3', duel && 'grid-cols-[1fr_auto_1fr] items-center')}>
        {options.map((option, i) => {
          const checked = selected.includes(option.id)
          return (
            <li key={option.id} className={cx(duel && 'contents')}>
              {duel && i === 1 && (
                <span
                  aria-hidden="true"
                  className="font-display text-[1.125rem] font-black text-muted uppercase"
                >
                  {v.versus}
                </span>
              )}
              <label
                className={cx(
                  'flex min-h-14 cursor-pointer items-center gap-3 rounded-paper border p-3',
                  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal',
                  'has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60',
                  checked ? 'border-signal bg-signal/10' : 'border-paper/20',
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
                  className="size-5 shrink-0 accent-signal"
                />
                {duel ? (
                  <GuestPortrait
                    src={option.guestId !== null ? portraits?.get(option.guestId) : null}
                    name={option.label}
                    className="size-24"
                    monogramClassName="font-display text-[2.5rem] leading-none font-black text-tape"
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
                <span className="min-w-0">
                  <span className="block font-semibold uppercase">{option.label}</span>
                  {option.detail && (
                    <span className="block text-caption text-muted">{option.detail}</span>
                  )}
                </span>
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
