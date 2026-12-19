// Séquence « Ebimpé se remplit » : le compte à rebours du jour J, puis le stade en 3D dont les
// points s'allument avec les set-lists déposées. Le canvas est décoratif (aria-hidden) : le
// compte à rebours et le nombre de points allumés sont aussi écrits en texte (DA §8.4, aucune
// information ne dépend d'une animation). Le code du canvas est chargé à l'approche de la section.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { countdownAt, type Countdown } from '../../lib/event.ts'
import { formatNumber } from '../../lib/format.ts'
import { t } from '../../lib/messages.fr.ts'
import { litPoints, PLACES, PLACES_PER_POINT } from './stadium/points.ts'

const StadiumCanvas = lazy(() => import('./stadium/StadiumCanvas.tsx'))

const TICK_MS = 15_000

function useCountdown(): Countdown {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), TICK_MS)
    return () => window.clearInterval(id)
  }, [])
  return countdownAt(now)
}

/** Un chiffre du panneau : il bascule (rotateX) quand sa valeur change, animations riches seulement. */
function FlipDigits({ value, unit }: { value: number; unit: string }) {
  const digits = String(value).padStart(2, '0').split('')
  return (
    <span className="flex flex-col items-center gap-1">
      <span className="flex gap-1">
        {digits.map((digit, i) => (
          <span
            key={`${i}-${digit}`}
            className="flip-digit grid h-[3.25rem] w-[2.375rem] place-items-center rounded-paper bg-paper font-display text-[2.5rem] leading-none font-black text-ink tabular-nums"
          >
            {digit}
          </span>
        ))}
      </span>
      <span className="text-[0.75rem] font-semibold tracking-[0.08em] text-muted uppercase">
        {unit}
      </span>
    </span>
  )
}

/*
 * Calques plats en profondeur (technique des « calques » détourés, sans image : deux SVG de
 * moins d'1 Ko). Les pylônes, derrière le stade, et le bord du toit, devant, glissent à des
 * vitesses différentes au défilement (motion.css, animations riches seulement).
 */
function FloodlightsLayer() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 300"
      preserveAspectRatio="none"
      className="layer-back pointer-events-none absolute inset-0 -z-10 h-full w-full"
    >
      {[34, 366].map((x) => (
        <g key={x} className="fill-concrete">
          <rect x={x - 2} y="40" width="4" height="190" />
          <rect x={x - 16} y="28" width="32" height="14" rx="1" />
          <rect x={x - 12} y="31" width="24" height="8" className="fill-paper" opacity="0.85" />
        </g>
      ))}
    </svg>
  )
}

function RoofLayer() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 300"
      preserveAspectRatio="none"
      className="layer-front pointer-events-none absolute inset-0 h-full w-full"
    >
      <path d="M0 300 L0 262 Q200 226 400 262 L400 300 Z" className="fill-night" />
      <path d="M0 262 Q200 226 400 262" className="fill-none stroke-concrete" strokeWidth="3" />
    </svg>
  )
}

function Board({ countdown }: { countdown: Countdown }) {
  if (countdown.phase === 'after') return null
  if (countdown.phase === 'today') {
    return (
      <p className="mt-6 font-display text-section font-black text-signal uppercase">
        {t.home.stadium.today}
      </p>
    )
  }
  const { days, hours, minutes } = countdown
  return (
    <div className="mt-6">
      <p className="sr-only">{t.home.stadium.countdownSr(days, hours, minutes)}</p>
      <div aria-hidden="true" className="flex items-start gap-3">
        <FlipDigits value={days} unit={t.home.stadium.days} />
        <FlipDigits value={hours} unit={t.home.stadium.hours} />
        <FlipDigits value={minutes} unit={t.home.stadium.minutes} />
      </div>
    </div>
  )
}

export function StadiumSection({ participations }: { participations: number | null }) {
  const countdown = useCountdown()
  const holder = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)

  // Le canvas (et son code) n'arrive qu'à l'approche de la section : rien de plus au premier écran.
  useEffect(() => {
    const el = holder.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setNear(true)
          observer.disconnect()
        }
      },
      { rootMargin: '300px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const lit = participations === null ? null : litPoints(participations)

  return (
    <section
      aria-labelledby="sequence-stade"
      className="gutter-x grid gap-x-10 pt-14 lg:grid-cols-12 lg:items-center"
    >
      <div className="lg:col-span-5">
        <p className="eyebrow">{t.home.stadium.eyebrow}</p>
        <h2 id="sequence-stade" className="mt-2 font-display text-section-l font-black uppercase">
          {t.home.stadium.title}
        </h2>
        <Board countdown={countdown} />
      </div>
      <div className="mt-8 lg:col-span-7 lg:mt-0">
        <div
          ref={holder}
          className="stadium-timeline relative isolate aspect-[4/3] w-full overflow-hidden"
        >
          <FloodlightsLayer />
          {near && participations !== null && (
            <Suspense fallback={null}>
              <StadiumCanvas participations={participations} />
            </Suspense>
          )}
          <RoofLayer />
        </div>
        <p className="mt-3 max-w-[40ch] text-[0.9375rem] text-muted">
          {lit === null
            ? t.home.stadium.legend(PLACES_PER_POINT)
            : t.home.stadium.lit(
                formatNumber(lit),
                lit,
                formatNumber(PLACES / PLACES_PER_POINT),
                PLACES_PER_POINT,
              )}
        </p>
      </div>
    </section>
  )
}
