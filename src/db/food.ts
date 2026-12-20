import { db, localDate } from './local'
import { remove, save } from './write'
import type { Food, FoodLogEntry, Meal } from './types'
import { forGrams } from '../food/nutrition'
import { lookupBarcode, toFood, type OffProduct } from '../food/off'
import { byName, matchesAll } from '../lib/text'

const now = () => new Date().toISOString()
const live = <T extends { deleted_at?: string | null }>(r: T | undefined): r is T => !!r && !r.deleted_at

/**
 * A food with a barcode gets an id derived from the barcode (a name-based UUID). Foods
 * are one catalog shared by the family, so the same product scanned on any phone, by
 * anyone, is the same row instead of a sync conflict.
 */
export async function foodIdFor(barcode: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`workout-log:food:${barcode}`))).slice(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x50 // version 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // RFC 4122 variant
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * The id for a product: the one this phone already has for that barcode (a deleted one
 * comes back as the same row), else the one derived from the barcode.
 */
export async function barcodeFoodId(barcode: string): Promise<string> {
  const rows = await db.foods.where('barcode').equals(barcode).toArray()
  const have = rows.find((r) => !r.deleted_at) ?? rows[0]
  return have?.id ?? foodIdFor(barcode)
}

export async function foodByBarcode(code: string): Promise<Food | undefined> {
  const rows = await db.foods.where('barcode').equals(code).toArray()
  return rows.find((r) => !r.deleted_at)
}

export const getFood = async (id: string) => {
  const f = await db.foods.get(id)
  return live(f) ? f : undefined
}

/** Saves a scanned or searched product; a food you already have (and may have corrected) is kept. */
export async function saveOffProduct(p: OffProduct): Promise<string> {
  const id = await barcodeFoodId(p.code)
  const existing = await db.foods.get(id)
  if (live(existing)) return id
  await save({ table: 'foods', row: { ...toFood(p), id, deleted_at: null } })
  return id
}

export type FoodDraft = Omit<Food, 'id' | 'user_id' | 'updated_at'> & { id?: string }

export async function saveFood(draft: FoodDraft): Promise<string> {
  const id = draft.id ?? (draft.barcode ? await barcodeFoodId(draft.barcode) : crypto.randomUUID())
  const existing = await db.foods.get(id)
  await save({ table: 'foods', row: { ...(existing ?? {}), ...draft, id, deleted_at: null } })
  return id
}

/**
 * Changes only a food's name and brand. Entries already in the log keep the name they
 * were logged with; a re-scan keeps yours, since a food you have isn't overwritten.
 */
export async function renameFood(food: Food, name: string, brand: string): Promise<void> {
  const n = name.trim()
  if (!n) return
  await save({ table: 'foods', row: { ...food, name: n, brand: brand.trim() || null } })
}

export const deleteFood = (id: string) => remove('foods', id)

/* ---------- The log ---------- */

export async function dayLog(date: string): Promise<FoodLogEntry[]> {
  const rows = await db.food_log.where('log_date').equals(date).toArray()
  return rows.filter((r) => !r.deleted_at).sort((a, b) => a.eaten_at.localeCompare(b.eaten_at))
}

export const getEntry = async (id: string) => {
  const e = await db.food_log.get(id)
  return live(e) ? e : undefined
}

const MEAL_TIME: Record<Meal, [number, number]> = { breakfast: [8, 0], lunch: [12, 30], snack: [15, 30], dinner: [19, 0] }

/** Now for today; a typical time of that meal for another day. */
export function eatenAt(date: string, meal: Meal): string {
  if (date === localDate()) return now()
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = MEAL_TIME[meal]
  return new Date(y, m - 1, d, h, min).toISOString()
}

export interface Amount {
  grams: number
  portion_label: string | null
}

export async function logFood(food: Food, amount: Amount, meal: Meal, date: string, entryId?: string): Promise<string> {
  const existing = entryId ? await db.food_log.get(entryId) : undefined
  const id = existing?.id ?? crypto.randomUUID()
  const keepTime = existing && existing.log_date === date && existing.meal === meal
  await save({
    table: 'food_log',
    row: {
      ...(existing ?? {}),
      id,
      eaten_at: keepTime ? existing.eaten_at : eatenAt(date, meal),
      log_date: date,
      meal,
      food_id: food.id,
      name: food.brand ? `${food.name} · ${food.brand}` : food.name,
      grams: amount.grams,
      portion_label: amount.portion_label,
      ...forGrams(food, amount.grams),
      deleted_at: null,
    },
  })
  return id
}

/** Calories without a food: a restaurant meal, a drink at a friend's. */
export async function quickAdd(name: string, kcal: number, macros: { protein_g: number | null; carbs_g: number | null; fat_g: number | null }, meal: Meal, date: string, entryId?: string) {
  const existing = entryId ? await db.food_log.get(entryId) : undefined
  await save({
    table: 'food_log',
    row: {
      ...(existing ?? {}),
      id: existing?.id ?? crypto.randomUUID(),
      eaten_at: existing && existing.log_date === date && existing.meal === meal ? existing.eaten_at : eatenAt(date, meal),
      log_date: date,
      meal,
      food_id: null,
      name: name.trim() || 'Quick add',
      grams: null,
      portion_label: null,
      kcal: Math.round(kcal),
      ...macros,
      fiber_g: null,
      deleted_at: null,
    },
  })
}

export const deleteEntry = (id: string) => remove('food_log', id)

/** Copies a meal (or a whole day) to another day, e.g. the same breakfast as yesterday. */
export async function copyEntries(entries: FoodLogEntry[], date: string, meal?: Meal) {
  if (!entries.length) return
  await save(
    ...entries.map((e) => ({
      table: 'food_log' as const,
      row: { ...e, id: crypto.randomUUID(), log_date: date, meal: meal ?? e.meal, eaten_at: eatenAt(date, meal ?? e.meal), deleted_at: null },
    })),
  )
}

/* ---------- Finding foods ---------- */

export interface RecentFood {
  food: Food
  last: Amount
  count: number
}

/** Foods you've logged lately, most recent first, with the amount you had last time. */
export async function recentFoods(limit = 30): Promise<RecentFood[]> {
  const since = new Date(Date.now() - 90 * 86400000)
  const entries = await db.food_log.where('log_date').aboveOrEqual(localDate(since)).toArray()
  entries.sort((a, b) => b.eaten_at.localeCompare(a.eaten_at))
  const seen = new Map<string, { last: Amount; count: number }>()
  for (const e of entries) {
    if (e.deleted_at) continue
    // Ingredients of a logged meal count as eating that food too.
    const uses = e.food_id && e.grams != null ? [{ id: e.food_id, grams: e.grams, portion_label: e.portion_label ?? null }] : (e.items ?? []).map((i) => ({ id: i.food_id, grams: i.grams, portion_label: i.portion_label }))
    for (const u of uses) {
      const s = seen.get(u.id)
      if (s) s.count++
      else seen.set(u.id, { last: { grams: u.grams, portion_label: u.portion_label }, count: 1 })
    }
  }
  const ids = [...seen.keys()].slice(0, limit)
  const foods = await db.foods.bulkGet(ids)
  return foods.flatMap((f) => (live(f) ? [{ food: f, ...seen.get(f.id)! }] : []))
}

/** Your saved foods matching every word typed, by name or brand. "cokolada" finds "Čokolada". */
export async function searchLocal(q: string, limit = 30): Promise<Food[]> {
  if (!q.trim()) return []
  const hits = await db.foods
    .filter((f) => !f.deleted_at && matchesAll(`${f.name} ${f.brand ?? ''} ${f.barcode ?? ''}`, q))
    .limit(limit)
    .toArray()
  return hits.sort(byName)
}

export type BarcodeResult = { id: string } | { missing: 'not-found' | 'offline' }

/** Your saved food first, then Open Food Facts (saving what it finds). Throws OffError on network trouble. */
export async function resolveBarcode(code: string): Promise<BarcodeResult> {
  const local = await foodByBarcode(code)
  if (local) return { id: local.id }
  if (!navigator.onLine) return { missing: 'offline' }
  const res = await lookupBarcode(code)
  if (!res.found) return { missing: 'not-found' }
  return { id: await saveOffProduct(res.product) }
}
