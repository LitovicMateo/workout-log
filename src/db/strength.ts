import { db, localDate } from './local'
import { latestWeight } from './queries'
import { remove, save, type Change } from './write'
import type { Routine, RoutineExercise, Workout, WorkoutExercise, WorkoutSet } from './types'
import { e1rm, metFor, strengthKcal } from '../calc/strength'

const ACTIVE_KEY = 'activeWorkout'
const uuid = () => crypto.randomUUID()
const now = () => new Date().toISOString()
const alive = <T extends { deleted_at?: string | null }>(r: T | undefined): r is T => !!r && !r.deleted_at
export const isDone = (s: WorkoutSet) => s.done !== false
const byPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position

/* ---------- Reading ---------- */

export interface ExerciseBlock {
  we: WorkoutExercise
  sets: WorkoutSet[]
}
export interface WorkoutDetail {
  workout: Workout
  blocks: ExerciseBlock[]
}

export async function workoutDetail(id: string): Promise<WorkoutDetail | null> {
  const workout = await db.workouts.get(id)
  if (!alive(workout)) return null
  const wes = (await db.workout_exercises.where('workout_id').equals(id).toArray()).filter(alive).sort(byPos)
  const sets = (await db.sets.where('workout_exercise_id').anyOf(wes.map((w) => w.id)).toArray()).filter(alive)
  return {
    workout,
    blocks: wes.map((we) => ({ we, sets: sets.filter((s) => s.workout_exercise_id === we.id).sort(byPos) })),
  }
}

/** A workout is in progress until it is finished with a duration. */
export const inProgress = (w: Workout) => w.kind === 'strength' && w.duration_s === 0

export async function activeWorkoutId(): Promise<string | null> {
  const id = (await db.meta.get(ACTIVE_KEY))?.value as string | undefined
  if (!id) return null
  const w = await db.workouts.get(id)
  return alive(w) && inProgress(w) ? id : null
}

export interface Session {
  workout: Workout
  sets: WorkoutSet[]
}

/** Finished sessions that include an exercise, newest first, with their completed sets. */
export async function exerciseHistory(exerciseId: string, excludeWorkoutId?: string): Promise<Session[]> {
  const wes = (await db.workout_exercises.where('exercise_id').equals(exerciseId).toArray()).filter(
    (we) => alive(we) && we.workout_id !== excludeWorkoutId,
  )
  const workouts = await db.workouts.bulkGet(wes.map((we) => we.workout_id))
  const sets = (await db.sets.where('workout_exercise_id').anyOf(wes.map((we) => we.id)).toArray()).filter(
    (s) => alive(s) && isDone(s),
  )
  const sessions: Session[] = []
  wes.forEach((we, i) => {
    const w = workouts[i]
    if (!alive(w) || inProgress(w)) return
    const mine = sets.filter((s) => s.workout_exercise_id === we.id).sort(byPos)
    if (mine.length) sessions.push({ workout: w, sets: mine })
  })
  return sessions.sort((a, b) => b.workout.started_at.localeCompare(a.workout.started_at))
}

export interface Previous {
  /** Sets from the most recent earlier session, by position. */
  sets: WorkoutSet[]
  /** Best estimated 1RM from all earlier sessions; a set beating it is a record. */
  bestE1rm: number
}

export async function previousFor(exerciseIds: string[], workout: Workout): Promise<Record<string, Previous>> {
  const out: Record<string, Previous> = {}
  for (const id of new Set(exerciseIds)) {
    const earlier = (await exerciseHistory(id, workout.id)).filter((s) => s.workout.started_at < workout.started_at)
    out[id] = {
      sets: earlier[0]?.sets ?? [],
      bestE1rm: Math.max(0, ...earlier.flatMap((s) => s.sets.map((x) => e1rm(x.weight_kg, x.reps)))),
    }
  }
  return out
}

export async function usedExerciseIds(): Promise<Set<string>> {
  const wes = (await db.workout_exercises.toArray()).filter(alive)
  return new Set(wes.map((w) => w.exercise_id))
}

/* ---------- Workouts ---------- */

/** Starts a workout, from a routine if given. Resumes the one in progress instead, if any. */
export async function startWorkout(routineId?: string): Promise<string> {
  const active = await activeWorkoutId()
  if (active) return active

  const id = uuid()
  const routine = routineId ? await db.routines.get(routineId) : undefined
  const items = routine ? (await routineItems(routine.id)) : []
  const changes: Change[] = [
    {
      table: 'workouts',
      row: {
        id,
        kind: 'strength',
        title: routine?.name ?? null,
        routine_id: routine?.id ?? null,
        started_at: now(),
        duration_s: 0,
        deleted_at: null,
      } satisfies Partial<Workout>,
    },
  ]
  items.forEach((item, i) => {
    const weId = uuid()
    changes.push({ table: 'workout_exercises', row: { id: weId, workout_id: id, exercise_id: item.exercise_id, position: i, superset: item.superset ?? null, deleted_at: null } })
    for (let k = 0; k < Math.max(1, item.target_sets ?? 1); k++)
      changes.push({ table: 'sets', row: newSet(weId, k, { weight_kg: item.target_weight_kg ?? null }) })
  })
  await save(...changes)
  await db.meta.put({ key: ACTIVE_KEY, value: id })
  return id
}

function newSet(weId: string, position: number, extra: Partial<WorkoutSet> = {}): Partial<WorkoutSet> {
  return { id: uuid(), workout_exercise_id: weId, position, set_type: 'normal', done: false, deleted_at: null, ...extra }
}

/** Adds exercises at the end, each with as many sets as last time (at least one). */
export async function addExercises(workoutId: string, exerciseIds: string[], finished: boolean): Promise<void> {
  const existing = (await db.workout_exercises.where('workout_id').equals(workoutId).toArray()).filter(alive)
  let pos = existing.reduce((m, w) => Math.max(m, w.position + 1), 0)
  const changes: Change[] = []
  for (const exId of exerciseIds) {
    const weId = uuid()
    const last = (await exerciseHistory(exId, workoutId))[0]
    changes.push({ table: 'workout_exercises', row: { id: weId, workout_id: workoutId, exercise_id: exId, position: pos++, deleted_at: null } })
    const count = Math.min(Math.max(last?.sets.length ?? 1, 1), 8)
    for (let k = 0; k < count; k++) changes.push({ table: 'sets', row: newSet(weId, k, { done: finished }) })
  }
  if (changes.length) await save(...changes)
}

export async function addSet(block: ExerciseBlock, finished: boolean) {
  const pos = block.sets.reduce((m, s) => Math.max(m, s.position + 1), 0)
  await save({ table: 'sets', row: newSet(block.we.id, pos, { done: finished }) })
}

/** Merges into the stored row, so two quick edits (type a value, tap the tick) can't undo each other. */
export async function updateSet(set: WorkoutSet, patch: Partial<WorkoutSet>) {
  const current = (await db.sets.get(set.id)) ?? set
  await save({ table: 'sets', row: { ...current, ...patch } })
}

export const removeSet = (set: WorkoutSet) => remove('sets', set.id)

export async function removeExercise(block: ExerciseBlock) {
  const t = now()
  await save(
    { table: 'workout_exercises', row: { ...block.we, deleted_at: t } },
    ...block.sets.map((s) => ({ table: 'sets' as const, row: { ...s, deleted_at: t } })),
  )
}

/** Swaps an exercise with its neighbour. Works for workout and routine items alike. */
export async function move<T extends { id: string; position: number }>(
  table: 'workout_exercises' | 'routine_exercises',
  items: T[],
  index: number,
  dir: -1 | 1,
) {
  const other = items[index + dir]
  const item = items[index]
  if (!other || !item) return
  await save({ table, row: { ...item, position: other.position } }, { table, row: { ...other, position: item.position } })
}

export interface FinishInput {
  durationS: number
  metCode: string
  rpe: number | null
  title: string | null
  notes: string | null
}

/** Drops unticked sets and empty exercises, then stores duration and calories. */
export async function finishWorkout(detail: WorkoutDetail, input: FinishInput): Promise<void> {
  const t = now()
  const changes: Change[] = []
  for (const b of detail.blocks) {
    const done = b.sets.filter(isDone)
    for (const s of b.sets) if (!isDone(s)) changes.push({ table: 'sets', row: { ...s, deleted_at: t } })
    if (!done.length) changes.push({ table: 'workout_exercises', row: { ...b.we, deleted_at: t } })
  }
  const day = new Date(detail.workout.started_at)
  const weight = (await latestWeight(localDate(day)))?.weight_kg ?? detail.workout.body_weight_kg ?? null
  const m = metFor(input.metCode)
  const kcal = weight ? strengthKcal(m.met, weight, input.durationS) : null
  changes.push({
    table: 'workouts',
    row: {
      ...detail.workout,
      duration_s: Math.max(60, Math.round(input.durationS)),
      title: input.title,
      notes: input.notes,
      rpe: input.rpe,
      met: m.met,
      met_code: m.code,
      body_weight_kg: weight,
      kcal_gross: kcal ? Math.round(kcal.gross * 10) / 10 : null,
      kcal_active: kcal ? Math.round(kcal.active * 10) / 10 : null,
      kcal_method: 'met',
    } satisfies Workout,
  })
  await save(...changes)
  await clearActive(detail.workout.id)
}

export async function discardWorkout(detail: WorkoutDetail): Promise<void> {
  const t = now()
  await save(
    { table: 'workouts', row: { ...detail.workout, deleted_at: t } },
    ...detail.blocks.flatMap((b) => [
      { table: 'workout_exercises' as const, row: { ...b.we, deleted_at: t } },
      ...b.sets.map((s) => ({ table: 'sets' as const, row: { ...s, deleted_at: t } })),
    ]),
  )
  await clearActive(detail.workout.id)
}

async function clearActive(id: string) {
  const cur = (await db.meta.get(ACTIVE_KEY))?.value
  if (cur === id) await db.meta.delete(ACTIVE_KEY)
}


/* ---------- Routines ---------- */

export interface RoutineSummary extends Routine {
  exerciseIds: string[]
}

export async function routines(): Promise<RoutineSummary[]> {
  const list = (await db.routines.toArray()).filter(alive)
  const items = (await db.routine_exercises.toArray()).filter(alive)
  return list
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name))
    .map((r) => ({ ...r, exerciseIds: items.filter((i) => i.routine_id === r.id).sort(byPos).map((i) => i.exercise_id) }))
}

export async function routineItems(routineId: string): Promise<RoutineExercise[]> {
  return (await db.routine_exercises.where('routine_id').equals(routineId).toArray()).filter(alive).sort(byPos)
}

export async function routine(id: string): Promise<{ routine: Routine; items: RoutineExercise[] } | null> {
  const r = await db.routines.get(id)
  return alive(r) ? { routine: r, items: await routineItems(id) } : null
}

export async function createRoutine(): Promise<string> {
  const id = uuid()
  const count = (await db.routines.toArray()).filter(alive).length
  await save({ table: 'routines', row: { id, name: 'New routine', notes: null, position: count, deleted_at: null } })
  return id
}

export async function addRoutineExercises(routineId: string, exerciseIds: string[]) {
  const items = await routineItems(routineId)
  let pos = items.reduce((m, i) => Math.max(m, i.position + 1), 0)
  await save(
    ...exerciseIds.map((exercise_id) => ({
      table: 'routine_exercises' as const,
      row: { id: uuid(), routine_id: routineId, exercise_id, position: pos++, target_sets: 3, target_reps: '8-12', rest_s: 90, deleted_at: null },
    })),
  )
}

export const updateRoutine = (r: Routine, patch: Partial<Routine>) => save({ table: 'routines', row: { ...r, ...patch } })
export const updateRoutineItem = (i: RoutineExercise, patch: Partial<RoutineExercise>) =>
  save({ table: 'routine_exercises', row: { ...i, ...patch } })
export const removeRoutineItem = (i: RoutineExercise) => remove('routine_exercises', i.id)

export async function deleteRoutine(id: string) {
  const t = now()
  const r = await db.routines.get(id)
  if (!r) return
  const items = await routineItems(id)
  await save({ table: 'routines', row: { ...r, deleted_at: t } }, ...items.map((i) => ({ table: 'routine_exercises' as const, row: { ...i, deleted_at: t } })))
}

/* ---------- Custom exercises ---------- */

export async function createCustomExercise(input: { name: string; primary: string; equipment: string; tracking: string }): Promise<string> {
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'exercise'
  const id = `custom_${slug}_${uuid().slice(0, 6)}`
  await save({
    table: 'exercises_custom',
    row: {
      id,
      name: input.name.trim(),
      category: 'strength',
      equipment: input.equipment,
      primary_muscles: input.primary ? [input.primary] : [],
      secondary_muscles: [],
      tracking: input.tracking,
      met: null,
      instructions: [],
      deleted_at: null,
    },
  })
  return id
}
