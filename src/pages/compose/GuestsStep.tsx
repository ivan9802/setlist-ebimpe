// Étape 2 · Guests (maquettes 04 et 04b ; DA §7.3 ; UC-05 ; RG-GST-01 à 05).
// Grille de cartes (2 colonnes sur mobile, 3 sur tablette, 4 sur ordinateur), compteur n / limite de la campagne,
// barre d'action collante « Passer cette étape » / « Continuer ». Étape facultative (CA-07).
// La limite est appliquée avant l'action (architecture §4.7) : au-delà, les cartes non choisies
// sont désactivées avec la raison écrite (CA-06).
// Sprint guests 1 : « Passer cette étape » n'apparaît que sans guest choisi, et n'efface donc
// jamais un casting (DEF-6) ; une carte choisie montre la part des Ultras qui veulent ce guest.
// Sprint G2 : catégorie sur la carte, fiche « i » avec la description, ordre mélangé par session
// (DEF-8).
import { useEffect, useMemo, useState } from 'react'
import type { CatalogGuest, Stats } from '../../../shared/api-types.ts'
import { useLocation, useNavigate } from 'react-router'
import { GuestCard, GuestCardSkeleton } from '../../components/guests/GuestCard.tsx'
import { isBackNavigation } from '../../components/layout/StepHeader.tsx'
import { Banner } from '../../components/ui/Banner.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { Counter } from '../../components/ui/Counter.tsx'
import { useToast } from '../../components/ui/Toast.tsx'
import { activeIdsOf, useCatalog } from '../../features/catalog/useCatalog.ts'
import { useDraft, useMarkDraftStarted } from '../../features/draft/useDraft.ts'
import { sessionSeed, SHUFFLE_GUESTS, shuffledBySeed } from '../../features/guests/order.ts'
import { useStats } from '../../features/results/useStats.ts'
import { messageFor, t } from '../../lib/messages.fr.ts'
import { prefersRichMotion } from '../../lib/motion.ts'

const FULL_REASON_ID = 'casting-complet'

/**
 * Part (entière) des Ultras qui ont choisi chaque guest, d'après get_stats. Vide sous le seuil de
 * publication (guests null) ou si la réponse n'a pas la forme attendue.
 */
export function crowdPercents(stats: Stats | undefined): Map<number, number> {
  const out = new Map<number, number>()
  const guests: unknown = stats?.guests
  if (!Array.isArray(guests)) return out
  for (const g of guests as Partial<NonNullable<Stats['guests']>[number]>[]) {
    if (typeof g.guestId === 'number' && typeof g.percent === 'number' && g.selections) {
      out.set(g.guestId, Math.round(g.percent))
    }
  }
  return out
}

export function GuestsStep() {
  useMarkDraftStarted()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const { catalog, limits, error, reload } = useCatalog()
  const { draft, store } = useDraft()
  const { data: stats } = useStats()
  const crowd = useMemo(() => crowdPercents(stats), [stats])
  const [seed] = useState(sessionSeed)
  const guests = useMemo(() => {
    const list = catalog?.guests ?? []
    return SHUFFLE_GUESTS ? shuffledBySeed(list, seed) : list
  }, [catalog, seed])
  const [about, setAbout] = useState<CatalogGuest | null>(null)

  // UC-08 (1a) : ce qui n'est plus actif au catalogue quitte le brouillon, et le fan le sait.
  useEffect(() => {
    if (!catalog) return
    const { removedTrackIds, removedGuestIds } = store.purge(activeIdsOf(catalog))
    if (removedTrackIds.length + removedGuestIds.length > 0) {
      toast.show(t.tracks.unavailable(removedTrackIds.length, removedGuestIds.length))
    }
  }, [catalog, store, toast])

  // UC-05 (1a) : aucun guest actif, l'étape est sautée. En revenant du récapitulatif, on remonte
  // jusqu'aux morceaux plutôt que de renvoyer le fan en avant.
  const noGuests = catalog !== undefined && catalog.guests.length === 0
  const back = isBackNavigation(location.state)
  useEffect(() => {
    if (noGuests) navigate(back ? '/composer/morceaux' : '/composer/recap', { replace: true })
  }, [noGuests, back, navigate])

  const count = draft.guestIds.length
  const full = count >= limits.maxGuests
  const hasTracks = draft.trackIds.length > 0
  const next = hasTracks ? '/composer/recap' : '/composer/morceaux'

  const toggle = (id: number) => {
    const outcome = store.toggleGuest(id, limits.maxGuests)
    if (outcome.ok && outcome.draft.guestIds.includes(id) && prefersRichMotion()) {
      navigator.vibrate?.(10)
    }
  }

  const loading = !catalog && !error

  return (
    <>
      <div className="gutter-x pb-6">
        <h1 className="font-display text-[2.125rem] leading-[0.95] font-black uppercase lg:text-[4.5rem]">
          {t.guests.title}
        </h1>
        <div className="mt-1.5 flex items-start justify-between gap-4">
          <p className="max-w-[17rem] pt-1 text-[0.875rem] leading-[1.25] text-muted lg:max-w-none lg:text-[1rem]">
            {t.guests.note}
          </p>
          <Counter
            value={count}
            max={limits.maxGuests}
            noun={t.guests.noun}
            className="-mt-1 text-[2.125rem]"
          />
        </div>
        <p
          id={FULL_REASON_ID}
          role="status"
          className={full ? 'mt-2 text-[0.9375rem] text-paper' : 'sr-only'}
        >
          {full ? t.guests.fullHelp : ''}
        </p>

        <div className="mt-2.5">
          {error && !catalog ? (
            <Banner
              blocking
              title={t.guests.loadError}
              action={
                <Button variant="secondary" onClick={reload}>
                  {t.retry}
                </Button>
              }
            >
              {messageFor(error.code, 'load')}
            </Banner>
          ) : loading ? (
            <div role="status">
              <span className="sr-only">{t.loading}</span>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-6">
                {Array.from({ length: 4 }, (_, i) => (
                  <GuestCardSkeleton key={i} />
                ))}
              </div>
            </div>
          ) : (
            <ul
              aria-label={t.guests.list}
              className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-6"
            >
              {guests.map((guest) => (
                <li key={guest.id} className="relative grid">
                  <GuestCard
                    name={guest.name}
                    category={guest.category}
                    imageUrl={guest.imageUrl}
                    selected={draft.guestIds.includes(guest.id)}
                    full={full}
                    fullReasonId={FULL_REASON_ID}
                    crowd={
                      crowd.has(guest.id) ? t.guests.crowd(crowd.get(guest.id) ?? 0) : undefined
                    }
                    onToggle={() => toggle(guest.id)}
                  />
                  {guest.description && (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => setAbout(guest)}
                      className="absolute top-0 left-0 grid size-11 place-items-center text-muted hover:text-paper"
                    >
                      <Icon name="info" />
                      <span className="sr-only">{t.guests.about(guest.name)}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Barre d'action collante (maquette 04) ; sur ordinateur, à la suite de la grille. */}
      <div className="gutter-x fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 items-center gap-3 bg-stage pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:static lg:flex lg:justify-end lg:gap-8 lg:bg-transparent lg:pt-2">
        {/* UC-05 (3a) : passer, c'est continuer sans guest. Avec un casting, seul « Continuer »
            reste : rien ne s'efface sans que le fan l'ait demandé (DEF-6). */}
        {count === 0 ? (
          <button
            type="button"
            onClick={() => navigate(next)}
            className="min-h-12 justify-self-start text-[0.9375rem] font-semibold text-muted underline-offset-4 hover:text-paper hover:underline"
          >
            {t.guests.skip}
          </button>
        ) : (
          <span aria-hidden="true" />
        )}
        <Button onClick={() => navigate(next)} className="lg:min-w-[12rem]">
          {hasTracks ? t.guests.continue : t.guests.needTracks}
        </Button>
      </div>
      <GuestSheet
        guest={about}
        selected={about !== null && draft.guestIds.includes(about.id)}
        full={full}
        onToggle={(id) => toggle(id)}
        onClose={() => setAbout(null)}
      />
    </>
  )
}

/** Fiche d'un guest : catégorie, description, rappel du souhait, et le choix sans quitter la fiche. */
function GuestSheet({
  guest,
  selected,
  full,
  onToggle,
  onClose,
}: {
  guest: CatalogGuest | null
  selected: boolean
  full: boolean
  onToggle: (id: number) => void
  onClose: () => void
}) {
  const blocked = full && !selected
  return (
    <Dialog
      open={guest !== null}
      onClose={onClose}
      sheet
      title={guest?.name ?? ''}
      subtitle={guest?.category ?? undefined}
      closeLabel={t.guests.close}
      footer={
        guest && !blocked ? (
          <Button
            variant={selected ? 'secondary' : 'primary'}
            onClick={() => {
              onToggle(guest.id)
              onClose()
            }}
            className="max-lg:w-full"
          >
            {selected ? t.guests.removeFromCasting : t.guests.addToCasting}
          </Button>
        ) : null
      }
    >
      <p className="text-[1rem] leading-normal">{guest?.description}</p>
      <p className="mt-4 text-[0.8125rem] text-muted">{t.guests.wish}</p>
      {guest && blocked && <p className="mt-3 text-[0.9375rem]">{t.guests.fullHelp}</p>}
    </Dialog>
  )
}
