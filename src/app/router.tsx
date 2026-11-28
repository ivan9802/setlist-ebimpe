// Table des routes (architecture §4.3, DA §6) en mode déclaratif de React Router : routes
// déclarées en JSX, pages chargées à la demande avec React.lazy. Ce mode suffit (aucun loader :
// les données passent par des hooks, §4.4) et coûte 18 Ko compressés de moins que le mode
// « données » dans le chunk d'entrée (mesuré : 83,7 Ko contre 101,6 Ko). L'accueil et la 404 sont
// dans le chunk initial.
// Les routes de la v1.1 (/hors-ligne, /admin/*) arrivent après l'ouverture (D-7) : d'ici là,
// elles tombent sur la 404.
import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { HomePage } from '../pages/home/HomePage.tsx'
import { NotFoundPage } from '../pages/NotFoundPage.tsx'
import { ComposeLayout } from './layouts/ComposeLayout.tsx'
import { PublicLayout } from './layouts/PublicLayout.tsx'

/** Étapes du parcours (Morceaux avec dnd-kit, Récap avec Zod et Turnstile), à la demande. */
const TracksStep = lazy(() =>
  import('../pages/compose/TracksStep.tsx').then((m) => ({ default: m.TracksStep })),
)

const GuestsStep = lazy(() =>
  import('../pages/compose/GuestsStep.tsx').then((m) => ({ default: m.GuestsStep })),
)

const RecapStep = lazy(() =>
  import('../pages/compose/RecapStep.tsx').then((m) => ({ default: m.RecapStep })),
)

/** Confirmation et partage ; html-to-image n'est chargé qu'au besoin, dans son propre chunk. */
const ConfirmationPage = lazy(() =>
  import('../pages/confirmation/ConfirmationPage.tsx').then((m) => ({
    default: m.ConfirmationPage,
  })),
)

/** Set-list partagée : la page d'arrivée des liens WhatsApp. */
const PublicPlaylistPage = lazy(() =>
  import('../pages/public/PublicPlaylistPage.tsx').then((m) => ({
    default: m.PublicPlaylistPage,
  })),
)

/** Résultats : chunk à part (budget de 15 Ko, architecture §4.6). */
const ResultsPage = lazy(() =>
  import('../pages/results/ResultsPage.tsx').then((m) => ({ default: m.ResultsPage })),
)

/** Pages légales : un seul chunk pour les trois. */
const LegalPage = lazy(() =>
  import('../pages/legal/LegalPage.tsx').then((m) => ({ default: m.LegalPage })),
)

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="merci/:code" element={<ConfirmationPage />} />
        <Route path="t/:code" element={<PublicPlaylistPage />} />
        <Route path="resultats" element={<ResultsPage />} />
        <Route path="mentions-legales" element={<LegalPage page="notice" />} />
        <Route path="confidentialite" element={<LegalPage page="privacy" />} />
        <Route path="conditions" element={<LegalPage page="terms" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="composer" element={<ComposeLayout />}>
        <Route index element={<Navigate to="morceaux" replace />} />
        <Route path="morceaux" element={<TracksStep />} />
        <Route path="guests" element={<GuestsStep />} />
        <Route path="recap" element={<RecapStep />} />
      </Route>
    </Routes>
  )
}
