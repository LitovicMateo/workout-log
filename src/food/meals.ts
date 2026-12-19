// Pure meal maths: amounts, ingredients and totals. No database, so it's unit tested.
import type { Food, LoggedItem, Portion } from '../db/types'
import { forGrams, round, type Nutrients } from './nutrition'

/** What an amount field shows: a quantity of a portion (unit ≥ 0) or of grams (unit −1). */
export interface AmountState {
  unit: number
  qty: string
}

/**
 * Where an amount starts: the grams you had before, shown in the portion you used if the
 * food still has it; otherwise a real serving (or a pack small enough to be one); else 100 g.
 */
export function startAmount(food: Pick<Food, 'portions'>, grams?: number | null, portionLabel?: string | null): AmountState {
  if (grams != null && grams > 0) {
    const i = food.portions.findIndex((p) => p.label === portionLabel)
    return i >= 0 ? { unit: i, qty: String(round(grams / food.portions[i].g, 2)) } : { unit: -1, qty: String(round(grams, 1)) }
  }
  const first = food.portions.findIndex((p) => p.label !== 'Whole pack' || p.g <= 250)
  return first >= 0 ? { unit: first, qty: '1' } : { unit: -1, qty: '100' }
}

/** "1,5" and "1.5" both work; anything else is 0. */
export const parseQty = (s: string) => {
  const n = Number(s.trim().replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function gramsOf(food: Pick<Food, 'portions'>, a: AmountState): { grams: number; portion_label: string | null } {
  const p: Portion | undefined = food.portions[a.unit]
  const q = parseQty(a.qty)
  return { grams: round(p ? q * p.g : q, 1), portion_label: p?.label ?? null }
}

/** Switching units keeps the grams when going to grams, and starts at one portion otherwise. */
export function switchUnit(food: Pick<Food, 'portions'>, a: AmountState, unit: number): AmountState {
  const { grams } = gramsOf(food, a)
  return { unit, qty: unit < 0 ? String(round(grams || 100, 1)) : '1' }
}

export function itemFor(food: Food, grams: number, portion_label: string | null): LoggedItem {
  return {
    food_id: food.id,
    name: food.brand ? `${food.name} · ${food.brand}` : food.name,
    grams: round(grams, 1),
    portion_label,
    ...forGrams(food, grams),
  }
}

/** A meal's totals. Missing macros on one ingredient don't blank the sum: they count as 0. */
export function sumItems(items: LoggedItem[]): Nutrients & { grams: number } {
  const sum = (k: 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g') =>
    items.some((i) => i[k] != null) ? round(items.reduce((s, i) => s + (i[k] ?? 0), 0), 1) : null
  return {
    kcal: Math.round(items.reduce((s, i) => s + i.kcal, 0)),
    protein_g: sum('protein_g'),
    carbs_g: sum('carbs_g'),
    fat_g: sum('fat_g'),
    fiber_g: sum('fiber_g'),
    grams: round(items.reduce((s, i) => s + i.grams, 0), 1),
  }
}

/** How often each food was eaten, counting the ingredients inside logged meals too. */
export function usageCounts(entries: { food_id?: string | null; items?: LoggedItem[] | null; deleted_at?: string | null }[]): Map<string, number> {
  const counts = new Map<string, number>()
  const add = (id: string) => counts.set(id, (counts.get(id) ?? 0) + 1)
  for (const e of entries) {
    if (e.deleted_at) continue
    if (e.food_id) add(e.food_id)
    for (const i of e.items ?? []) add(i.food_id)
  }
  return counts
}
