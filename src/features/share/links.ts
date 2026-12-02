// Liens et comptage du partage (UC-07, RG-PAR-02 et RG-PAR-03, architecture §8.3).
import type { ShareChannel } from '../../../shared/api-types.ts'
import { apiPost } from '../../lib/api.ts'
import { t } from '../../lib/messages.fr.ts'

/** Adresse publique d'une set-list : c'est elle qui porte l'aperçu WhatsApp (Worker, /t/:code). */
export function publicUrl(code: string, origin: string = window.location.origin): string {
  return `${origin}/t/${code}`
}

/** Lien court imprimé sur la carte, sans « https:// » (maquette 09). */
export function shortLink(code: string, host: string = window.location.host): string {
  return `${host}/t/${code}`
}

/** RG-PAR-02 : texte prérempli, avec le lien et une invitation à composer la sienne. */
export function whatsappHref(url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(t.share.text(url))}`
}

/**
 * RG-PAR-03 : comptage anonyme et estimatif, sans attendre ni signaler d'échec. Passe par le
 * Worker (POST /api/share), qui limite les appels par adresse IP.
 */
export function countShare(channel: ShareChannel): void {
  void apiPost('/api/share', { channel }).catch(() => {})
}

/** Copie dans le presse-papiers, avec un repli pour les navigateurs intégrés anciens. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    area.remove()
    return ok
  }
}
