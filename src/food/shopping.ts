import { amountText } from './nutrition'

/** One ingredient to buy. Several of the same food are merged by `mergeItems`. */
export interface ShoppingItem {
  food_id: string
  name: string
  grams: number
  portion_label: string | null
  portion_g: number | null
}

/** A Todoist task as far as sending cares. */
export interface TaskLike {
  id: string
  content: string
  description?: string | null
}

export interface SendPlan {
  create: { content: string; description: string }[]
  update: { id: string; content: string; description: string }[]
}

/**
 * The same food twice becomes one item with the amounts added. A shared portion
 * ("1 medium") is kept; mixed ones fall back to grams.
 */
export function mergeItems(items: ShoppingItem[]): ShoppingItem[] {
  const out = new Map<string, ShoppingItem>()
  for (const i of items) {
    const prev = out.get(i.food_id)
    if (!prev) {
      out.set(i.food_id, { ...i })
      continue
    }
    const same = prev.portion_label != null && prev.portion_label === i.portion_label
    out.set(i.food_id, {
      ...prev,
      grams: prev.grams + i.grams,
      portion_label: same ? prev.portion_label : null,
      portion_g: same ? prev.portion_g : null,
    })
  }
  return [...out.values()]
}

export const lineFor = (i: ShoppingItem) => {
  const amount = amountText(i.grams, i.portion_label, i.portion_g ?? undefined)
  return amount ? `${i.name} – ${amount}` : i.name
}

/* The task's description carries what the app needs to add to it later. */

const TAG = 'workout-log'
const TAG_RE = /\[workout-log ([^\]]*)\]/

export function tagFor(i: ShoppingItem): string {
  const parts = [`food=${encodeURIComponent(i.food_id)}`, `g=${Math.round(i.grams * 10) / 10}`]
  if (i.portion_label) parts.push(`portion=${encodeURIComponent(i.portion_label)}`, `portion_g=${i.portion_g ?? ''}`)
  return `Added from Workout Log. Sending it again adds to the amount.\n[${TAG} ${parts.join(' ')}]`
}

/** The food and amount a task was made for, or null for tasks the app didn't make. */
export function readTag(description: string | null | undefined): Omit<ShoppingItem, 'name'> | null {
  const m = description?.match(TAG_RE)
  if (!m) return null
  const kv = Object.fromEntries(
    m[1]
      .split(' ')
      .map((p) => p.split('='))
      .filter((p) => p.length === 2)
      .map(([k, v]) => [k, decodeURIComponent(v)]),
  )
  const grams = Number(kv.g)
  if (!kv.food || !Number.isFinite(grams)) return null
  const pg = Number(kv.portion_g)
  return { food_id: kv.food, grams, portion_label: kv.portion || null, portion_g: kv.portion && Number.isFinite(pg) && pg > 0 ? pg : null }
}

/**
 * What to do in Todoist: a food that already has an open task gets its amount raised;
 * anything else becomes a new task. Ticked-off tasks aren't open, so buying something
 * and sending it again starts fresh.
 */
export function planSend(items: ShoppingItem[], open: TaskLike[]): SendPlan {
  const byFood = new Map<string, { task: TaskLike; had: Omit<ShoppingItem, 'name'> }>()
  for (const task of open) {
    const had = readTag(task.description)
    if (had && !byFood.has(had.food_id)) byFood.set(had.food_id, { task, had })
  }
  const plan: SendPlan = { create: [], update: [] }
  for (const item of mergeItems(items)) {
    const found = byFood.get(item.food_id)
    if (!found) {
      plan.create.push({ content: lineFor(item), description: tagFor(item) })
      continue
    }
    const [total] = mergeItems([{ ...found.had, name: item.name }, item])
    plan.update.push({ id: found.task.id, content: lineFor(total), description: tagFor(total) })
  }
  return plan
}
