import { describe, expect, it } from 'vitest'
import { byName, fold, matchesAll } from './text'

describe('fold', () => {
  it('drops accents and lowercases', () => {
    expect(fold('Čokolada Šumska ŽITO ćevapi')).toBe('cokolada sumska zito cevapi')
    expect(fold('Crème brûlée, Müsli, Jalapeño')).toBe('creme brulee, musli, jalapeno')
  })
  it('folds letters that have no accent to strip', () => {
    expect(fold('Đurđica')).toBe('durdica')
    expect(fold('Łosoś, Smørrebrød, Weißbier')).toBe('losos, smorrebrod, weissbier')
  })
})

describe('matchesAll', () => {
  it('finds special letters from plain ones and the other way round', () => {
    expect(matchesAll('Čokoladni puding · Dukat', 'cokol dukat')).toBe(true)
    expect(matchesAll('Cokoladni puding', 'čokol')).toBe(true)
    expect(matchesAll('Đuveč', 'duvec')).toBe(true)
  })
  it('needs every word', () => {
    expect(matchesAll('Sir gauda', 'sir trapist')).toBe(false)
    expect(matchesAll('Sir gauda', '  ')).toBe(false)
  })
})

describe('byName', () => {
  it('sorts accented letters with their base letter, numbers by value', () => {
    const names = ['Dukat', 'Čajna', 'Cedevita', 'Item 10', 'Item 2'].map((name) => ({ name }))
    expect(names.sort(byName).map((n) => n.name)).toEqual(['Čajna', 'Cedevita', 'Dukat', 'Item 2', 'Item 10'])
  })
})
