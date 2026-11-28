// Bandeau hors connexion (maquette 11, DA §9) : bande ambre sous l'en-tête tant que le
// navigateur se dit hors ligne. La zone d'annonce existe toujours, pour que l'apparition du
// message soit lue par les lecteurs d'écran.
import { useSyncExternalStore } from 'react'
import { t } from '../../lib/messages.fr.ts'

function subscribe(listener: () => void): () => void {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

const isOnline = () => navigator.onLine
const serverOnline = () => true

export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, isOnline, serverOnline)
  return (
    <div role="status">
      {!online && (
        <p className="gutter-x bg-warning py-3.5 text-[0.9375rem] font-semibold text-ink">
          {t.offline}
        </p>
      )}
    </div>
  )
}
