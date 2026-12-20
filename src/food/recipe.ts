import type { RecipeStep } from '../db/types'

/**
 * Whether a step sounds like the oven part: bake, oven, roast, preheat, a temperature
 * in degrees, or the Croatian peći / pećnica / ispeći / pečeno. Only a starting guess;
 * the step's oven toggle has the last word.
 */
export function looksLikeBaking(text: string): boolean {
  return /\b(bake[sd]?|baking|oven|roast(ed|ing)?|preheat|broil|grill)\b|\d+\s*°|(^|[^\p{L}])(is|za|pre|u)?pe[cćč]/iu.test(text)
}

/** The step's oven flag: what you set, or the guess from its text. */
export const isBake = (s: RecipeStep) => s.bake ?? looksLikeBaking(s.text)

/** Steps worth saving: trimmed, blanks dropped, the oven flag fixed in place. */
export const cleanSteps = (steps: RecipeStep[]): RecipeStep[] =>
  steps.flatMap((s) => {
    const text = s.text.trim()
    return text ? [{ text, bake: isBake({ ...s, text }) }] : []
  })

/**
 * One ingredient per line, plain text. Pasted into Todoist's Add task, it offers to
 * add each line as its own task.
 */
export const shoppingList = (rows: { name: string; amount: string }[]): string =>
  rows.map((r) => (r.amount ? `${r.name} – ${r.amount}` : r.name)).join('\n')
