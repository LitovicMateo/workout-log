import type { Food, FoodLogEntry, Meal, Portion } from '../db/types'

export const MEALS: { id: Meal; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snacks' },
]

export const mealLabel = (m: Meal) => MEALS.find((x) => x.id === m)!.label

/** A sensible meal for the time of day; you can always change it. */
export function mealFor(d = new Date()): Meal {
  const h = d.getHours() + d.getMinutes() / 60
  if (h >= 4 && h < 11) return 'breakfast'
  if (h >= 11 && h < 15) return 'lunch'
  if (h >= 17 && h < 22) return 'dinner'
  return 'snack'
}

export interface Nutrients {
  kcal: number
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  fiber_g: number | null
}

const scaled = (per100: number | null | undefined, grams: number, digits: number) =>
  per100 == null ? null : round((per100 * grams) / 100, digits)

/** Nutrients for an amount of a food, rounded the way labels are. */
export function forGrams(food: Pick<Food, 'kcal_100g' | 'protein_100g' | 'carbs_100g' | 'fat_100g' | 'fiber_100g'>, grams: number): Nutrients {
  return {
    kcal: scaled(food.kcal_100g, grams, 0) ?? 0,
    protein_g: scaled(food.protein_100g, grams, 1),
    carbs_g: scaled(food.carbs_100g, grams, 1),
    fat_g: scaled(food.fat_100g, grams, 1),
    fiber_g: scaled(food.fiber_100g, grams, 1),
  }
}

export function totals(entries: Pick<FoodLogEntry, 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g'>[]): Nutrients {
  const sum = (f: (e: (typeof entries)[number]) => number | null | undefined) =>
    round(entries.reduce((s, e) => s + (f(e) ?? 0), 0), 1)
  return {
    kcal: Math.round(entries.reduce((s, e) => s + e.kcal, 0)),
    protein_g: sum((e) => e.protein_g),
    carbs_g: sum((e) => e.carbs_g),
    fat_g: sum((e) => e.fat_g),
    fiber_g: sum((e) => e.fiber_g),
  }
}

/** Energy from the macros (4/4/9, fibre 2), to sanity-check a label. */
export const kcalFromMacros = (p: number, c: number, f: number, fiber = 0) => p * 4 + (c - fiber) * 4 + f * 9 + fiber * 2

/**
 * Open Food Facts serving text to a portion: "1 serving (160 g)" + 160 → {label: "1 serving", g: 160}.
 * Without a gram figure there is no portion, because we can't scale it.
 */
export function parseServing(size?: string | null, quantity?: number | string | null): Portion | null {
  let g = Number(quantity)
  const text = (size ?? '').trim()
  if (!(g > 0)) {
    const m = text.match(/(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i)
    g = m ? Number(m[1].replace(',', '.')) : NaN
  }
  if (!(g > 0) || g > 5000) return null
  let label = text.replace(/\s*\(([^)]*)\)\s*$/, '').trim()
  if (!label || /^\d+(?:[.,]\d+)?\s*(g|ml)$/i.test(label)) label = '1 serving'
  return { label, g: round(g, 1) }
}

/** Portion choices for a product: its serving, plus the whole pack when it's small enough to eat. */
export function portionsFrom(p: { serving_size?: string | null; serving_quantity?: number | string | null; product_quantity?: number | string | null; product_quantity_unit?: string | null }): Portion[] {
  const out: Portion[] = []
  const serving = parseServing(p.serving_size, p.serving_quantity)
  if (serving) out.push(serving)
  const pack = Number(p.product_quantity)
  const unit = (p.product_quantity_unit ?? 'g').toLowerCase()
  if (pack > 0 && pack <= 1000 && (unit === 'g' || unit === 'ml') && pack !== serving?.g) out.push({ label: 'Whole pack', g: round(pack, 1) })
  return out
}

/** Check digit test for EAN-13, EAN-8, UPC-A and GTIN-14, which weeds out misreads. */
export function validBarcode(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false
  const digits = [...code].map(Number)
  const check = digits.pop()!
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === check
}

/** UPC-E (8 digits starting 0 or 1) is checked by the scanner itself; this tidies what we store. */
export function normaliseBarcode(raw: string): string {
  const code = raw.replace(/\D/g, '')
  // A UPC-A is an EAN-13 with a leading zero; Open Food Facts stores the 13-digit form.
  return code.length === 12 ? '0' + code : code
}

export function round(x: number, digits = 0): number {
  const f = 10 ** digits
  return Math.round(x * f) / f
}

/** "62 g" / "1 serving (160 g)" / "2 × Whole pack (800 g)" */
export function amountText(grams: number | null | undefined, portion?: string | null, portionG?: number): string {
  if (grams == null) return portion ?? ''
  const g = `${round(grams, grams < 10 ? 1 : 0)} g`
  if (!portion) return g
  const n = portionG ? round(grams / portionG, 2) : 1
  return `${n === 1 ? '' : `${n} × `}${portion} (${g})`
}
