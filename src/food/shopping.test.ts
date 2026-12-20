import { describe, expect, it } from 'vitest'
import { lineFor, mergeItems, planSend, readTag, tagFor, type ShoppingItem } from './shopping'

const oats = (g: number): ShoppingItem => ({ food_id: 'f-oats', name: 'Zobene pahuljice', grams: g, portion_label: null, portion_g: null })
const banana = (n: number): ShoppingItem => ({ food_id: 'f-ban', name: 'Banana', grams: 118 * n, portion_label: '1 medium', portion_g: 118 })

describe('mergeItems', () => {
  it('adds up the same food', () => {
    expect(mergeItems([oats(60), banana(1), oats(80)])).toEqual([oats(140), banana(1)])
  })
  it('keeps a shared portion and drops mixed ones', () => {
    expect(lineFor(mergeItems([banana(1), banana(2)])[0])).toBe('Banana – 3 × 1 medium (354 g)')
    expect(lineFor(mergeItems([banana(1), { ...banana(1), portion_label: null, portion_g: null, grams: 50 }])[0])).toBe('Banana – 168 g')
  })
})

describe('tags', () => {
  it('round-trips, odd portion names included', () => {
    const item = { ...banana(2), portion_label: '1 slice [thin] = 30 g' }
    expect(readTag(tagFor(item))).toEqual({ food_id: 'f-ban', grams: 236, portion_label: '1 slice [thin] = 30 g', portion_g: 118 })
  })
  it('ignores tasks the app did not make', () => {
    expect(readTag('Buy the good one')).toBeNull()
    expect(readTag(null)).toBeNull()
  })
})

describe('planSend', () => {
  it('creates new tasks and raises the amount on open ones', () => {
    const open = [
      { id: 't1', content: 'Zobene pahuljice – 60 g', description: tagFor(oats(60)) },
      { id: 't2', content: 'Milk', description: '' },
    ]
    const plan = planSend([oats(80), banana(1), oats(20)], open)
    expect(plan.update).toEqual([{ id: 't1', content: 'Zobene pahuljice – 160 g', description: tagFor(oats(160)) }])
    expect(plan.create).toEqual([{ content: 'Banana – 1 medium (118 g)', description: tagFor(banana(1)) }])
  })
})
