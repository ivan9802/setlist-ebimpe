// Carte d'un guest (DA §5 « GuestCard », maquettes 04 et 04b) : portrait autorisé ou monogramme
// typographique, nom, état. Sélectionnée : contour rouge de 2 px, bande de gaffer qui « tombe »,
// libellé « Dans mon casting ». L'état ne passe pas que par la couleur : libellé et aria-pressed.
// Casting complet : carte désactivée (aria-disabled, toujours atteignable) avec la raison liée.
import { cx } from '../../lib/cx.ts'
import { t } from '../../lib/messages.fr.ts'
import { Skeleton } from '../ui/Skeleton.tsx'
import { Tape } from '../ui/Tape.tsx'

export type GuestCardProps = {
  name: string
  /** Catégorie saisie dans l'admin (« Rap », « Afro »…), sous le nom. */
  category?: string | null | undefined
  imageUrl: string | null
  selected: boolean
  /** Casting complet : on ne peut plus ajouter, mais on peut retirer. */
  full: boolean
  /** Identifiant du message qui explique la limite, lié aux cartes bloquées. */
  fullReasonId?: string
  /** Avis des Ultras, montré une fois le guest choisi (« 44 % des Ultras le veulent aussi »). */
  crowd?: string | undefined
  onToggle: () => void
}

/** « ElGrandeToto » → « EL » : les deux premières lettres, comme sur la maquette 04. */
export function guestMonogram(name: string): string {
  return name
    .replace(/[^\p{L}\p{N}]/gu, '')
    .slice(0, 2)
    .toUpperCase()
}

export function GuestCard({
  name,
  category,
  imageUrl,
  selected,
  full,
  fullReasonId,
  crowd,
  onToggle,
}: GuestCardProps) {
  const blocked = full && !selected
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-disabled={blocked || undefined}
      aria-describedby={blocked ? fullReasonId : undefined}
      onClick={() => {
        if (!blocked) onToggle()
      }}
      className={cx(
        // Le ratio est un minimum : la carte s'allonge si le nom ou l'avis des Ultras passe à la ligne
        // (320 px). self-stretch, dans un parent en grille : les cartes d'une rangée restent égales.
        'relative flex aspect-[156/150] w-full min-w-0 self-stretch flex-col rounded-paper bg-stage p-3 text-left',
        'transition-transform duration-(--duration-instant) ease-out',
        selected ? 'border-2 border-signal' : 'border border-concrete',
        blocked ? 'cursor-not-allowed' : 'motion-safe:active:scale-[.98]',
      )}
    >
      {selected && (
        <Tape
          variant={name.length % 3 === 0 ? 0 : name.length % 3 === 1 ? 1 : 2}
          className="absolute -top-3 -right-1 h-6 w-[3.75rem] rotate-[-5deg] motion-full:animate-tape-drop"
        />
      )}
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          className={cx(
            'mx-auto aspect-square w-3/5 rounded-paper object-cover lg:mt-3',
            !selected && 'grayscale',
            blocked && 'opacity-40',
          )}
        />
      ) : (
        <span
          aria-hidden="true"
          className={cx(
            'mt-1.5 block text-center font-display text-[4rem] leading-none font-black lg:mt-6 lg:text-[8rem]',
            selected ? 'text-paper' : 'text-tape',
            blocked && 'opacity-40',
          )}
        >
          {guestMonogram(name)}
        </span>
      )}
      <span
        className={cx(
          'mt-auto text-[0.9375rem] leading-tight font-semibold',
          blocked ? 'text-muted' : 'text-paper',
        )}
      >
        {name}
      </span>
      {category && (
        <span className="mt-0.5 truncate text-[0.75rem] leading-tight text-muted">{category}</span>
      )}
      {selected ? (
        <>
          <span className="mt-1.5 text-[0.6875rem] leading-none font-semibold tracking-[0.08em] text-signal uppercase">
            {t.guests.inCasting}
          </span>
          {crowd && (
            <span className="mt-1 text-[0.75rem] leading-tight text-paper/80 motion-full:animate-fade-in">
              {crowd}
            </span>
          )}
        </>
      ) : (
        <span className="mt-1.5 text-[0.8125rem] leading-none text-muted">
          {blocked ? t.guests.full : `+ ${t.guests.add}`}
        </span>
      )}
    </button>
  )
}

/** Silhouette d'une carte pendant le chargement (maquette 04b). */
export function GuestCardSkeleton() {
  return <Skeleton className="aspect-[156/150] rounded-paper" />
}
