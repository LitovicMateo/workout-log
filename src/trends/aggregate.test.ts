import { describe, expect, it } from 'vitest'
import {
  bikeSummary,
  daysBetween,
  eachDay,
  energyByDay,
  energyByWeek,
  energySummary,
  rangeFrom,
  setsPerMuscle,
  smoothWeight,
  strongDate,
  strongDuration,
  toCsv,
  weekOf,
  weeklyRate,
} from './aggregate'

describe('dates', () => {
  it('walks days and weeks', () => {
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(weekOf('2026-12-18')).toBe('2026-12-14') // Friday → Monday
    expect(weekOf('2026-12-14')).toBe('2026-12-14')
    expect(weekOf('2026-12-20')).toBe('2026-12-14') // Sunday belongs to the week before
    expect(rangeFrom('4w', '2026-12-18')).toBe('2026-11-21')
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2) // across a DST change in Europe
  })
})

describe('weight', () => {
  it('smooths toward the scale, 10% a day', () => {
    const t = smoothWeight([
      { date: '2026-12-01', kg: 80 },
      { date: '2026-12-02', kg: 81 },
      { date: '2026-12-04', kg: 81 },
    ])
    expect(t[0].trend).toBe(80)
    expect(t[1].trend).toBeCloseTo(80.1)
    // Two days' gap: 1 − 0.9² = 19% of the remaining 0.9 kg.
    expect(t[2].trend).toBeCloseTo(80.1 + 0.19 * 0.9)
  })

  it('fits a weekly rate and refuses too little data', () => {
    const pts = Array.from({ length: 15 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, kg: 82 - i * 0.05 }))
    expect(weeklyRate(pts)).toBeCloseTo(-0.35)
    expect(weeklyRate(pts.slice(0, 5))).toBeNull()
  })
})

describe('energy', () => {
  const days = eachDay('2026-12-14', '2026-12-16')
  const byDay = energyByDay(
    days,
    [
      { log_date: '2026-12-14', kcal: 1800.4, protein_g: 120 },
      { log_date: '2026-12-14', kcal: 400, protein_g: 20 },
      { log_date: '2026-12-16', kcal: 2000, protein_g: null },
    ],
    [{ date: '2026-12-15', kcal: 300 }],
  )

  it('keeps unlogged days empty, not zero', () => {
    expect(byDay).toEqual([
      { date: '2026-12-14', eaten: 2200, protein: 140, active: 0 },
      { date: '2026-12-15', eaten: null, protein: null, active: 300 },
      { date: '2026-12-16', eaten: 2000, protein: 0, active: 0 },
    ])
  })

  it('averages logged days only', () => {
    expect(energyByWeek(byDay)).toEqual([{ week: '2026-12-14', eaten: 2100, loggedDays: 2, active: 100 }])
    expect(energySummary(byDay)).toEqual({ loggedDays: 2, avgEaten: 2100, avgProtein: 70, avgActive: 100 })
  })
})

describe('strength', () => {
  it('counts hard sets per muscle per week', () => {
    const bench = { primary: ['chest'], secondary: ['shoulders', 'triceps'], set_type: 'normal' }
    const rows = setsPerMuscle([bench, bench, { ...bench, set_type: 'warmup' }, { primary: ['triceps'], secondary: [], set_type: 'failure' }], 2)
    expect(rows).toEqual([
      { muscle: 'chest', sets: 1 },
      { muscle: 'triceps', sets: 1 },
      { muscle: 'shoulders', sets: 0.5 },
    ])
  })
})

describe('bike', () => {
  it('summarises rides', () => {
    const r = (d: string, w: number) => ({ id: d, date: d, watts: w, kg: 82, minutes: 45 })
    const s = bikeSummary([r('2026-12-01', 100), r('2026-12-03', 110), r('2026-12-05', 104), r('2026-12-08', 120)])!
    expect(s.best.watts).toBe(120)
    expect(s.latest.date).toBe('2026-12-08')
    expect(s.avg).toBe(109)
    expect(s.change).toBe(7) // last two (104, 120) vs first two (100, 110)
    expect(bikeSummary([])).toBeNull()
  })
})

describe('csv', () => {
  it('quotes only what needs it', () => {
    expect(toCsv([['a', 'b, c', 'say "hi"', null, 2.5]])).toBe('a,"b, c","say ""hi""",,2.5\r\n')
  })

  it('writes Strong dates and durations', () => {
    expect(strongDate(new Date(2026, 11, 18, 7, 5).toISOString())).toBe('2026-12-18 07:05:00')
    expect(strongDuration(2700)).toBe('45m')
    expect(strongDuration(3900)).toBe('1h 5m')
  })
})
