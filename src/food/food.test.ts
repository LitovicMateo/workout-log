import { describe, expect, it } from 'vitest'
import { amountText, forGrams, mealFor, normaliseBarcode, parseServing, portionsFrom, totals, validBarcode } from './nutrition'
import { brandOf, kcalPer100, nameOf, toFood, type OffProduct } from './off'
import { foodIdFor } from '../db/food'

const nutella: OffProduct = {
  code: '3017624010701',
  product_name: 'Nutella',
  brands: 'Ferrero',
  product_quantity: 400,
  product_quantity_unit: 'g',
  quantity: '400.0 g',
  nutriments: {
    'energy-kcal_100g': 539,
    'energy-kj_100g': 2228,
    carbohydrates_100g: 57.5,
    sugars_100g: 56.3,
    fat_100g: 30.9,
    'saturated-fat_100g': 10.6,
    proteins_100g: 6.3,
    salt_100g: 0.1075,
  },
}

describe('Open Food Facts mapping', () => {
  it('maps a product to a food row', () => {
    const f = toFood(nutella)
    expect(f).toMatchObject({
      source: 'off',
      barcode: '3017624010701',
      name: 'Nutella',
      brand: 'Ferrero',
      kcal_100g: 539,
      protein_100g: 6.3,
      carbs_100g: 57.5,
      fat_100g: 30.9,
      salt_100g: 0.11,
      fiber_100g: null,
    })
    expect(f.portions).toEqual([{ label: 'Whole pack', g: 400 }])
  })

  it('falls back to kJ when kcal is missing', () => {
    expect(kcalPer100({ 'energy-kj_100g': 418.4 })).toBe(100)
    expect(kcalPer100({ energy_100g: '2092' })).toBe(500)
    expect(kcalPer100({})).toBeNull()
  })

  it('cleans brands from search results', () => {
    expect(brandOf({ code: '1', brands: ['xx:chobani'] })).toBe('Chobani')
    expect(brandOf({ code: '1', brands: 'Ferrero, Nutella' })).toBe('Ferrero')
    expect(brandOf({ code: '1' })).toBeNull()
    expect(nameOf({ code: '1', product_name: '', generic_name: ' Yogurt ' })).toBe('Yogurt')
  })
})

describe('portions', () => {
  it('reads serving text', () => {
    expect(parseServing('1 serving (160 g)', 160)).toEqual({ label: '1 serving', g: 160 })
    expect(parseServing('2 biscuits (25 g)', null)).toEqual({ label: '2 biscuits', g: 25 })
    expect(parseServing('30g', '30')).toEqual({ label: '1 serving', g: 30 })
    expect(parseServing('1 slice', null)).toBeNull()
  })

  it('adds the whole pack only when it is a different, edible amount', () => {
    expect(portionsFrom({ serving_size: '1 pot (125 g)', serving_quantity: 125, product_quantity: 125 })).toEqual([{ label: '1 pot', g: 125 }])
    expect(portionsFrom({ product_quantity: 5000 })).toEqual([])
    expect(portionsFrom({ product_quantity: 330, product_quantity_unit: 'ml' })).toEqual([{ label: 'Whole pack', g: 330 }])
  })
})

describe('nutrition', () => {
  it('scales per-100 g values', () => {
    expect(forGrams(toFood(nutella) as never, 15)).toEqual({ kcal: 81, protein_g: 0.9, carbs_g: 8.6, fat_g: 4.6, fiber_g: null })
  })

  it('totals a day', () => {
    const t = totals([
      { kcal: 81, protein_g: 0.9, carbs_g: 8.6, fat_g: 4.6, fiber_g: null },
      { kcal: 138, protein_g: 13.8, carbs_g: 6.2, fat_g: 6.4, fiber_g: 0.5 },
    ])
    expect(t).toEqual({ kcal: 219, protein_g: 14.7, carbs_g: 14.8, fat_g: 11, fiber_g: 0.5 })
  })

  it('describes amounts', () => {
    expect(amountText(160, '1 serving', 160)).toBe('1 serving (160 g)')
    expect(amountText(320, '1 serving', 160)).toBe('2 × 1 serving (320 g)')
    expect(amountText(62.4)).toBe('62 g')
    expect(amountText(null)).toBe('')
  })

  it('guesses the meal from the time', () => {
    expect(mealFor(new Date(2026, 0, 1, 7, 30))).toBe('breakfast')
    expect(mealFor(new Date(2026, 0, 1, 12, 0))).toBe('lunch')
    expect(mealFor(new Date(2026, 0, 1, 16, 0))).toBe('snack')
    expect(mealFor(new Date(2026, 0, 1, 19, 45))).toBe('dinner')
    expect(mealFor(new Date(2026, 0, 1, 23, 0))).toBe('snack')
  })
})

describe('barcodes', () => {
  it('checks the check digit', () => {
    expect(validBarcode('3017624010701')).toBe(true)
    expect(validBarcode('3017624010702')).toBe(false)
    expect(validBarcode('96385074')).toBe(true) // EAN-8
    expect(validBarcode('036000291452')).toBe(true) // UPC-A
    expect(validBarcode('12345')).toBe(false)
  })

  it('stores UPC-A in its 13-digit form', () => {
    expect(normaliseBarcode('036000291452')).toBe('0036000291452')
    expect(normaliseBarcode(' 3017624010701\n')).toBe('3017624010701')
  })

  it('derives a stable UUID from a barcode, the same for everyone', async () => {
    const a = await foodIdFor('3017624010701')
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(await foodIdFor('3017624010701')).toBe(a)
    expect(await foodIdFor('96385074')).not.toBe(a)
  })
})
