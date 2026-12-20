// Row shapes mirror supabase/schema.sql. Units are SI: kg, m, s, g, kcal.
// Timestamps are ISO strings; dates are local 'YYYY-MM-DD'.

export interface Synced {
  user_id: string
  updated_at: string
  deleted_at?: string | null
}

export interface Row extends Synced {
  id: string
}

export interface Profile extends Synced {
  sex?: 'male' | 'female' | null
  birth_date?: string | null
  height_cm?: number | null
  kcal_target?: number | null
  protein_g?: number | null
  carbs_g?: number | null
  fat_g?: number | null
  bike_efficiency: number
  units: 'metric' | 'imperial'
}

export interface BodyMetric extends Row {
  measured_on: string
  weight_kg: number
  body_fat_pct?: number | null
}

export interface Portion {
  label: string
  g: number
}

export interface Food extends Row {
  source: 'off' | 'custom'
  barcode?: string | null
  name: string
  brand?: string | null
  image_url?: string | null
  kcal_100g?: number | null
  protein_100g?: number | null
  carbs_100g?: number | null
  sugars_100g?: number | null
  fat_100g?: number | null
  sat_fat_100g?: number | null
  fiber_100g?: number | null
  salt_100g?: number | null
  portions: Portion[]
  off_raw?: unknown
  /** Starred: shown first when adding food or building a meal. */
  favorite?: boolean
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export interface FoodLogEntry extends Row {
  eaten_at: string
  log_date: string
  meal: Meal
  food_id?: string | null
  name: string
  grams?: number | null
  portion_label?: string | null
  kcal: number
  protein_g?: number | null
  carbs_g?: number | null
  fat_g?: number | null
  fiber_g?: number | null
  /** Set when the entry is a saved meal; items is what went into it that time. */
  recipe_id?: string | null
  items?: LoggedItem[] | null
}

/** One ingredient of a logged meal, frozen at logging time. */
export interface LoggedItem {
  food_id: string
  name: string
  grams: number
  portion_label: string | null
  kcal: number
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  fiber_g: number | null
}

/** A saved meal ("recipe" in the database, so it never gets confused with breakfast/lunch). */
/** One cooking step. `bake` marks the oven part, highlighted on the recipe page. */
export interface RecipeStep {
  text: string
  bake?: boolean
}

export interface Recipe extends Row {
  name: string
  notes?: string | null
  position?: number | null
  steps?: RecipeStep[] | null
  tags?: string[] | null
}

export interface RecipeItem extends Row {
  recipe_id: string
  food_id: string
  position: number
  grams: number
  portion_label?: string | null
}

export type Tracking =
  | 'weight_reps'
  | 'reps'
  | 'weighted_bodyweight'
  | 'assisted_bodyweight'
  | 'duration'
  | 'distance_duration'

export interface CustomExercise extends Synced {
  id: string
  name: string
  category?: string | null
  equipment?: string | null
  primary_muscles: string[]
  secondary_muscles: string[]
  tracking: Tracking
  met?: number | null
  instructions?: string[] | null
}

export interface Routine extends Row {
  name: string
  notes?: string | null
  position?: number | null
}

export interface RoutineExercise extends Row {
  routine_id: string
  exercise_id: string
  position: number
  superset?: number | null
  target_sets?: number | null
  target_reps?: string | null
  target_weight_kg?: number | null
  rest_s?: number | null
}

export type WorkoutKind = 'strength' | 'bike' | 'walk' | 'other'
export type KcalMethod = 'met' | 'acsm_walk' | 'bike_console' | 'manual'

export interface Workout extends Row {
  kind: WorkoutKind
  title?: string | null
  routine_id?: string | null
  started_at: string
  duration_s: number
  rpe?: number | null
  body_weight_kg?: number | null
  kcal_gross?: number | null
  kcal_active?: number | null
  kcal_method?: KcalMethod | null
  met?: number | null
  met_code?: string | null
  notes?: string | null
}

export interface WorkoutExercise extends Row {
  workout_id: string
  exercise_id: string
  position: number
  superset?: number | null
  notes?: string | null
}

export type SetType = 'warmup' | 'normal' | 'drop' | 'failure'

export interface WorkoutSet extends Row {
  workout_exercise_id: string
  position: number
  set_type: SetType
  weight_kg?: number | null
  reps?: number | null
  rpe?: number | null
  duration_s?: number | null
  distance_m?: number | null
  /** False while a set is planned but not yet ticked. Missing means done. */
  done?: boolean
}

export interface Cardio extends Synced {
  workout_id: string
  modality: 'stationary_bike' | 'walk'
  distance_m: number
  console_kcal?: number | null
  avg_watts?: number | null
  avg_speed_kmh?: number | null
  level?: number | null
  cadence_rpm?: number | null
  avg_hr?: number | null
  elevation_gain_m?: number | null
  steps?: number | null
}

/** Tables that sync with Supabase, in an order that satisfies foreign keys on push. */
/** One library for the whole family (migration 007); every other table is private. */
export const SHARED_TABLES: ReadonlySet<string> = new Set(['foods', 'recipes', 'recipe_items'])

export const SYNCED_TABLES = [
  'profile',
  'body_metrics',
  'foods',
  'recipes',
  'recipe_items',
  'food_log',
  'exercises_custom',
  'routines',
  'routine_exercises',
  'workouts',
  'workout_exercises',
  'sets',
  'cardio',
] as const
export type SyncedTable = (typeof SYNCED_TABLES)[number]

/** A local change waiting to be pushed. */
export interface OutboxItem {
  seq?: number
  table: SyncedTable
  key: string
  queued_at: string
}

/** Primary key of a row in a synced table. */
export function keyOf(table: SyncedTable, row: object): string {
  const r = row as Record<string, unknown>
  return (table === 'profile' ? r.user_id : table === 'cardio' ? r.workout_id : r.id) as string
}
