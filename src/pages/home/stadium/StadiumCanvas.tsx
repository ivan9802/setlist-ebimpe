// Canvas du stade (chargé à la demande, hors du chargement initial). Animation riche seulement :
// la caméra suit le défilement et les points s'allument une fois, à la première apparition.
// Réduction des animations ou appareil modeste (motion-lite) : une seule image, fixe (DA §8.2).
import { useEffect, useRef } from 'react'
import { prefersRichMotion } from '../../../lib/motion.ts'
import { litPoints } from './points.ts'
import { buildSeats, cameraAt, draw, type Palette } from './scene.ts'

const FILL_MS = 1400
const MAX_DPR = 2

function readPalette(el: HTMLElement): Palette {
  const style = getComputedStyle(el)
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    lit: read('--color-paper', '#f2ede3'),
    flare: read('--color-signal', '#ff4d3d'),
    off: read('--color-concrete', '#2a2724'),
    stage: read('--color-signal-ink', '#c8261c'),
  }
}

/** Avancement de la section dans l'écran : 0 quand elle entre en bas, 1 quand elle sort en haut. */
function progressOf(el: HTMLElement): number {
  const rect = el.getBoundingClientRect()
  const view = window.innerHeight || 1
  return (view - rect.top) / (view + rect.height)
}

export default function StadiumCanvas({ participations }: { participations: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const target = litPoints(participations)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const seats = buildSeats()
    const palette = readPalette(canvas)
    const rich = prefersRichMotion()
    let width = 0
    let height = 0
    let lit = rich ? 0 : target
    let frame = 0
    let visible = false
    let fillStart: number | null = null

    const render = () => {
      frame = 0
      if (width === 0 || height === 0) return
      const now = performance.now()
      if (rich && fillStart !== null && lit < target) {
        const p = Math.min(1, (now - fillStart) / FILL_MS)
        lit = Math.round(target * (1 - (1 - p) ** 3))
      }
      draw(ctx, seats, lit, cameraAt(rich ? progressOf(canvas) : 0.55), width, height, palette)
      if (rich && visible && lit < target) frame = requestAnimationFrame(render)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(render)
    }

    const resize = () => {
      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      schedule()
    }
    resize()

    const cleanups: (() => void)[] = []
    if (typeof ResizeObserver !== 'undefined') {
      const sizes = new ResizeObserver(resize)
      sizes.observe(canvas)
      cleanups.push(() => sizes.disconnect())
    }
    if (rich) {
      const onScroll = () => {
        if (visible) schedule()
      }
      window.addEventListener('scroll', onScroll, { passive: true })
      cleanups.push(() => window.removeEventListener('scroll', onScroll))
      if (typeof IntersectionObserver !== 'undefined') {
        const seen = new IntersectionObserver(([entry]) => {
          visible = entry?.isIntersecting ?? false
          if (visible && fillStart === null) fillStart = performance.now()
          if (visible) schedule()
        })
        seen.observe(canvas)
        cleanups.push(() => seen.disconnect())
      } else {
        visible = true
        lit = target
      }
    }

    return () => {
      cancelAnimationFrame(frame)
      cleanups.forEach((cleanup) => cleanup())
    }
  }, [target])

  return <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />
}
