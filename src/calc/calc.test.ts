import { describe, expect, it } from 'vitest'
import { bike } from './bike'
import { compendiumWalkMet, walk } from './walk'
import { duration, num, pace } from './format'

describe('bike', () => {
  const ride = { durationS: 45 * 60, consoleKcal: 312, distanceKm: 18.4, weightKg: 82, efficiency: 0.24 }

  it('turns console kcal into average watts', () => {
    const r = bike(ride)!
    // 312 × 4184 × 0.24 / 2700 = 116.04 W
    expect(r.avgWatts).toBeCloseTo(116.04, 2)
    expect(r.workKj).toBeCloseTo(313.3, 1)
    expect(r.wattsPerKg).toBeCloseTo(1.415, 3)
    expect(r.speedKmh).toBeCloseTo(24.53, 2)
  })

  it('subtracts resting energy for active kcal', () => {
    // 312 − 82 kg × 0.75 h = 250.5
    expect(bike(ride)!.kcalActive).toBeCloseTo(250.5, 1)
  })

  it('cross-checks with the ACSM cycling equation', () => {
    // (7 + 10.8 × 1.4151) × 82 × 5 / 1000 × 45 ≈ 411
    expect(bike(ride)!.acsmKcal).toBeCloseTo(411.1, 0)
  })

  it('scales with efficiency', () => {
    expect(bike({ ...ride, efficiency: 0.2 })!.avgWatts).toBeCloseTo(96.7, 1)
  })

  it('falls back to the default efficiency', () => {
    expect(bike({ ...ride, efficiency: undefined })!.avgWatts).toBeCloseTo(116.04, 2)
  })

  it('leaves weight-based numbers empty without a weight', () => {
    const r = bike({ ...ride, weightKg: undefined })!
    expect(r.kcalActive).toBeNull()
    expect(r.wattsPerKg).toBeNull()
    expect(r.acsmKcal).toBeNull()
  })

  it('needs a duration and kcal', () => {
    expect(bike({ ...ride, durationS: 0 })).toBeNull()
    expect(bike({ ...ride, consoleKcal: 0 })).toBeNull()
  })
})

describe('walk', () => {
  const w = { durationS: 52 * 60, distanceKm: 4.6, weightKg: 82 }

  it('uses the ACSM walking equation', () => {
    const r = walk(w)!
    // S = 88.46 m/min, VO2 = 3.5 + 8.846 = 12.35
    expect(r.vo2).toBeCloseTo(12.35, 2)
    expect(r.met).toBeCloseTo(3.53, 2)
    expect(r.kcalGross).toBeCloseTo(263.2, 0)
    expect(r.kcalActive).toBeCloseTo(188.6, 0)
    expect(r.speedKmh).toBeCloseTo(5.31, 2)
    expect(r.inAcsmRange).toBe(true)
  })

  it('adds the climbing cost', () => {
    // 46 m over 4.6 km = 1% grade → +1.8 × 88.46 × 0.01 = +1.59 ml/kg/min
    const r = walk({ ...w, elevationGainM: 46 })!
    expect(r.grade).toBeCloseTo(0.01, 5)
    expect(r.vo2).toBeCloseTo(13.94, 2)
  })

  it('checks against the Compendium', () => {
    const r = walk(w)!
    expect(r.compendiumMet).toBe(3.8) // 3.3 mph
    expect(r.compendiumKcal).toBeCloseTo(270.1, 0)
  })

  it('flags speeds outside the equation range', () => {
    expect(walk({ ...w, distanceKm: 1.5 })!.inAcsmRange).toBe(false) // 29 m/min
  })

  it('needs duration, distance and weight', () => {
    expect(walk({ ...w, distanceKm: 0 })).toBeNull()
    expect(walk({ ...w, weightKg: 0 })).toBeNull()
  })
})

describe('compendiumWalkMet', () => {
  it.each([
    [3.0, 2.3],
    [3.5, 2.8],
    [4.1, 3.0],
    [5.0, 3.8],
    [6.0, 4.8],
    [6.8, 5.5],
    [7.5, 7.0],
    [8.5, 8.5],
  ])('%s km/h → %s MET', (kmh, met) => {
    expect(compendiumWalkMet(kmh)).toBe(met)
  })
})

describe('format', () => {
  it('formats durations', () => {
    expect(duration(2700)).toBe('45:00')
    expect(duration(3900)).toBe('1:05:00')
    expect(pace(678)).toBe('11:18 /km')
  })

  it('parses numbers with a decimal comma', () => {
    expect(num('18,4')).toBe(18.4)
    expect(num(' 312 ')).toBe(312)
    expect(num('')).toBeNull()
    expect(num('abc')).toBeNull()
  })
})
