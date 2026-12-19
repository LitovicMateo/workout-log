import { localDate } from '../db/local'
import type { Meal } from '../db/types'
import { mealFor } from './nutrition'

/** Which day and meal the add-food screens log into. Set by the Food tab before you go there. */
export interface FoodTarget {
  date: string
  meal: Meal
}

const KEY = 'workout-log-food-target'

export function getTarget(): FoodTarget {
  try {
    const t = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as FoodTarget | null
    if (t?.date && t.meal) return t
  } catch {
    /* fall back */
  }
  return { date: localDate(), meal: mealFor() }
}

export function setTarget(t: FoodTarget) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(t))
  } catch {
    /* private mode: defaults are fine */
  }
}

/** "Today", "Yesterday", or "Tue 16 Dec". */
export function dayName(date: string): string {
  const today = new Date()
  const y = new Date()
  y.setDate(y.getDate() - 1)
  if (date === localDate(today)) return 'Today'
  if (date === localDate(y)) return 'Yesterday'
  const [yy, mm, dd] = date.split('-').map(Number)
  return new Date(yy, mm - 1, dd).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + n))
}
