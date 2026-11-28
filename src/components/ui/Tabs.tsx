// Onglets ARIA (DA §7.7 « onglets Titres et Guests », maquettes 08 et 08b) : un seul onglet dans
// le parcours clavier (tabindex mobile), flèches gauche et droite, Début et Fin. L'onglet actif
// est souligné en rouge ; l'état passe aussi par aria-selected et la graisse du texte.
import { useRef, type KeyboardEvent } from 'react'
import { cx } from '../../lib/cx.ts'

export type Tab = { id: string; label: string }

type Props = {
  label: string
  tabs: Tab[]
  selected: string
  onSelect: (id: string) => void
  /** Préfixe des identifiants : `${idPrefix}-onglet-${id}` et `${idPrefix}-panneau-${id}`. */
  idPrefix: string
  className?: string
}

export const tabId = (prefix: string, id: string) => `${prefix}-onglet-${id}`
export const panelId = (prefix: string, id: string) => `${prefix}-panneau-${id}`

export function Tabs({ label, tabs, selected, onSelect, idPrefix, className }: Props) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = tabs.findIndex((tab) => tab.id === selected)
    const last = tabs.length - 1
    const next =
      event.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : event.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (next === null) return
    event.preventDefault()
    const tab = tabs[next]
    if (!tab) return
    onSelect(tab.id)
    refs.current[tab.id]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cx('flex gap-8 border-b border-concrete', className)}
    >
      {tabs.map((tab) => {
        const active = tab.id === selected
        return (
          <button
            key={tab.id}
            ref={(node) => {
              refs.current[tab.id] = node
            }}
            type="button"
            role="tab"
            id={tabId(idPrefix, tab.id)}
            aria-selected={active}
            // Seul le panneau de l'onglet actif est rendu : on ne pointe pas vers un absent.
            aria-controls={active ? panelId(idPrefix, tab.id) : undefined}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={onKeyDown}
            className={cx(
              'relative -mb-px min-h-11 text-[0.9375rem] tracking-[0.08em] uppercase',
              "after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:content-['']",
              active
                ? 'font-semibold text-paper after:bg-signal'
                : 'text-muted hover:text-paper after:bg-transparent',
            )}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
