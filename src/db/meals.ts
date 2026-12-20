import { db, localDate } from './local'
import { remove, save, type Change } from './write'
import { eatenAt } from './food'
import type { Food, LoggedItem, Meal, Recipe, RecipeItem, RecipeStep } from './types'
import { itemFor, sumItems, usageCounts } from '../food/meals'
import { byName } from '../lib/text'

const live = <T extends { deleted_at?: string | null }>(r: T | undefined): r is T => !!r && !r.deleted_at
const byPos = (a: { position?: number | null }, b: { position?: number | null }) => (a.position ?? 0) - (b.position ?? 0)

/* ---------- Favorites ---------- */

export async function setFavorite(food: Food, favorite: boolean): Promise<void> {
  await save({ table: 'foods', row: { ...food, favorite } })
}

export async function favoriteFoods(): Promise<Food[]> {
  const all = await db.foods.filter((f) => !!f.favorite && !f.deleted_at).toArray()
  return all.sort(byName)
}

/** Foods you eat most (last 90 days, meal ingredients included) that aren't starred yet. */
export async function suggestedFavorites(limit = 6): Promise<Food[]> {
  const since = localDate(new Date(Date.now() - 90 * 86400000))
  const counts = usageCounts(await db.food_log.where('log_date').aboveOrEqual(since).toArray())
  const ids = [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([id]) => id)
  const foods = await db.foods.bulkGet(ids)
  return foods.filter((f): f is Food => live(f) && !f.favorite).slice(0, limit)
}

/** The amount you had last time, per food, for starting amounts. */
export async function lastAmounts(): Promise<Map<string, { grams: number; portion_label: string | null }>> {
  const since = localDate(new Date(Date.now() - 180 * 86400000))
  const entries = (await db.food_log.where('log_date').aboveOrEqual(since).toArray()).filter((e) => !e.deleted_at)
  entries.sort((a, b) => a.eaten_at.localeCompare(b.eaten_at)) // oldest first: later ones overwrite
  const out = new Map<string, { grams: number; portion_label: string | null }>()
  for (const e of entries) {
    if (e.food_id && e.grams != null) out.set(e.food_id, { grams: e.grams, portion_label: e.portion_label ?? null })
    for (const i of e.items ?? []) out.set(i.food_id, { grams: i.grams, portion_label: i.portion_label })
  }
  return out
}

/* ---------- Saved meals ---------- */

export interface Ingredient extends RecipeItem {
  food: Food
}

export interface SavedMeal {
  recipe: Recipe
  items: Ingredient[]
}

async function withFoods(items: RecipeItem[]): Promise<Ingredient[]> {
  const foods = await db.foods.bulkGet(items.map((i) => i.food_id))
  // A food deleted since still belongs to the meal: its numbers are what you saved.
  return items.flatMap((i, n) => (foods[n] ? [{ ...i, food: foods[n]! }] : []))
}

export async function savedMeals(): Promise<SavedMeal[]> {
  const recipes = (await db.recipes.toArray()).filter(live)
  const items = (await db.recipe_items.where('recipe_id').anyOf(recipes.map((r) => r.id)).toArray()).filter(live)
  const all = await withFoods(items)
  return recipes
    .sort((a, b) => byPos(a, b) || byName(a, b))
    .map((recipe) => ({ recipe, items: all.filter((i) => i.recipe_id === recipe.id).sort(byPos) }))
}

export async function savedMeal(id: string): Promise<SavedMeal | null> {
  const recipe = await db.recipes.get(id)
  if (!live(recipe)) return null
  const items = (await db.recipe_items.where('recipe_id').equals(id).toArray()).filter(live).sort(byPos)
  return { recipe, items: await withFoods(items) }
}

/** The meal as it would be logged with its saved amounts. */
export const loggedItems = (m: SavedMeal): LoggedItem[] => m.items.map((i) => itemFor(i.food, i.grams, i.portion_label ?? null))

export const mealTotals = (m: SavedMeal) => sumItems(loggedItems(m))

export interface MealDraft {
  id?: string
  name: string
  notes?: string | null
  items: { id?: string; food_id: string; grams: number; portion_label: string | null }[]
  /** Left out: keep the steps it has. */
  steps?: RecipeStep[]
  /** Left out: keep the tags it has. */
  tags?: string[]
}

/** Saves the meal and its ingredients in one go; ingredients you removed are deleted. */
export async function saveMeal(draft: MealDraft): Promise<string> {
  const id = draft.id ?? crypto.randomUUID()
  const existing = await db.recipes.get(id)
  const before = (await db.recipe_items.where('recipe_id').equals(id).toArray()).filter(live)
  const keep = new Set(draft.items.map((i) => i.id).filter(Boolean))
  const now = new Date().toISOString()
  const changes: Change[] = [
    { table: 'recipes', row: {
        ...(existing ?? {}),
        id,
        name: draft.name.trim(),
        notes: draft.notes?.trim() || null,
        steps: draft.steps === undefined ? (existing?.steps ?? null) : draft.steps.length ? draft.steps : null,
        tags: draft.tags === undefined ? (existing?.tags ?? null) : draft.tags.length ? draft.tags : null,
        deleted_at: null,
      },
    },
    ...draft.items.map((i, position) => ({
      table: 'recipe_items' as const,
      row: { ...(before.find((b) => b.id === i.id) ?? {}), id: i.id ?? crypto.randomUUID(), recipe_id: id, food_id: i.food_id, position, grams: i.grams, portion_label: i.portion_label, deleted_at: null },
    })),
    ...before.filter((b) => !keep.has(b.id)).map((b) => ({ table: 'recipe_items' as const, row: { ...b, deleted_at: now } })),
  ]
  await save(...changes)
  return id
}

export async function deleteMeal(id: string): Promise<void> {
  const now = new Date().toISOString()
  const items = (await db.recipe_items.where('recipe_id').equals(id).toArray()).filter(live)
  const recipe = await db.recipes.get(id)
  if (!recipe) return
  await save({ table: 'recipes', row: { ...recipe, deleted_at: now } }, ...items.map((i) => ({ table: 'recipe_items' as const, row: { ...i, deleted_at: now } })))
}

/* ---------- Logging a meal ---------- */

/**
 * One diary entry for the whole meal, with the ingredients inside it, so the day stays
 * readable and editing the saved meal later never rewrites what you ate before.
 */
export async function logMeal(
  meal: { id: string | null; name: string },
  items: LoggedItem[],
  slot: Meal,
  date: string,
  entryId?: string,
): Promise<string> {
  const existing = entryId ? await db.food_log.get(entryId) : undefined
  const id = existing?.id ?? crypto.randomUUID()
  const t = sumItems(items)
  await save({
    table: 'food_log',
    row: {
      ...(existing ?? {}),
      id,
      eaten_at: existing && existing.log_date === date && existing.meal === slot ? existing.eaten_at : eatenAt(date, slot),
      log_date: date,
      meal: slot,
      food_id: null,
      recipe_id: meal.id,
      name: meal.name,
      grams: t.grams,
      portion_label: null,
      kcal: t.kcal,
      protein_g: t.protein_g,
      carbs_g: t.carbs_g,
      fat_g: t.fat_g,
      fiber_g: t.fiber_g,
      items,
      deleted_at: null,
    },
  })
  return id
}

export const deleteMealEntry = (id: string) => remove('food_log', id)
