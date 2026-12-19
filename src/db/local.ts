import Dexie, { type Table } from 'dexie'
import type {
  BodyMetric,
  Cardio,
  CustomExercise,
  Food,
  FoodLogEntry,
  OutboxItem,
  Profile,
  Recipe,
  RecipeItem,
  Routine,
  RoutineExercise,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from './types'

/**
 * The phone's own database and the app's source of truth. Screens read and
 * write here; sync (next build step) pushes the outbox to Supabase and pulls
 * rows changed since `meta.lastPull`.
 */
class LocalDB extends Dexie {
  profile!: Table<Profile, string>
  body_metrics!: Table<BodyMetric, string>
  foods!: Table<Food, string>
  food_log!: Table<FoodLogEntry, string>
  recipes!: Table<Recipe, string>
  recipe_items!: Table<RecipeItem, string>
  exercises_custom!: Table<CustomExercise, string>
  routines!: Table<Routine, string>
  routine_exercises!: Table<RoutineExercise, string>
  workouts!: Table<Workout, string>
  workout_exercises!: Table<WorkoutExercise, string>
  sets!: Table<WorkoutSet, string>
  cardio!: Table<Cardio, string>
  outbox!: Table<OutboxItem, number>
  meta!: Table<{ key: string; value: unknown }, string>

  constructor() {
    super('workout-log')
    this.version(1).stores({
      profile: 'user_id',
      body_metrics: 'id, measured_on, updated_at',
      foods: 'id, barcode, name, updated_at',
      food_log: 'id, log_date, food_id, updated_at',
      exercises_custom: 'id, name, updated_at',
      routines: 'id, updated_at',
      routine_exercises: 'id, routine_id, updated_at',
      workouts: 'id, started_at, kind, updated_at',
      workout_exercises: 'id, workout_id, exercise_id, updated_at',
      sets: 'id, workout_exercise_id, updated_at',
      cardio: 'workout_id, updated_at',
      outbox: '++seq, table',
      meta: 'key',
    })
    // Saved meals. Only new tables: existing data is untouched by the upgrade.
    this.version(2).stores({
      recipes: 'id, updated_at',
      recipe_items: 'id, recipe_id, food_id, updated_at',
    })
  }
}

export const db = new LocalDB()

/** Local calendar date, never UTC: a late snack stays on the right day. */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Number of local changes not yet pushed to Supabase. */
export const pendingCount = () => db.outbox.count()

/** Wipes everything on this device (used on sign-out). */
export async function clearLocal(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
  })
}
