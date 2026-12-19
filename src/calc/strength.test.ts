import { describe, expect, it } from 'vitest'
import { e1rm, metFor, strengthKcal, suggestMet } from './strength'

describe('e1rm', () => {
  it('uses Epley', () => {
    expect(e1rm(100, 5)).toBeCloseTo(116.67, 2)
    expect(e1rm(60, 10)).toBeCloseTo(80, 5)
  })
  it('takes a single as-is', () => expect(e1rm(140, 1)).toBe(140))
  it('ignores empty sets', () => {
    expect(e1rm(0, 5)).toBe(0)
    expect(e1rm(100, 0)).toBe(0)
    expect(e1rm(null, 5)).toBe(0)
  })
})

describe('strengthKcal', () => {
  it('matches the design doc example', () => {
    // 60 min, 82 kg, 3.5 MET → 287 gross, 205 active
    const k = strengthKcal(3.5, 82, 3600)
    expect(k.gross).toBeCloseTo(287, 0)
    expect(k.active).toBeCloseTo(205, 0)
  })
})

describe('suggestMet', () => {
  const sets = (n: number, f: Partial<{ bodyweight: boolean; heavyLower: boolean }> = {}) =>
    Array.from({ length: n }, () => ({ bodyweight: false, heavyLower: false, ...f }))

  it('defaults to general resistance training', () => {
    expect(suggestMet({ durationS: 3600, sets: sets(18) }).code).toBe('02054')
    expect(suggestMet({ durationS: 0, sets: [] }).code).toBe('02054')
  })
  it('spots circuit pace', () => {
    // 30 sets in 40 min = 0.75 sets/min
    expect(suggestMet({ durationS: 2400, sets: sets(30) }).code).toBe('02055')
  })
  it('spots heavy lower-body days', () => {
    expect(suggestMet({ durationS: 3600, sets: [...sets(8, { heavyLower: true }), ...sets(10)] }).code).toBe('02052')
  })
  it('uses RPE for vigorous sessions', () => {
    expect(suggestMet({ durationS: 3600, sets: sets(18), rpe: 9 }).code).toBe('02050')
  })
  it('handles bodyweight sessions', () => {
    expect(suggestMet({ durationS: 3600, sets: sets(15, { bodyweight: true }) }).code).toBe('02056')
    expect(suggestMet({ durationS: 1200, sets: sets(15, { bodyweight: true }) }).code).toBe('02057')
  })
  it('looks up MET values by code', () => {
    expect(metFor('02052').met).toBe(5.0)
    expect(metFor('nope').code).toBe('02054')
  })
})
