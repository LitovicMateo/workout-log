import { describe, expect, it } from 'vitest'
import { cleanSteps, isBake, looksLikeBaking, shoppingList } from './recipe'

describe('looksLikeBaking', () => {
  it('spots oven steps in English and Croatian', () => {
    for (const t of ['Bake for 25 minutes', 'Preheat the oven', 'Roast the peppers', '180 °C for 20 min', 'Peći 30 minuta', 'Stavite u pećnicu', 'Ispeći na 200', 'Pecite dok ne porumeni']) {
      expect(looksLikeBaking(t), t).toBe(true)
    }
  })
  it('leaves other steps alone', () => {
    for (const t of ['Mix the oats with milk', 'Dodajte specijalni začin', 'Chop 2 onions', 'Narežite luk']) {
      expect(looksLikeBaking(t), t).toBe(false)
    }
  })
})

describe('steps', () => {
  it('a set flag beats the guess', () => {
    expect(isBake({ text: 'Bake 20 min', bake: false })).toBe(false)
    expect(isBake({ text: 'Let it rest', bake: true })).toBe(true)
    expect(isBake({ text: 'Bake 20 min' })).toBe(true)
  })
  it('cleanSteps trims, drops blanks and fixes the flag', () => {
    expect(cleanSteps([{ text: '  Mix  ' }, { text: '   ' }, { text: 'Bake 20 min' }])).toEqual([
      { text: 'Mix', bake: false },
      { text: 'Bake 20 min', bake: true },
    ])
  })
})

describe('shoppingList', () => {
  it('puts one ingredient on each line', () => {
    expect(shoppingList([{ name: 'Zobene pahuljice', amount: '60 g' }, { name: 'Banana', amount: '' }])).toBe('Zobene pahuljice – 60 g\nBanana')
  })
})
