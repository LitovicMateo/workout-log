import { describe, expect, it } from 'vitest'
import { mixHex } from './theme'

describe('mixHex', () => {
  it('mixes like color-mix in srgb', () => {
    expect(mixHex('#ffffff', '#000000', 0.5)).toBe('#808080')
    expect(mixHex('#00a05a', '#f2f4f8', 0.17)).toBe('#c9e6dd')
    expect(mixHex(' #fff', '#000', 1)).toBe('#ffffff')
  })
  it('falls back to the page colour on anything unparseable', () => {
    expect(mixHex('var(--x)', '#f2f4f8', 0.2)).toBe('#f2f4f8')
  })
})
