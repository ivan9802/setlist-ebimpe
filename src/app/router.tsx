// Table des routes (architecture §4.3, DA §6) en mode déclaratif de React Router : routes
// déclarées en JSX, pages chargées à la demande avec React.lazy. Ce mode suffit (aucun loader :
// les données passent par des hooks, §4.4) et coûte 18 Ko compressés de moins que le mode
// « données » dans le chunk d'entrée (mesuré : 83,7 Ko contre 101,6 Ko). L'accueil et la 404 sont
// dans le chunk initial.
// /admin/* (v1.1, D-7) est un chunk à part, avec supabase-js : le parcours fan n'en charge rien.
// /hors-ligne arrive avec la PWA (v1.1) : d'ici là, l'adresse tombe sur la 404.
import { lazy, Suspense } from 'react'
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

/** Résultats par défi et liste des défis : un chunk à part, chargé à la demande. */
const ChallengeResultsPage = lazy(() =>
  import('../pages/challenges/ChallengeResultsPage.tsx').then((m) => ({
    default: m.ChallengeResultsPage,
  })),
)
/** Page de vote (ADR-014) : un chunk à part, avec Turnstile. */
const CastingPage = lazy(() =>
  import('../pages/casting/CastingPage.tsx').then((m) => ({ default: m.CastingPage })),
)
const VotePage = lazy(() =>
  import('../pages/challenges/VotePage.tsx').then((m) => ({ default: m.VotePage })),
)
const ChallengesIndexPage = lazy(() =>
  import('../pages/challenges/ChallengeResultsPage.tsx').then((m) => ({
    default: m.ChallengesIndexPage,
  })),
)

/** Pages légales : un seul chunk pour les trois. */
const LegalPage = lazy(() =>
  import('../pages/legal/LegalPage.tsx').then((m) => ({ default: m.LegalPage })),
)

/** Administration (maquettes A1 à A7) : son propre chunk, hors des budgets publics. */
const AdminApp = lazy(() =>
  import('../pages/admin/AdminApp.tsx').then((m) => ({ default: m.AdminApp })),
)

/** Galerie des cartes (DEF-33) : build de démonstration seulement, retirée du build de production. */
const CardGallery =
  import.meta.env.MODE === 'mock'
    ? lazy(() => import('../pages/dev/CardGallery.tsx').then((m) => ({ default: m.CardGallery })))
    : null

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="merci/:code" element={<ConfirmationPage />} />
        <Route path="t/:code" element={<PublicPlaylistPage />} />
        <Route path="resultats" element={<ResultsPage />} />
        <Route path="defis" element={<ChallengesIndexPage />} />
        <Route path="defis/:id" element={<ChallengeResultsPage />} />
        <Route path="defis/:id/voter" element={<VotePage />} />
        <Route path="casting" element={<CastingPage />} />
        <Route path="mentions-legales" element={<LegalPage page="notice" />} />
        <Route path="confidentialite" element={<LegalPage page="privacy" />} />
        <Route path="conditions" element={<LegalPage page="terms" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route
        path="admin/*"
        element={
          <Suspense fallback={<div className="min-h-dvh bg-night" />}>
            <AdminApp />
          </Suspense>
        }
      />
      {CardGallery && (
        <Route
          path="__cartes"
          element={
            <Suspense fallback={null}>
              <CardGallery />
            </Suspense>
          }
        />
      )}
      <Route path="composer" element={<ComposeLayout />}>
        <Route index element={<Navigate to="morceaux" replace />} />
        <Route path="morceaux" element={<TracksStep />} />
        <Route path="guests" element={<GuestsStep />} />
        <Route path="recap" element={<RecapStep />} />
      </Route>
    </Routes>
  )
}
