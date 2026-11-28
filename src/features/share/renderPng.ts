// Export de la carte en PNG (architecture §2.1 : html-to-image, dans le navigateur, sans serveur).
// Ce module est importé à la demande : html-to-image n'est chargé qu'au premier besoin (chunk
// « renderPng », budget de 15 Ko). Les polices sont auto-hébergées sur la même origine, donc
// intégrées au rendu (RT-4).
import { toBlob } from 'html-to-image'

export async function renderPng(node: HTMLElement, width: number, height: number): Promise<Blob> {
  await document.fonts.ready
  const blob = await toBlob(node, {
    width,
    height,
    // Taille exacte de la carte, quel que soit l'écran du téléphone.
    pixelRatio: 1,
    canvasWidth: width,
    canvasHeight: height,
    skipAutoScale: true,
    backgroundColor: '#0e0d0c',
  })
  if (!blob) throw new Error('card_empty')
  return blob
}
