import { useState } from 'preact/hooks'
import { useCatalog, unknownExercise, isHeavyLower, type Catalog, type Exercise } from '../exercises/catalog'
import { columns, fromInput, setText, titleCase, toInput, usesWeight } from '../exercises/format'
import {
  addSet,
  discardWorkout,
  finishWorkout,
  inProgress,
  isDone,
  move,
  previousFor,
  removeExercise,
  removeSet,
  routineItems,
  updateSet,
  workoutDetail,
  type ExerciseBlock,
  type Previous,
  type WorkoutDetail,
} from '../db/strength'
import { latestWeight, useLive } from '../db/queries'
import { localDate } from '../db/local'
import { e1rm, metFor, STRENGTH_METS, strengthKcal, suggestMet } from '../calc/strength'
import { duration, int, num } from '../calc/format'
import { startRest, stopRest, useNow } from '../lib/rest'
import { go, href } from '../lib/router'
import type { RoutineExercise, SetType, Tracking, WorkoutSet } from '../db/types'

const NEXT_TYPE: Record<SetType, SetType> = { normal: 'warmup', warmup: 'drop', drop: 'failure', failure: 'normal' }

export function WorkoutView({ id }: { id: string }) {
  const detail = useLive(() => workoutDetail(id), [id], undefined as WorkoutDetail | null | undefined)
  const { catalog } = useCatalog()
  const [finishing, setFinishing] = useState(false)

  const exIds = detail?.blocks.map((b) => b.we.exercise_id).join(',') ?? ''
  const startedAt = detail?.workout.started_at
  const prev = useLive<Record<string, Previous>>(
    () => (detail ? previousFor(exIds.split(',').filter(Boolean), detail.workout) : Promise.resolve({} as Record<string, Previous>)),
    [exIds, startedAt],
    {} as Record<string, Previous>,
  )
  const routineId = detail?.workout.routine_id
  const targets = useLive(() => (routineId ? routineItems(routineId) : Promise.resolve([])), [routineId], [] as RoutineExercise[])

  if (detail === undefined || !catalog) return <div class="empty">Loading…</div>
  if (detail === null)
    return (
      <div class="empty">
        <h2>Workout not found</h2>
        <p class="muted">It was deleted, or hasn't synced to this phone yet.</p>
      </div>
    )

  const finished = !inProgress(detail.workout)
  const ex = (exId: string) => catalog.byId.get(exId) ?? unknownExercise(exId)

  return (
    <div class="stack workout">
      <WorkoutClock detail={detail} finished={finished} />

      {detail.blocks.length === 0 && (
        <div class="empty">
          <h2>No exercises yet</h2>
          <p class="muted">Add the exercises you're about to do. You can add more at any time.</p>
        </div>
      )}

      {detail.blocks.map((b, i) => (
        <ExerciseCard
          key={b.we.id}
          block={b}
          index={i}
          blocks={detail.blocks}
          ex={ex(b.we.exercise_id)}
          prev={prev[b.we.exercise_id]}
          targetReps={targets.find((t) => t.exercise_id === b.we.exercise_id)?.target_reps ?? null}
          finished={finished}
        />
      ))}

      <a class="btn" href={href('exercises', `w:${id}`)}>
        + Add exercises
      </a>

      {finishing ? (
        <FinishPanel detail={detail} catalog={catalog} onClose={() => setFinishing(false)} />
      ) : (
        <button class="btn primary red" onClick={() => setFinishing(true)}>
          {finished ? 'Workout details' : 'Finish workout'}
        </button>
      )}
    </div>
  )
}

function WorkoutClock({ detail, finished }: { detail: WorkoutDetail; finished: boolean }) {
  const now = useNow()
  const w = detail.workout
  const started = new Date(w.started_at)
  const done = detail.blocks.flatMap((b) => b.sets).filter(isDone).length
  const time = started.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  return (
    <div class="clock">
      <div>
        <b>{finished ? duration(w.duration_s) : duration((now - started.getTime()) / 1000)}</b>
        <span class="muted">{finished ? started.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + ` · ${time}` : `Started ${time}`}</span>
      </div>
      <div>
        <b>{done}</b>
        <span class="muted">sets done</span>
      </div>
      {finished && w.kcal_active != null && (
        <div>
          <b>{int(w.kcal_active)}</b>
          <span class="muted">active kcal</span>
        </div>
      )}
    </div>
  )
}

function ExerciseCard(props: {
  block: ExerciseBlock
  index: number
  blocks: ExerciseBlock[]
  ex: Exercise
  prev?: Previous
  targetReps: string | null
  finished: boolean
}) {
  const { block, index, blocks, ex, prev, targetReps, finished } = props
  const [confirm, setConfirm] = useState(false)
  const cols = columns(ex.tracking)
  let n = 0

  return (
    <section class="card ex-card">
      <div class="ex-head">
        <a href={href('exercise', ex.id)} class="ex-name">
          {ex.name}
        </a>
        <div class="ex-tools">
          <button class="mini" aria-label="Move up" disabled={index === 0} onClick={() => move('workout_exercises', blocks.map((b) => b.we), index, -1)}>
            ↑
          </button>
          <button class="mini" aria-label="Move down" disabled={index === blocks.length - 1} onClick={() => move('workout_exercises', blocks.map((b) => b.we), index, 1)}>
            ↓
          </button>
          <button
            class={`mini${confirm ? ' danger' : ''}`}
            aria-label={confirm ? 'Tap again to remove exercise' : 'Remove exercise'}
            onClick={() => (confirm ? removeExercise(block) : setConfirm(true))}
          >
            {confirm ? 'Remove?' : '✕'}
          </button>
        </div>
      </div>

      <div class="sets" style={{ '--cols': cols.length } as Record<string, number>}>
        <div class="set-row head" aria-hidden="true">
          <span>Set</span>
          <span>Previous</span>
          {cols.map(([, h]) => (
            <span key={h}>{h}</span>
          ))}
          <span>Done</span>
          <span />
        </div>
        {block.sets.map((s, i) => {
          if (s.set_type !== 'warmup') n++
          return (
            <SetRow
              key={s.id}
              set={s}
              label={s.set_type === 'warmup' ? 'W' : s.set_type === 'drop' ? 'D' : s.set_type === 'failure' ? 'F' : String(n)}
              cols={cols}
              tracking={ex.tracking}
              prevSet={prev?.sets[i]}
              targetReps={targetReps}
              best={prev?.bestE1rm ?? 0}
              finished={finished}
            />
          )
        })}
      </div>
      <button class="btn ghost small" onClick={() => addSet(block, finished)}>
        + Add set
      </button>
    </section>
  )
}

function SetRow(props: {
  set: WorkoutSet
  label: string
  cols: [keyof WorkoutSet, string][]
  tracking: Tracking
  prevSet?: WorkoutSet
  targetReps: string | null
  best: number
  finished: boolean
}) {
  const { set, label, cols, tracking, prevSet, targetReps, best, finished } = props
  const done = isDone(set)
  const targetFirst = targetReps ? parseInt(targetReps, 10) : NaN

  const placeholder = (field: keyof WorkoutSet) => {
    if (prevSet && prevSet[field] != null) return toInput(field, prevSet[field], tracking)
    if (field === 'reps' && targetReps) return targetReps
    return ''
  }

  function onTick(e: Event) {
    const patch: Partial<WorkoutSet> = { done: !done }
    if (!done) {
      // Read the boxes themselves: a value typed just before tapping the tick
      // may not have been saved yet, so `set` can be one render behind.
      const row = (e.currentTarget as HTMLElement).closest('.set-row')
      const inputs = row ? [...row.querySelectorAll('input')] : []
      // Ticking an empty set takes last time's numbers, as Strong and Hevy do.
      cols.forEach(([field], i) => {
        const typed = inputs[i] ? fromInput(field, inputs[i].value, tracking) : set[field]
        if (typed != null) {
          ;(patch as Record<string, unknown>)[field] = typed
          return
        }
        const fromPrev = prevSet?.[field]
        if (fromPrev != null) (patch as Record<string, unknown>)[field] = fromPrev
        else if (field === 'reps' && Number.isFinite(targetFirst)) patch.reps = targetFirst
      })
      if (!finished) startRest()
    }
    void updateSet(set, patch)
  }

  const isPr = done && usesWeight(tracking) && best > 0 && e1rm(set.weight_kg, set.reps) > best

  return (
    <div class={`set-row${done ? ' done' : ''}${isPr ? ' pr' : ''}`}>
      <button class={`set-type ${set.set_type}`} onClick={() => updateSet(set, { set_type: NEXT_TYPE[set.set_type] })} aria-label={`Set ${label}, type ${set.set_type}. Tap to change type`}>
        {label}
      </button>
      <span class="prev">{isPr ? 'Record' : prevSet ? setText(prevSet, tracking) || '–' : '–'}</span>
      {cols.map(([field, header]) => (
        <input
          key={`${set.id}:${String(field)}:${String(set[field] ?? '')}`}
          type="text"
          inputMode={field === 'reps' || field === 'duration_s' ? 'numeric' : 'decimal'}
          enterKeyHint="next"
          aria-label={`${header}, set ${label}`}
          defaultValue={toInput(field, set[field], tracking)}
          placeholder={placeholder(field)}
          onChange={(e) => updateSet(set, { [field]: fromInput(field, e.currentTarget.value, tracking) })}
        />
      ))}
      <button class={`check${done ? ' on' : ''}`} onClick={onTick} aria-pressed={done} aria-label={done ? `Set ${label} done` : `Mark set ${label} done`}>
        ✓
      </button>
      <button class="mini x" onClick={() => removeSet(set)} aria-label={`Remove set ${label}`}>
        ✕
      </button>
    </div>
  )
}

function FinishPanel({ detail, catalog, onClose }: { detail: WorkoutDetail; catalog: Catalog; onClose: () => void }) {
  const w = detail.workout
  const finished = !inProgress(w)
  const elapsedS = finished ? w.duration_s : (Date.now() - Date.parse(w.started_at)) / 1000
  const exs = detail.blocks.map((b) => catalog.byId.get(b.we.exercise_id) ?? unknownExercise(b.we.exercise_id))

  const [minutes, setMinutes] = useState(String(Math.max(1, Math.round(elapsedS / 60))))
  const [title, setTitle] = useState(w.title ?? defaultTitle(exs))
  const [rpe, setRpe] = useState(w.rpe ? String(w.rpe) : '')
  const [notes, setNotes] = useState(w.notes ?? '')
  const [metCode, setMetCode] = useState<string | null>(w.met_code ?? null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const weight = useLive(() => latestWeight(localDate(new Date(w.started_at))), [], undefined)

  const durationS = (num(minutes) ?? 0) * 60
  const doneSets = detail.blocks.flatMap((b, i) => b.sets.filter(isDone).map(() => exs[i]))
  const suggestion = suggestMet({
    durationS,
    rpe: num(rpe),
    sets: doneSets.map((e) => ({ bodyweight: !usesWeight(e.tracking), heavyLower: isHeavyLower(e) })),
  })
  const code = metCode ?? suggestion.code
  const kg = weight?.weight_kg ?? w.body_weight_kg ?? null
  const kcal = kg && durationS > 0 ? strengthKcal(metFor(code).met, kg, durationS) : null

  async function onSave() {
    if (busy || !doneSets.length || !(durationS > 0)) return
    setBusy(true)
    if (!finished) stopRest()
    await finishWorkout(detail, { durationS, metCode: code, rpe: num(rpe), title: title.trim() || null, notes: notes.trim() || null })
    go('history')
  }

  async function onDiscard() {
    if (!confirm) return setConfirm(true)
    await discardWorkout(detail)
    stopRest()
    go(finished ? 'history' : 'train')
  }

  return (
    <section class="card stack finish">
      <h2>{finished ? 'Workout details' : 'Finish workout'}</h2>
      <label class="field" for="f-title">
        <span>Name</span>
        <input id="f-title" value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
      </label>
      <div class="grid2">
        <label class="field" for="f-min">
          <span>Duration (min)</span>
          <input id="f-min" type="text" inputMode="numeric" value={minutes} onInput={(e) => setMinutes(e.currentTarget.value)} />
        </label>
        <label class="field" for="f-rpe">
          <span>Effort (RPE)</span>
          <select id="f-rpe" value={rpe} onChange={(e) => setRpe(e.currentTarget.value)}>
            <option value="">Not set</option>
            {[5, 6, 7, 8, 9, 10].map((x) => (
              <option key={x} value={String(x)}>
                {x}
                {x === 10 ? ', max' : x >= 9 ? ', very hard' : x >= 7 ? ', hard' : ', moderate'}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label class="field" for="f-met">
        <span>Session type, for calories</span>
        <select id="f-met" value={code} onChange={(e) => setMetCode(e.currentTarget.value)}>
          {STRENGTH_METS.map((m) => (
            <option key={m.code} value={m.code}>
              {m.label} · {m.met} MET{m.code === suggestion.code ? ' (suggested)' : ''}
            </option>
          ))}
        </select>
      </label>
      <p class="muted small">Suggested: {suggestion.reason}</p>
      <label class="field" for="f-notes">
        <span>Notes</span>
        <textarea id="f-notes" rows={2} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} />
      </label>

      <div class="result">
        <div class="result-main">
          <span class="muted">Active calories</span>
          <b>{kcal ? `${int(kcal.active)} kcal` : '–'}</b>
        </div>
        <span class="muted small">
          {kcal
            ? `${metFor(code).met} MET × ${kg} kg × ${(durationS / 3600).toFixed(2)} h = ${int(kcal.gross)} kcal gross, minus resting.`
            : 'Set your body weight in Settings to see calories.'}
        </span>
      </div>

      {!doneSets.length && <p class="error">Tick at least one set to save this workout, or discard it.</p>}
      <button class="btn primary red" disabled={busy || !doneSets.length || !(durationS > 0)} onClick={onSave}>
        {finished ? 'Save changes' : `Save workout (${doneSets.length} sets)`}
      </button>
      <div class="grid2">
        <button class="btn" onClick={onClose}>
          {finished ? 'Close' : 'Keep going'}
        </button>
        <button class={`btn ${confirm ? 'danger' : 'ghost'}`} onClick={onDiscard}>
          {confirm ? 'Tap again' : finished ? 'Delete workout' : 'Discard workout'}
        </button>
      </div>
      {!finished && detail.blocks.some((b) => b.sets.some((s) => !isDone(s))) && (
        <p class="muted small">Sets you haven't ticked are dropped when you save.</p>
      )}
    </section>
  )
}

/** "Chest and triceps" from the most-trained primary muscles. */
function defaultTitle(exs: Exercise[]): string {
  const count = new Map<string, number>()
  for (const e of exs) for (const m of e.primaryMuscles) count.set(m, (count.get(m) ?? 0) + 1)
  const top = [...count].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([m]) => m)
  return top.length ? titleCase(top.join(' and ')) : 'Workout'
}
