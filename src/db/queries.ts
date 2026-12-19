import { useEffect, useState } from 'preact/hooks'
import { liveQuery } from 'dexie'
import { db, localDate } from './local'
import { getCurrentUser } from './write'
import type { BodyMetric, Cardio, Profile, Workout } from './types'
import { DEFAULT_EFFICIENCY } from '../calc/bike'

/** Re-runs a Dexie query whenever the tables it reads change. */
export function useLive<T>(query: () => Promise<T>, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial)
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (v) => setValue(() => v),
      error: (e) => console.error(e),
    })
    return () => sub.unsubscribe()
  }, deps)
  return value
}

const alive = <T extends { deleted_at?: string | null }>(r: T | undefined): r is T => !!r && !r.deleted_at

export async function getProfile(): Promise<Profile> {
  const user_id = getCurrentUser()
  const p = await db.profile.get(user_id)
  return p && !p.deleted_at
    ? p
    : { user_id, updated_at: '', bike_efficiency: DEFAULT_EFFICIENCY, units: 'metric' }
}

/** The latest weight on or before a local date (default: today). */
export async function latestWeight(onOrBefore = localDate()): Promise<BodyMetric | undefined> {
  return db.body_metrics
    .where('measured_on')
    .belowOrEqual(onOrBefore)
    .reverse()
    .filter((r) => !r.deleted_at)
    .first()
}

export async function weightOn(date: string): Promise<BodyMetric | undefined> {
  return db.body_metrics.where('measured_on').equals(date).filter((r) => !r.deleted_at).first()
}

export type Activity = Workout & { cardio?: Cardio; stats?: StrengthStats }

/** Workouts newest first, each with its cardio details. */
export async function activities(sinceIso?: string): Promise<Activity[]> {
  const coll = sinceIso
    ? db.workouts.where('started_at').aboveOrEqual(sinceIso)
    : db.workouts.orderBy('started_at')
  // A strength workout with no duration is still in progress: not history yet.
  const workouts = (await coll.reverse().toArray()).filter((w) => alive(w) && !(w.kind === 'strength' && w.duration_s === 0))
  const cardio = await db.cardio.bulkGet(workouts.map((w) => w.id))
  const stats = await strengthStats(workouts.filter((w) => w.kind === 'strength').map((w) => w.id))
  return workouts.map((w, i) => ({ ...w, cardio: alive(cardio[i]) ? cardio[i] : undefined, stats: stats.get(w.id) }))
}

export interface StrengthStats {
  exercises: number
  sets: number
  volumeKg: number
}

/** Completed sets and volume (kg × reps) per strength workout. */
async function strengthStats(ids: string[]): Promise<Map<string, StrengthStats>> {
  const out = new Map<string, StrengthStats>()
  if (!ids.length) return out
  const wes = (await db.workout_exercises.where('workout_id').anyOf(ids).toArray()).filter(alive)
  const sets = (await db.sets.where('workout_exercise_id').anyOf(wes.map((w) => w.id)).toArray()).filter(
    (s) => alive(s) && s.done !== false,
  )
  const weToWorkout = new Map(wes.map((w) => [w.id, w.workout_id]))
  for (const id of ids) out.set(id, { exercises: 0, sets: 0, volumeKg: 0 })
  for (const we of wes) out.get(we.workout_id)!.exercises++
  for (const s of sets) {
    const st = out.get(weToWorkout.get(s.workout_exercise_id)!)!
    st.sets++
    st.volumeKg += (s.weight_kg ?? 0) * (s.reps ?? 0)
  }
  return out
}

export async function activity(id: string): Promise<Activity | undefined> {
  const w = await db.workouts.get(id)
  if (!alive(w)) return undefined
  const c = await db.cardio.get(id)
  return { ...w, cardio: alive(c) ? c : undefined }
}

/** Monday 00:00 of the current local week. */
export function weekStart(d = new Date()): Date {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7))
  return s
}
