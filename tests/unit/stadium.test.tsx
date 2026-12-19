import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { countdownAt, EVENT_DAY_END, EVENT_DAY_START } from '../../src/lib/event.ts'
import { litPoints, PLACES, PLACES_PER_POINT } from '../../src/pages/home/stadium/points.ts'
import { buildSeats, cameraAt, project } from '../../src/pages/home/stadium/scene.ts'
import { StadiumSection } from '../../src/pages/home/StadiumSection.tsx'

const MINUTE = 60_000

afterEach(() => {
  vi.useRealTimers()
})

describe('compte à rebours du jour J', () => {
  it('compte les jours, heures et minutes restants, arrondis vers le bas', () => {
    const now = EVENT_DAY_START - (6 * 24 * 60 + 2 * 60 + 4) * MINUTE - 30_000
    expect(countdownAt(now)).toEqual({ phase: 'before', days: 6, hours: 2, minutes: 4 })
  })

  it('passe à « aujourd’hui » le 26 décembre, puis s’éteint le lendemain', () => {
    expect(countdownAt(EVENT_DAY_START)).toEqual({ phase: 'today' })
    expect(countdownAt(EVENT_DAY_END - 1)).toEqual({ phase: 'today' })
    expect(countdownAt(EVENT_DAY_END)).toEqual({ phase: 'after' })
  })
})

describe('stade en points (scène)', () => {
  it('allume un point pour 10 set-lists, sans dépasser le stade plein', () => {
    expect(litPoints(0)).toBe(0)
    expect(litPoints(-3)).toBe(0)
    expect(litPoints(Number.NaN)).toBe(0)
    expect(litPoints(9)).toBe(0)
    expect(litPoints(3781)).toBe(378)
    expect(litPoints(10_000_000)).toBe(PLACES / PLACES_PER_POINT)
  })

  it('construit environ 6 000 places, toujours dans le même ordre', () => {
    const seats = buildSeats()
    expect(Math.abs(seats.length - PLACES / PLACES_PER_POINT)).toBeLessThan(30)
    expect(buildSeats().slice(0, 20)).toEqual(seats.slice(0, 20))
  })

  it('garde la caméra dans ses bornes et projette le stade dans le cadre', () => {
    expect(cameraAt(-1)).toEqual(cameraAt(0))
    expect(cameraAt(2)).toEqual(cameraAt(1))
    for (const progress of [0, 0.5, 1]) {
      const camera = cameraAt(progress)
      for (const seat of buildSeats()) {
        const point = project(seat, camera, 360, 270)
        expect(point.depth).toBeGreaterThan(0)
        expect(point.x).toBeGreaterThanOrEqual(0)
        expect(point.x).toBeLessThanOrEqual(360)
        expect(point.y).toBeGreaterThanOrEqual(0)
        expect(point.y).toBeLessThanOrEqual(270)
      }
    }
  })
})

describe('section « Ebimpé se remplit »', () => {
  it('écrit le compte à rebours et le nombre de points en texte (le canvas est décoratif)', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(EVENT_DAY_START - (3 * 24 * 60 + 5 * 60 + 1) * MINUTE)
    render(<StadiumSection participations={4812} />)
    expect(screen.getByRole('heading', { name: 'EBIMPÉ SE REMPLIT.' })).toBeTruthy()
    expect(screen.getByText('Jour J dans 3 jours, 5 heures et 1 minute.')).toBeTruthy()
    expect(
      screen.getByText(/^481 points allumés sur 6\s000\. Un point, c'est 10 set-lists déposées\.$/),
    ).toBeTruthy()
  })

  it('annonce le jour J, sans chiffres, le 26 décembre', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(EVENT_DAY_START + 3 * 60 * MINUTE)
    render(<StadiumSection participations={null} />)
    expect(screen.getByText("C'EST AUJOURD'HUI.")).toBeTruthy()
    expect(screen.getByText("Un point allumé, c'est 10 set-lists déposées.")).toBeTruthy()
  })
})
