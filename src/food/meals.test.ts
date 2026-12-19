import { describe, expect, it } from 'vitest'
import type { Food, LoggedItem } from '../db/types'
import { gramsOf, itemFor, parseQty, startAmount, sumItems, switchUnit, usageCounts } from './meals'

const oats = {
  id: 'oats',
  name: 'Rolled oats',
  brand: null,
  kcal_100g: 372,
  protein_100g: 13.5,
  carbs_100g: 58.7,
  fat_100g: 7,
  fiber_100g: 10,
  portions: [{ label: '1 cup', g: 80 }],
} as unknown as Food

const milk = {
  id: 'milk',
  name: 'Milk',
  brand: 'Dukat',
  kcal_100g: 64,
  protein_100g: 3.3,
  carbs_100g: 4.8,
  fat_100g: 3.5,
  fiber_100g: null,
  portions: [],
} as unknown as Food

describe('amounts', () => {
  it('starts from the last amount, in the portion used', () => {
    expect(startAmount(oats, 120, '1 cup')).toEqual({ unit: 0, qty: '1.5' })
    expect(startAmount(oats, 55, null)).toEqual({ unit: -1, qty: '55' })
    expect(startAmount(oats)).toEqual({ unit: 0, qty: '1' })
    expect(startAmount(milk)).toEqual({ unit: -1, qty: '100' })
    // A big pack is not a serving.
    expect(startAmount({ portions: [{ label: 'Whole pack', g: 1000 }] })).toEqual({ unit: -1, qty: '100' })
  })

  it('turns quantities into grams', () => {
    expect(gramsOf(oats, { unit: 0, qty: '1,5' })).toEqual({ grams: 120, portion_label: '1 cup' })
    expect(gramsOf(milk, { unit: -1, qty: '250' })).toEqual({ grams: 250, portion_label: null })
    expect(gramsOf(milk, { unit: -1, qty: 'abc' }).grams).toBe(0)
    expect(parseQty('-3')).toBe(0)
    expect(switchUnit(oats, { unit: 0, qty: '2' }, -1)).toEqual({ unit: -1, qty: '160' })
    expect(switchUnit(oats, { unit: -1, qty: '30' }, 0)).toEqual({ unit: 0, qty: '1' })
  })
})

describe('meal totals', () => {
  it('scales each ingredient and sums the meal', () => {
    const a = itemFor(oats, 80, '1 cup')
    const b = itemFor(milk, 250, null)
    expect(a).toMatchObject({ name: 'Rolled oats', grams: 80, kcal: 298, protein_g: 10.8, fiber_g: 8 })
    expect(b).toMatchObject({ name: 'Milk · Dukat', kcal: 160, fiber_g: null })
    expect(sumItems([a, b])).toEqual({ kcal: 458, protein_g: 19.1, carbs_g: 59, fat_g: 14.4, fiber_g: 8, grams: 330 })
  })

  it('handles an empty meal and missing macros', () => {
    expect(sumItems([])).toEqual({ kcal: 0, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null, grams: 0 })
  })

  it('counts ingredients inside logged meals as uses', () => {
    const item = (food_id: string) => ({ food_id }) as LoggedItem
    const counts = usageCounts([
      { food_id: 'oats' },
      { food_id: null, items: [item('oats'), item('milk')] },
      { food_id: 'milk', deleted_at: '2026-12-01T00:00:00Z' },
    ])
    expect(Object.fromEntries(counts)).toEqual({ oats: 2, milk: 1 })
  })
})
