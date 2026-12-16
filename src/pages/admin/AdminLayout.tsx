// Mise en page de l'administration (maquettes A2 à A9) : barre latérale de 248 px sur ordinateur,
// menu repliable sous 1 024 px (règle annotée de la page 3). La campagne est lue une fois ici et
// partagée avec les écrans, pour que la pastille suive une ouverture ou une clôture.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { useRouteFocus } from '../../app/useRouteFocus.ts'
import { SkipLink } from '../../components/ui/SkipLink.tsx'
import {
  campaignState,
  getCampaign,
  type AdminFailure,
  type Campaign,
} from '../../features/admin/data.ts'
import { useAdminAuth } from '../../features/admin/useAdminAuth.tsx'
import { cx } from '../../lib/cx.ts'
import { a } from './messages.fr.ts'
import { CampaignContext } from './ui.tsx'

// Chemins absolus : sous la route « admin/* », un lien relatif partirait de l'adresse complète.
const NAV = [
  { to: '/admin/tableau-de-bord', label: a.pages.dashboard },
  { to: '/admin/catalogue', label: a.pages.catalog },
  { to: '/admin/guests', label: a.pages.guests },
  { to: '/admin/set-lists', label: a.pages.setlists },
  { to: '/admin/moderation', label: a.pages.moderation },
  { to: '/admin/campagne', label: a.pages.campaign },
  { to: '/admin/defis', label: a.pages.challenges },
  { to: '/admin/journal', label: a.pages.journal },
  { to: '/admin/export', label: a.pages.export },
] as const

export function AdminLayout({ email }: { email: string }) {
  useRouteFocus()
  const { signOut } = useAdminAuth()
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [failure, setFailure] = useState<AdminFailure | null>(null)
  const [version, setVersion] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  // Instant de référence de l'état affiché : relevé à chaque lecture, puis chaque minute.
  const [now, setNow] = useState(0)

  useEffect(() => {
    let active = true
    void getCampaign().then((result) => {
      if (!active) return
      if (result.ok) {
        setCampaign(result.value)
        setFailure(null)
        setNow(Date.now())
      } else setFailure(result.failure)
    })
    return () => {
      active = false
    }
  }, [version])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const replace = useCallback((next: Campaign) => {
    setCampaign(next)
    setNow(Date.now())
  }, [])
  const context = useMemo(
    () => ({
      campaign,
      state: campaign ? campaignState(campaign, now) : null,
      failure,
      reload,
      replace,
    }),
    [campaign, now, failure, reload, replace],
  )

  return (
    <CampaignContext value={context}>
      <div className="min-h-dvh bg-night text-paper lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        <SkipLink />
        <aside className="bg-stage lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
          <div className="flex items-center justify-between px-6 pt-6 pb-4 lg:pt-8 lg:pb-10">
            <p className="leading-none">
              <span className="block font-display text-[1.625rem] font-black uppercase">
                {a.brand}
              </span>
              <span className="mt-1.5 block text-[0.75rem] font-semibold tracking-[0.12em] text-muted uppercase">
                {a.brandSub}
              </span>
            </p>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="admin-menu"
              onClick={() => setMenuOpen((open) => !open)}
              className="min-h-11 rounded-control border border-concrete px-4 text-[0.875rem] font-semibold lg:hidden"
            >
              {a.nav}
            </button>
          </div>
          <nav
            id="admin-menu"
            aria-label={a.nav}
            className={cx('pb-4 lg:block lg:flex-1 lg:pb-0', !menuOpen && 'max-lg:hidden')}
          >
            <ul className="flex flex-col">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      cx(
                        'flex min-h-12 items-center border-l-4 px-6 text-[0.9375rem] font-semibold',
                        isActive
                          ? 'border-signal bg-concrete text-paper'
                          : 'border-transparent text-muted hover:text-paper',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <p
            className={cx(
              'flex items-center gap-1.5 px-6 pb-6 text-[0.8125rem] text-muted lg:pb-8',
              !menuOpen && 'max-lg:hidden',
            )}
          >
            <span className="min-w-0 truncate" title={email}>
              {email}
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="min-h-11 whitespace-nowrap underline underline-offset-4 hover:text-paper"
            >
              {a.signOut}
            </button>
          </p>
        </aside>
        <main id="contenu" className="min-w-0 px-4 pt-6 pb-16 md:px-8 lg:px-12 lg:pt-8">
          <Outlet />
        </main>
      </div>
    </CampaignContext>
  )
}
