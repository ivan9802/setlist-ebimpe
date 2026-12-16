// Espace d'administration, /admin/* (maquettes A1 à A7, v1.1 lot 1 : sprints.md §2.2). Chunk à
// part, avec supabase-js : le parcours fan n'en charge rien. La garde ne sert qu'à la navigation ;
// la vraie barrière est RLS (is_admin() exige admin_users et une session aal2).
import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { AdminAuthProvider, useAdminAuth } from '../../features/admin/useAdminAuth.tsx'
import { AdminLayout } from './AdminLayout.tsx'
import { CampaignPage } from './CampaignPage.tsx'
import { CatalogPage } from './CatalogPage.tsx'
import { ChallengesPage } from './ChallengesPage.tsx'
import { DashboardPage } from './DashboardPage.tsx'
import { ExportPage } from './ExportPage.tsx'
import { GuestsPage } from './GuestsPage.tsx'
import { JournalPage } from './JournalPage.tsx'
import { LoginPage } from './LoginPage.tsx'
import { a } from './messages.fr.ts'
import { ModerationPage } from './ModerationPage.tsx'
import { SetlistsPage } from './SetlistsPage.tsx'

export function AdminApp() {
  useEffect(() => {
    const previous = document.title
    document.title = a.documentTitle
    return () => {
      document.title = previous
    }
  }, [])
  return (
    <AdminAuthProvider>
      <AdminRoutes />
    </AdminAuthProvider>
  )
}

function AdminRoutes() {
  const { stage } = useAdminAuth()
  if (stage.kind === 'loading') {
    return (
      <main id="contenu" className="grid min-h-dvh place-items-center bg-night">
        <p role="status" className="text-muted">
          {a.loading}
        </p>
      </main>
    )
  }
  if (stage.kind !== 'ready') return <LoginPage />
  return (
    <Routes>
      <Route element={<AdminLayout email={stage.email} />}>
        <Route index element={<Navigate to="/admin/tableau-de-bord" replace />} />
        <Route path="tableau-de-bord" element={<DashboardPage />} />
        <Route path="catalogue" element={<CatalogPage />} />
        <Route path="guests" element={<GuestsPage />} />
        <Route path="set-lists" element={<SetlistsPage />} />
        <Route path="moderation" element={<ModerationPage />} />
        <Route path="campagne" element={<CampaignPage />} />
        <Route path="defis" element={<ChallengesPage />} />
        <Route path="journal" element={<JournalPage />} />
        <Route path="export" element={<ExportPage />} />
        <Route path="*" element={<Navigate to="/admin/tableau-de-bord" replace />} />
      </Route>
    </Routes>
  )
}
