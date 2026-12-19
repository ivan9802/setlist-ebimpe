// « Ebimpé se remplit » : un stade en 3D, dessiné point par point sur un canvas 2D, sans moteur
// 3D (budget de 500 Ko, DA §8). Chaque point représente 10 places ; un point s'allume pour 10
// set-lists déposées. Tout est déterministe : la même valeur allume toujours les mêmes points.
// Ce module est pur (géométrie, projection, tri), le dessin est dans `draw`. Il n'est chargé
// qu'avec le canvas ; le décompte des points est dans `points.ts`, léger, pour la page d'accueil.

import { PLACES, PLACES_PER_POINT } from './points.ts'

const ROWS = 26
const POINTS = PLACES / PLACES_PER_POINT

export type Seat = { x: number; y: number; z: number }
export type Camera = { yaw: number; pitch: number; distance: number }

/** Générateur pseudo-aléatoire à graine fixe (mulberry32) : le stade est le même partout. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Gradins en anneaux elliptiques qui s'évasent en montant (une cuvette, comme Ebimpé). Le nombre
 * de places par rang suit la circonférence ; l'ordre est mélangé une fois pour que les points
 * allumés se répartissent dans tout le stade au lieu de remplir un seul virage.
 */
export function buildSeats(): Seat[] {
  const rings: { a: number; b: number; y: number; length: number }[] = []
  let total = 0
  for (let row = 0; row < ROWS; row++) {
    const a = 1 + row * 0.034
    const b = 0.66 + row * 0.03
    const length = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
    rings.push({ a, b, y: row * 0.04, length })
    total += length
  }
  const seats: Seat[] = []
  for (const ring of rings) {
    const count = Math.round((ring.length / total) * POINTS)
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2
      seats.push({ x: Math.cos(angle) * ring.a, y: ring.y, z: Math.sin(angle) * ring.b })
    }
  }
  const random = seeded(2612)
  for (let i = seats.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = seats[i] as Seat
    seats[i] = seats[j] as Seat
    seats[j] = swap
  }
  return seats
}

/** Caméra liée au défilement : de la vue aérienne (0) jusqu'au ras des tribunes (1). */
export function cameraAt(progress: number): Camera {
  const p = Math.min(1, Math.max(0, progress))
  return { yaw: -0.45 + p * 0.9, pitch: 1 - p * 0.45, distance: 3.6 - p * 0.4 }
}

/** Projection perspective : rotation autour de Y (lacet), puis de X (tangage). */
export function project(
  seat: Seat,
  camera: Camera,
  width: number,
  height: number,
): { x: number; y: number; depth: number } {
  const cosY = Math.cos(camera.yaw)
  const sinY = Math.sin(camera.yaw)
  const x1 = seat.x * cosY - seat.z * sinY
  const z1 = seat.x * sinY + seat.z * cosY
  const cosX = Math.cos(camera.pitch)
  const sinX = Math.sin(camera.pitch)
  const y2 = seat.y * cosX - z1 * sinX
  const z2 = seat.y * sinX + z1 * cosX
  const depth = z2 + camera.distance
  const focal = Math.min(width * 0.74, height * 1.3)
  return { x: width / 2 + (x1 * focal) / depth, y: height * 0.67 - (y2 * focal) / depth, depth }
}

export type Palette = { lit: string; flare: string; off: string; stage: string }

/**
 * Dessine le stade. Les points sont regroupés par couleur en un seul chemin chacun : quelques
 * appels de remplissage par image, même sur un Android d'entrée de gamme. Un point allumé sur 12
 * est un fumigène rouge (le rouge reste sous 10 % de l'écran, DA §2.4).
 */
export function draw(
  ctx: CanvasRenderingContext2D,
  seats: readonly Seat[],
  lit: number,
  camera: Camera,
  width: number,
  height: number,
  palette: Palette,
): void {
  ctx.clearRect(0, 0, width, height)
  const off = new Path2D()
  const on = new Path2D()
  const flare = new Path2D()
  const unit = Math.max(1.2, width / 360)
  for (let i = 0; i < seats.length; i++) {
    const seat = seats[i] as Seat
    const point = project(seat, camera, width, height)
    if (point.depth <= 0.1) continue
    const size = (unit * 2.4) / point.depth
    const target = i < lit ? (i % 12 === 11 ? flare : on) : off
    target.rect(point.x - size / 2, point.y - size / 2, size, size)
  }
  // La scène, côté nord : un rectangle plat au bord de la pelouse.
  const corners = [
    { x: -0.32, y: 0, z: -0.5 },
    { x: 0.32, y: 0, z: -0.5 },
    { x: 0.32, y: 0, z: -0.32 },
    { x: -0.32, y: 0, z: -0.32 },
  ].map((corner) => project(corner, camera, width, height))
  const stage = new Path2D()
  corners.forEach((c, i) => (i === 0 ? stage.moveTo(c.x, c.y) : stage.lineTo(c.x, c.y)))
  stage.closePath()

  ctx.fillStyle = palette.off
  ctx.fill(off)
  ctx.fillStyle = palette.stage
  ctx.fill(stage)
  ctx.fillStyle = palette.lit
  ctx.fill(on)
  ctx.fillStyle = palette.flare
  ctx.fill(flare)
}
