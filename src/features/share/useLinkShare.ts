// Partage d'un lien seul (page publique, UC-10 3a ; résultats) : partage natif s'il existe,
// sinon copie du lien. Compté par canal, sans attendre (RG-PAR-03).
import { useCallback } from 'react'
import { t } from '../../lib/messages.fr.ts'
import { copyText, countShare } from './links.ts'

type Options = {
  url: string
  title: string
  text: string
  notify: (message: string) => void
}

export function useLinkShare({ url, title, text, notify }: Options) {
  return useCallback(async () => {
    if (typeof navigator.share === 'function') {
      countShare('native')
      try {
        await navigator.share({ title, text, url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        // Partage natif refusé (navigateur intégré) : on copie le lien à la place.
      }
    }
    countShare('copy')
    notify((await copyText(url)) ? t.share.linkCopied : t.share.copyFailed)
  }, [url, title, text, notify])
}
