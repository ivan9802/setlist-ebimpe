// Champ de saisie (DA §5, §10) : libellé visible, aide et erreur reliées par aria-describedby,
// aria-invalid, compteur de caractères dans le champ. L'erreur s'affiche en ambre avec une icône,
// juste sous le champ et avant l'aide (maquette 05b).
import { useId, type InputHTMLAttributes, type Ref } from 'react'
import { cx } from '../../lib/cx.ts'
import { Icon } from './Icon.tsx'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  ref?: Ref<HTMLInputElement>
  label: string
  help?: string
  error?: string
  /** Affiche « n / max » dans le champ, à droite (le maximum vient de maxLength). */
  showCount?: boolean
}

export function Field({
  ref,
  label,
  help,
  error,
  showCount = false,
  className,
  value,
  maxLength,
  ...rest
}: Props) {
  const id = useId()
  const helpId = `${id}-aide`
  const errorId = `${id}-erreur`
  const describedBy = [help && helpId, error && errorId].filter(Boolean).join(' ') || undefined
  const length = typeof value === 'string' ? value.length : 0

  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {/* Le compteur « 9 / 24 » est dans le champ, à droite (maquette 05). */}
      <div className="relative">
        <input
          {...rest}
          ref={ref}
          id={id}
          value={value}
          maxLength={maxLength}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cx(
            'min-h-[3.125rem] w-full rounded-control border bg-concrete px-4 text-body text-paper placeholder:text-muted',
            showCount && 'pr-20',
            error ? 'border-warning' : 'border-concrete focus:border-paper',
          )}
        />
        {showCount && maxLength !== undefined && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-caption text-muted tabular-nums"
          >
            {length} / {maxLength}
          </span>
        )}
      </div>
      {(help || error) && (
        <div className="flex flex-col gap-1 text-caption">
          {error && (
            <p id={errorId} className="flex items-start gap-1.5 font-semibold text-warning">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
          {help && (
            <p id={helpId} className="text-muted">
              {help}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
