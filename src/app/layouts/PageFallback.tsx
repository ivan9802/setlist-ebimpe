import { t } from '../../lib/messages.fr.ts'

/**
 * Affiché pendant le chargement d'une page à la demande (connexion lente). Il occupe au moins
 * un écran : le pied de page reste en dessous et ne saute pas quand la page arrive (CA-NF-01).
 */
export function PageFallback() {
  return (
    <p role="status" className="gutter-x min-h-[calc(100dvh-4rem)] py-12 text-muted">
      {t.loading}
    </p>
  )
}
