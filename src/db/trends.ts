import { db, localDate } from './local'
import { activities, weightOn, type Activity } from './queries'
import { save } from './write'
import { workoutDetail, isDone } from './strength'
import type { FoodLogEntry } from './types'
import { shiftDays, STRONG_HEADER, strongDate, strongDuration, toCsv, type WeighIn } from '../trends/aggregate'

const alive = <T extends { deleted_at?: string | null }>(r: T | undefined): r is T => !!r && !r.deleted_at
const midnight = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toISOString()
}

export interface TrendData {
  /** Includes 60 days before the range, so the smoothed trend has settled by its start. */
  weighIns: WeighIn[]
  food: FoodLogEntry[]
  acts: (Activity & { date: string })[]
  /** Completed sets of finished strength workouts in the range. */
  sets: { exercise_id: string; set_type: string }[]
  /** The first day anything was logged, ever, so a new user's averages aren't diluted by empty months. */
  since: string | null
}

async function firstLogged(): Promise<string | null> {
  const [w, f, m] = await Promise.all([
    db.workouts.orderBy('started_at').filter(alive).first(),
    db.food_log.orderBy('log_date').filter(alive).first(),
    db.body_metrics.orderBy('measured_on').filter(alive).first(),
  ])
  const dates = [w && localDate(new Date(w.started_at)), f?.log_date, m?.measured_on].filter((d): d is string => !!d)
  return dates.length ? dates.sort()[0] : null
}

export async function loadTrends(from: string, to: string): Promise<TrendData> {
  const [metrics, food, acts, since] = await Promise.all([
    db.body_metrics.where('measured_on').between(shiftDays(from, -60), to, true, true).toArray(),
    db.food_log.where('log_date').between(from, to, true, true).toArray(),
    activities(midnight(from)),
    firstLogged(),
  ])
  const inRange = acts.map((a) => ({ ...a, date: localDate(new Date(a.started_at)) })).filter((a) => a.date >= from && a.date <= to)

  const strengthIds = inRange.filter((a) => a.kind === 'strength').map((a) => a.id)
  const wes = strengthIds.length ? (await db.workout_exercises.where('workout_id').anyOf(strengthIds).toArray()).filter(alive) : []
  const exOf = new Map(wes.map((w) => [w.id, w.exercise_id]))
  const sets = wes.length
    ? (await db.sets.where('workout_exercise_id').anyOf(wes.map((w) => w.id)).toArray()).filter((s) => alive(s) && isDone(s))
    : []

  return {
    weighIns: metrics.filter(alive).map((m) => ({ date: m.measured_on, kg: m.weight_kg })),
    food: food.filter(alive),
    acts: inRange.reverse(), // oldest first, for charts
    sets: sets.map((s) => ({ exercise_id: exOf.get(s.workout_exercise_id)!, set_type: s.set_type })),
    since,
  }
}

/** The last 30 days of weigh-ins, for the sparkline on Today. */
export async function recentWeighIns(days = 30): Promise<WeighIn[]> {
  const to = localDate()
  const rows = await db.body_metrics.where('measured_on').between(shiftDays(to, -days - 60), to, true, true).toArray()
  return rows.filter(alive).map((m) => ({ date: m.measured_on, kg: m.weight_kg }))
}

/* ---------- Export ---------- */

/**
 * Strength history in Strong's CSV columns: one row per completed set. Weights are kg,
 * distances km; warm-up sets are numbered "W", as Strong shows them.
 */
export async function strongCsv(exerciseName: (id: string) => string): Promise<string> {
  const ws = (await db.workouts.where('kind').equals('strength').toArray())
    .filter((w) => alive(w) && w.duration_s > 0)
    .sort((a, b) => a.started_at.localeCompare(b.started_at))
  const rows: (string | number | null | undefined)[][] = [STRONG_HEADER]
  for (const w of ws) {
    const d = await workoutDetail(w.id)
    if (!d) continue
    for (const { we, sets } of d.blocks) {
      let n = 0
      for (const s of sets.filter(isDone)) {
        const order = s.set_type === 'warmup' ? 'W' : String(++n)
        rows.push([
          strongDate(w.started_at),
          w.title ?? 'Workout',
          strongDuration(w.duration_s),
          exerciseName(we.exercise_id),
          order,
          s.weight_kg ?? '',
          s.reps ?? '',
          s.distance_m != null ? Math.round(s.distance_m) / 1000 : '',
          s.duration_s ?? '',
          we.notes ?? '',
          w.notes ?? '',
          s.rpe ?? '',
        ])
      }
    }
  }
  return toCsv(rows)
}

export async function cardioCsv(): Promise<string> {
  const acts = (await activities()).filter((a) => a.cardio).reverse()
  return toCsv([
    ['Date', 'Activity', 'Minutes', 'Distance (km)', 'Average W', 'Speed (km/h)', 'Console kcal', 'Active kcal', 'Gross kcal', 'Climb (m)', 'Avg HR', 'Steps', 'Notes'],
    ...acts.map((a) => {
      const c = a.cardio!
      return [
        strongDate(a.started_at),
        c.modality === 'stationary_bike' ? 'Stationary bike' : 'Walk',
        Math.round((a.duration_s / 60) * 10) / 10,
        Math.round(c.distance_m) / 1000,
        c.avg_watts != null ? Math.round(c.avg_watts) : '',
        c.avg_speed_kmh != null ? Math.round(c.avg_speed_kmh * 10) / 10 : '',
        c.console_kcal ?? '',
        a.kcal_active != null ? Math.round(a.kcal_active) : '',
        a.kcal_gross != null ? Math.round(a.kcal_gross) : '',
        c.elevation_gain_m ?? '',
        c.avg_hr ?? '',
        c.steps ?? '',
        a.notes ?? '',
      ]
    }),
  ])
}

export async function foodCsv(): Promise<string> {
  const rows = (await db.food_log.orderBy('log_date').toArray()).filter(alive).sort((a, b) => a.eaten_at.localeCompare(b.eaten_at))
  return toCsv([
    ['Date', 'Meal', 'Food', 'Grams', 'Portion', 'kcal', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Fibre (g)'],
    ...rows.map((e) => [e.log_date, e.meal, e.name, e.grams ?? '', e.portion_label ?? '', e.kcal, e.protein_g ?? '', e.carbs_g ?? '', e.fat_g ?? '', e.fiber_g ?? '']),
  ])
}

export async function weightCsv(): Promise<string> {
  const rows = (await db.body_metrics.orderBy('measured_on').toArray()).filter(alive)
  return toCsv([['Date', 'Weight (kg)', 'Body fat (%)'], ...rows.map((m) => [m.measured_on, m.weight_kg, m.body_fat_pct ?? ''])])
}

/** Hands a file to the share sheet where there is one (iPhone), else downloads it. */
export async function saveFile(name: string, text: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  // A byte-order mark makes Excel read the file as UTF-8 (accents, "×").
  const file = new File(['\ufeff' + text], name, { type: 'text/csv' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'downloaded'
}

/** One weigh-in a day: a second one the same day replaces the first. */
export async function logWeight(kg: number, date = localDate()): Promise<void> {
  const existing = await weightOn(date)
  await save({ table: 'body_metrics', row: { ...(existing ?? {}), id: existing?.id ?? crypto.randomUUID(), measured_on: date, weight_kg: kg, deleted_at: null } })
}
