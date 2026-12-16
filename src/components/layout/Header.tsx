import { Link, NavLink } from 'react-router'
import { useCatalog } from '../../features/catalog/useCatalog.ts'
import { t } from '../../lib/messages.fr.ts'

const NAV_LINK =
  'inline-flex min-h-12 items-center px-2 text-[0.9375rem] font-semibold text-muted underline-offset-4 hover:text-paper hover:underline aria-[current=page]:text-paper'

/**
 * En-tête minimal (DA §6, maquette 01) : « HIMRA ULTRA » à gauche ; à droite « Casting » (des
 * guests sans set-list, dès qu'il y a des guests à choisir) et « Résultats ». Au-dessus du halo de
 * l'accueil, qui remonte derrière lui.
 */
export function Header() {
  const { data: catalog } = useCatalog()
  const casting = catalog?.campaign.isOpen !== false && (catalog?.guests.length ?? 0) > 0
  return (
    <header className="gutter-x relative z-10 flex min-h-16 items-center justify-between gap-4">
      <Link
        to="/"
        aria-label={t.header.brandLabel}
        className="font-display text-[1.25rem] leading-none font-black uppercase"
      >
        {t.header.brand}
      </Link>
      <nav aria-label={t.header.nav} className="-mr-2 flex items-center gap-1">
        {casting && (
          <NavLink to="/casting" className={NAV_LINK}>
            {t.header.casting}
          </NavLink>
        )}
        <NavLink to="/resultats" className={NAV_LINK}>
          {t.header.results}
        </NavLink>
      </nav>
    </header>
  )
}
