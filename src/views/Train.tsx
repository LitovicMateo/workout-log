import { useState } from 'preact/hooks'
import type { ComponentType } from 'preact'
import { useCatalog, unknownExercise } from '../exercises/catalog'
import {
  activeWorkoutId,
  createRoutine,
  deleteRoutine,
  move,
  removeRoutineItem,
  routine,
  routines,
  startWorkout,
  updateRoutine,
  updateRoutineItem,
  type RoutineSummary,
} from '../db/strength'
import { db } from '../db/local'
import { useLive } from '../db/queries'
import { go, href } from '../lib/router'
import { IconBike, IconTrain, IconWalk } from '../icons'
import { useNow } from '../lib/rest'
import { duration } from '../calc/format'
import type { Routine, RoutineExercise, Workout } from '../db/types'


/* ---------- Train tab ---------- */

export function Train() {
  const activeId = useLive(activeWorkoutId, [], null as string | null)
  const active = useLive(() => (activeId ? db.workouts.get(activeId) : Promise.resolve(undefined)), [activeId], undefined as Workout | undefined)
  const list = useLive(routines, [], null as RoutineSummary[] | null)
  const { catalog } = useCatalog()
  const [busy, setBusy] = useState(false)

  async function start(routineId?: string) {
    if (busy) return
    setBusy(true)
    go('workout', await startWorkout(routineId))
  }

  async function newRoutine() {
    go('routine', await createRoutine())
  }

  const name = (id: string) => catalog?.byId.get(id)?.name ?? unknownExercise(id).name

  return (
    <div class="stack">
      {active ? (
        <ActiveCard workout={active} />
      ) : (
        <button class="btn primary red big-btn" onClick={() => start()} disabled={busy}>
          Start empty workout
        </button>
      )}

      <section class="stack">
        <div class="section-head">
          <h2>Routines</h2>
          <button class="btn small" onClick={newRoutine}>
            + New
          </button>
        </div>
        {list && list.length === 0 && (
          <p class="muted">Save the workouts you repeat, such as Push, Pull and Legs. Starting one fills in the exercises and sets.</p>
        )}
        {list?.map((r) => (
          <div key={r.id} class="card routine-card">
            <a href={href('routine', r.id)} class="routine-text">
              <b>{r.name}</b>
              <span class="muted">{r.exerciseIds.length ? r.exerciseIds.map(name).join(', ') : 'No exercises yet'}</span>
            </a>
            <button class="btn small red-outline" onClick={() => start(r.id)} disabled={busy || !!active || !r.exerciseIds.length}>
              Start
            </button>
          </div>
        ))}
      </section>

      <a class="btn" href={href('exercises')}>
        Browse 887 exercises
      </a>

      <h2 class="section-title">Cardio</h2>
      <Tile tone="blue" Icon={IconBike} title="Stationary bike" text="Time, distance and console kcal. The app works out average watts." to={href('cardio', 'bike')} />
      <Tile tone="ink" Icon={IconWalk} title="Walk" text="Time and distance. Calories from the ACSM walking equation." to={href('cardio', 'walk')} />
    </div>
  )
}

function ActiveCard({ workout }: { workout: Workout }) {
  const now = useNow()
  return (
    <a class="card active-card" href={href('workout', workout.id)}>
      <span class="tile-icon">
        <IconTrain />
      </span>
      <span class="routine-text">
        <b>{workout.title ?? 'Workout'} in progress</b>
        <span class="muted">{duration((now - Date.parse(workout.started_at)) / 1000)} so far. Tap to continue.</span>
      </span>
    </a>
  )
}

function Tile(props: { tone: string; Icon: ComponentType; title: string; text: string; to: string }) {
  const { tone, Icon, title, text, to } = props
  return (
    <a class={`card tile link ${tone}`} href={to}>
      <div class="tile-icon">
        <Icon />
      </div>
      <div>
        <h2>{title}</h2>
        <p class="muted">{text}</p>
      </div>
    </a>
  )
}

/* ---------- Routine editor ---------- */

export function RoutineEditor({ id }: { id: string }) {
  const data = useLive(() => routine(id), [id], undefined as { routine: Routine; items: RoutineExercise[] } | null | undefined)
  const active = useLive(activeWorkoutId, [], null as string | null)
  const { catalog } = useCatalog()
  const [confirm, setConfirm] = useState(false)

  if (data === undefined || !catalog) return <div class="empty">Loading…</div>
  if (data === null) return <div class="empty"><h2>Routine not found</h2></div>
  const { routine: r, items } = data

  async function onDelete() {
    if (!confirm) return setConfirm(true)
    await deleteRoutine(id)
    go('train')
  }

  return (
    <div class="stack">
      <label class="field" for="r-name">
        <span>Routine name</span>
        <input id="r-name" key={`name:${r.name}`} defaultValue={r.name} onChange={(e) => updateRoutine(r, { name: e.currentTarget.value.trim() || 'Routine' })} />
      </label>

      {items.map((it, i) => {
        const ex = catalog.byId.get(it.exercise_id) ?? unknownExercise(it.exercise_id)
        return (
          <section key={it.id} class="card ex-card">
            <div class="ex-head">
              <a class="ex-name" href={href('exercise', ex.id)}>
                {ex.name}
              </a>
              <div class="ex-tools">
                <button class="mini" aria-label="Move up" disabled={i === 0} onClick={() => move('routine_exercises', items, i, -1)}>↑</button>
                <button class="mini" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move('routine_exercises', items, i, 1)}>↓</button>
                <button class="mini" aria-label="Remove exercise" onClick={() => removeRoutineItem(it)}>✕</button>
              </div>
            </div>
            <div class="grid3">
              <label class="field" for={`rs-${it.id}`}>
                <span>Sets</span>
                <input id={`rs-${it.id}`} key={`s:${it.target_sets}`} inputMode="numeric" defaultValue={String(it.target_sets ?? '')} onChange={(e) => updateRoutineItem(it, { target_sets: clampInt(e.currentTarget.value, 1, 12) })} />
              </label>
              <label class="field" for={`rr-${it.id}`}>
                <span>Reps</span>
                <input id={`rr-${it.id}`} key={`r:${it.target_reps}`} defaultValue={it.target_reps ?? ''} placeholder="8-12" onChange={(e) => updateRoutineItem(it, { target_reps: e.currentTarget.value.trim() || null })} />
              </label>
              <label class="field" for={`rk-${it.id}`}>
                <span>Start kg</span>
                <input id={`rk-${it.id}`} key={`k:${it.target_weight_kg}`} inputMode="decimal" defaultValue={it.target_weight_kg != null ? String(it.target_weight_kg) : ''} placeholder="last time" onChange={(e) => updateRoutineItem(it, { target_weight_kg: parseNum(e.currentTarget.value) })} />
              </label>
            </div>
          </section>
        )
      })}

      <a class="btn" href={href('exercises', `r:${id}`)}>
        + Add exercises
      </a>
      <button class="btn primary red" disabled={!items.length || !!active} onClick={async () => go('workout', await startWorkout(id))}>
        {active ? 'Finish your current workout first' : 'Start this routine'}
      </button>
      <button class={`btn ${confirm ? 'danger' : 'ghost'}`} onClick={onDelete}>
        {confirm ? 'Tap again to delete routine' : 'Delete routine'}
      </button>
    </div>
  )
}

function parseNum(s: string): number | null {
  const v = Number(s.trim().replace(',', '.'))
  return s.trim() && Number.isFinite(v) && v >= 0 ? v : null
}

function clampInt(s: string, min: number, max: number): number | null {
  const v = parseNum(s)
  return v == null ? null : Math.min(max, Math.max(min, Math.round(v)))
}
