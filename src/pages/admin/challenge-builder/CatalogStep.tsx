// Étape 2 du constructeur (ADR-017, maquettes moteur §3) : source, recherche, filtre, sélection
// et ordre des options, tirées du catalogue admin. Seuls les éléments actifs se cochent ; une
// option retirée du catalogue depuis reste visible dans la liste retenue, signalée.
import { useEffect, useState } from 'react'
import type { AnswerSource, ChallengeOption } from '../../../../shared/api-types.ts'
import { Field } from '../../../components/ui/Field.tsx'
import { listGuests, listProjects, listTracks } from '../../../features/admin/catalog.ts'
import { cx } from '../../../lib/cx.ts'
import { a } from '../messages.fr.ts'
import { SelectField } from '../ui.tsx'
import { moveItem } from './form.ts'

const b = a.challenges.builder

/** Un élément du catalogue tel que le constructeur le montre. */
export type CatalogItem = {
  id: number
  label: string
  /** Projet d'un titre ou catégorie d'un guest. */
  detail: string | null
  isActive: boolean
}

export type CatalogState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; items: CatalogItem[] }

/** Catalogue d'une source, chargé une fois par ouverture du constructeur. */
export function useCatalog(source: AnswerSource, enabled: boolean): CatalogState {
  const [state, setState] = useState<Record<AnswerSource, CatalogState>>({
    tracks: { status: 'loading' },
    guests: { status: 'loading' },
  })
  const current = state[source]
  const needed = enabled && current.status !== 'ready'

  useEffect(() => {
    if (!needed) return
    let active = true
    const load = async (): Promise<CatalogState> => {
      if (source === 'guests') {
        const guests = await listGuests()
        if (!guests.ok) return { status: 'error' }
        const items = guests.value.map((g) => ({
          id: g.id,
          label: g.name,
          detail: g.category,
          isActive: g.isActive,
        }))
        return { status: 'ready', items }
      }
      const [tracks, projects] = await Promise.all([listTracks(), listProjects()])
      if (!tracks.ok || !projects.ok) return { status: 'error' }
      const names = new Map(projects.value.map((p) => [p.id, p.name]))
      const items = tracks.value.map((t) => ({
        id: t.id,
        label: t.title,
        detail: t.projectId === null ? null : (names.get(t.projectId) ?? null),
        isActive: t.isActive,
      }))
      return { status: 'ready', items }
    }
    void load().then((next) => {
      if (active) setState((s) => ({ ...s, [source]: next }))
    })
    return () => {
      active = false
    }
  }, [source, needed])

  return current
}

/** Options du formulaire du fan, pour l'aperçu, dans l'ordre retenu. */
export function previewOptions(
  ids: readonly number[],
  items: readonly CatalogItem[],
  source: AnswerSource,
): ChallengeOption[] {
  const byId = new Map(items.map((x) => [x.id, x]))
  return ids.map((id, i) => ({
    id,
    position: i + 1,
    guestId: source === 'guests' ? id : null,
    trackId: source === 'tracks' ? id : null,
    label: byId.get(id)?.label ?? String(id),
    detail: byId.get(id)?.detail ?? null,
  }))
}

type Props = {
  source: AnswerSource
  onSource: (source: AnswerSource) => void
  /** Source figée : défi publié, ou duel et chanson d'entrée d'avant le moteur. */
  sourceLocked: boolean
  locked: boolean
  ids: number[]
  onChange: (ids: number[]) => void
  max: number
  catalog: CatalogState
  error: string | undefined
  help: string
}

export function CatalogStep({
  source,
  onSource,
  sourceLocked,
  locked,
  ids,
  onChange,
  max,
  catalog,
  error,
  help,
}: Props) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const items = catalog.status === 'ready' ? catalog.items : []
  const byId = new Map(items.map((x) => [x.id, x]))
  const label = (id: number) => byId.get(id)?.label ?? String(id)

  const groups = [...new Set(items.filter((x) => x.isActive).map((x) => x.detail ?? ''))].sort(
    (x, y) => x.localeCompare(y, 'fr'),
  )
  const needle = query.trim().toLocaleLowerCase('fr')
  const shown = items.filter(
    (x) =>
      x.isActive &&
      (group === '' || (x.detail ?? '') === group) &&
      (needle === '' ||
        x.label.toLocaleLowerCase('fr').includes(needle) ||
        (x.detail ?? '').toLocaleLowerCase('fr').includes(needle)),
  )

  // Le bouton déplacé garde le focus à sa nouvelle place.
  const move = (index: number, by: -1 | 1) => {
    const id = ids[index]
    onChange(moveItem(ids, index, by))
    requestAnimationFrame(() =>
      document.getElementById(`option-${id}-${by < 0 ? 'haut' : 'bas'}`)?.focus(),
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <fieldset disabled={sourceLocked}>
        <legend className="font-semibold">{b.source}</legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          {(['tracks', 'guests'] as const).map((value) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="radio"
                name="source-du-defi"
                value={value}
                checked={source === value}
                onChange={() => onSource(value)}
                className="size-5 accent-signal"
              />
              {b.sources[value]}
            </label>
          ))}
        </div>
        {!sourceLocked && <p className="mt-1 text-caption text-muted">{b.sourceHelp}</p>}
      </fieldset>

      {!locked && catalog.status === 'loading' && (
        <p role="status" className="text-muted">
          {a.challenges.form.catalogLoading}
        </p>
      )}
      {!locked && catalog.status === 'error' && (
        <p role="alert" className="font-semibold text-warning">
          {b.catalogError}
        </p>
      )}
      {!locked && catalog.status === 'ready' && (
        <div className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
            <Field
              label={b.search[source]}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <SelectField
              label={b.filter[source]}
              value={group}
              onChange={(e) => setGroup(e.target.value)}
            >
              <option value="">{b.filterAll}</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g || b.noGroup}
                </option>
              ))}
            </SelectField>
          </div>
          <fieldset>
            <legend className="font-semibold">{b.catalogLabel}</legend>
            {shown.length === 0 ? (
              <p className="mt-2 text-muted">{b.noMatch}</p>
            ) : (
              <ul className="mt-2 max-h-64 overflow-y-auto rounded-control border border-concrete p-2">
                {shown.map((item) => {
                  const checked = ids.includes(item.id)
                  return (
                    <li key={item.id}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && ids.length >= max}
                          onChange={() =>
                            onChange(checked ? ids.filter((x) => x !== item.id) : [...ids, item.id])
                          }
                          className="size-5 accent-signal"
                        />
                        <span>
                          {item.label}
                          {item.detail && (
                            <span className="ml-2 text-caption text-muted">{item.detail}</span>
                          )}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
          </fieldset>
        </div>
      )}

      <section aria-labelledby="options-retenues">
        <h3 id="options-retenues" className="font-semibold">
          {b.chosenLabel(ids.length)}
        </h3>
        {ids.length === 0 ? (
          <p className="mt-2 text-muted">{b.chosenEmpty}</p>
        ) : (
          <ol className="mt-2 flex flex-col gap-1">
            {ids.map((id, i) => {
              const item = byId.get(id)
              return (
                <li
                  key={id}
                  className="flex min-h-11 items-center gap-2 rounded-control bg-stage px-3"
                >
                  <span className="w-6 text-muted tabular-nums">{i + 1}.</span>
                  <span className="min-w-0 flex-1">
                    {label(id)}
                    {item && !item.isActive && (
                      <span className="ml-2 text-caption font-semibold text-warning">
                        {b.inactive}
                      </span>
                    )}
                  </span>
                  {!locked && (
                    <span className="flex gap-1">
                      <OrderButton
                        id={`option-${id}-haut`}
                        label={b.moveUp(label(id))}
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                      >
                        ↑
                      </OrderButton>
                      <OrderButton
                        id={`option-${id}-bas`}
                        label={b.moveDown(label(id))}
                        disabled={i === ids.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        ↓
                      </OrderButton>
                      <OrderButton
                        label={b.remove(label(id))}
                        onClick={() => onChange(ids.filter((x) => x !== id))}
                      >
                        ✕
                      </OrderButton>
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
        )}
        {error && (
          <p role="alert" className="mt-2 text-caption font-semibold text-warning">
            {error}
          </p>
        )}
        <p className="mt-2 text-caption text-muted">{locked ? b.lockedNote : help}</p>
      </section>
    </div>
  )
}

function OrderButton({
  id,
  label,
  disabled = false,
  onClick,
  children,
}: {
  id?: string
  label: string
  disabled?: boolean
  onClick: () => void
  children: string
}) {
  return (
    <button
      id={id}
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'grid size-11 place-items-center rounded-control border border-concrete font-semibold',
        'hover:border-paper disabled:cursor-not-allowed disabled:opacity-40',
      )}
    >
      <span aria-hidden="true">{children}</span>
    </button>
  )
}
