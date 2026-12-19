import { useState } from 'preact/hooks'
import { EQUIPMENT, MUSCLES, imageUrl, unknownExercise, useCatalog, type Exercise } from '../exercises/catalog'
import { setText, titleCase, usesWeight } from '../exercises/format'
import { addExercises, addRoutineExercises, createCustomExercise, exerciseHistory, usedExerciseIds, type Session } from '../db/strength'
import { db } from '../db/local'
import { useLive } from '../db/queries'
import { e1rm } from '../calc/strength'
import { int, one } from '../calc/format'
import { go, href } from '../lib/router'
import type { Tracking } from '../db/types'

const PAGE = 60

/* ---------- Picker and browser ---------- */

/**
 * `target` is "w:<workoutId>" or "r:<routineId>" to add exercises there,
 * or null to browse the catalog.
 */
export function ExercisePicker({ target }: { target: string | null }) {
  const { catalog, error } = useCatalog()
  const used = useLive(usedExerciseIds, [], new Set<string>())
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState('')
  const [equip, setEquip] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [limit, setLimit] = useState(PAGE)
  const [creating, setCreating] = useState(false)
  const [adding, setAdding] = useState(false)

  const mode = target?.startsWith('w:') ? 'workout' : target?.startsWith('r:') ? 'routine' : 'browse'
  const targetId = target ? target.slice(2) : ''

  if (error) return <p class="error">{error}. Check your connection and try again.</p>
  if (!catalog) return <div class="empty">Loading 887 exercises…</div>

  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean)
  const filtered = catalog.list.filter(
    (e) =>
      (!muscle || e.primaryMuscles.includes(muscle)) &&
      (!equip || e.equipment === equip) &&
      tokens.every((t) => e.name.toLowerCase().includes(t)),
  )
  // Exercises you've done before come first.
  const mine = filtered.filter((e) => used.has(e.id))
  const rest = filtered.filter((e) => !used.has(e.id))
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  async function onAdd() {
    if (!picked.length || adding) return
    setAdding(true)
    if (mode === 'workout') {
      const w = await db.workouts.get(targetId)
      await addExercises(targetId, picked, !!w && w.duration_s > 0)
      go('workout', targetId, true)
    } else if (mode === 'routine') {
      await addRoutineExercises(targetId, picked)
      go('routine', targetId, true)
    }
  }

  const row = (e: Exercise) =>
    mode === 'browse' ? (
      <a key={e.id} class="ex-row" href={href('exercise', e.id)}>
        <Thumb e={e} />
        <ExText e={e} />
      </a>
    ) : (
      <button key={e.id} type="button" class={`ex-row${picked.includes(e.id) ? ' picked' : ''}`} onClick={() => toggle(e.id)} aria-pressed={picked.includes(e.id)}>
        <Thumb e={e} />
        <ExText e={e} />
        <span class="tick" aria-hidden="true">
          {picked.includes(e.id) ? picked.indexOf(e.id) + 1 : ''}
        </span>
      </button>
    )

  return (
    <div class="stack picker">
      <div class="filters">
        <input id="ex-search" type="search" placeholder="Search 887 exercises" value={q} onInput={(e) => { setQ(e.currentTarget.value); setLimit(PAGE) }} aria-label="Search exercises" />
        <div class="grid2">
          <select id="ex-muscle" value={muscle} onChange={(e) => { setMuscle(e.currentTarget.value); setLimit(PAGE) }} aria-label="Muscle">
            <option value="">All muscles</option>
            {MUSCLES.map((m) => (
              <option key={m} value={m}>{titleCase(m)}</option>
            ))}
          </select>
          <select id="ex-equip" value={equip} onChange={(e) => { setEquip(e.currentTarget.value); setLimit(PAGE) }} aria-label="Equipment">
            <option value="">All equipment</option>
            {EQUIPMENT.map((m) => (
              <option key={m} value={m}>{titleCase(m)}</option>
            ))}
          </select>
        </div>
      </div>

      {creating ? (
        <CreateExercise
          initialName={q}
          onDone={(id) => {
            setCreating(false)
            if (!id) return
            if (mode === 'browse') go('exercise', id)
            else setPicked((p) => [...p, id])
          }}
        />
      ) : (
        <button type="button" class="btn ghost left" onClick={() => setCreating(true)}>
          + Create your own exercise
        </button>
      )}

      {mine.length > 0 && (
        <section class="list">
          <h3 class="day">Done before</h3>
          {mine.map(row)}
        </section>
      )}
      <section class="list">
        <h3 class="day">{mine.length ? 'All others' : `${filtered.length} exercises`}</h3>
        {rest.slice(0, limit).map(row)}
        {rest.length > limit && (
          <button type="button" class="btn ghost" onClick={() => setLimit(limit + PAGE)}>
            Show more ({rest.length - limit} left)
          </button>
        )}
        {!filtered.length && <p class="muted">Nothing matches. Try fewer words, or create it.</p>}
      </section>

      {mode !== 'browse' && (
        <div class="sticky-action">
          <button class="btn primary red" disabled={!picked.length || adding} onClick={onAdd}>
            {picked.length ? `Add ${picked.length} exercise${picked.length === 1 ? '' : 's'}` : 'Tap exercises to select them'}
          </button>
        </div>
      )}
    </div>
  )
}

function Thumb({ e }: { e: Exercise }) {
  return e.images[0] ? (
    <img class="thumb" src={imageUrl(e.images[0])} alt="" loading="lazy" decoding="async" width={56} height={56} />
  ) : (
    <span class="thumb blank" aria-hidden="true">{e.name.charAt(0)}</span>
  )
}

function ExText({ e }: { e: Exercise }) {
  return (
    <span class="row-text">
      <b>{e.name}</b>
      <span class="muted">
        {[e.primaryMuscles.map(titleCase).join(', '), e.equipment, e.custom ? 'your own' : null].filter(Boolean).join(' · ')}
      </span>
    </span>
  )
}

const TRACKING_LABELS: [Tracking, string][] = [
  ['weight_reps', 'Weight and reps'],
  ['reps', 'Reps only (bodyweight)'],
  ['weighted_bodyweight', 'Bodyweight plus added weight'],
  ['assisted_bodyweight', 'Bodyweight with assistance'],
  ['duration', 'Time (seconds)'],
  ['distance_duration', 'Distance and time'],
]

function CreateExercise({ initialName, onDone }: { initialName: string; onDone: (id: string | null) => void }) {
  const [name, setName] = useState(initialName)
  const [primary, setPrimary] = useState('chest')
  const [equipment, setEquipment] = useState('barbell')
  const [tracking, setTracking] = useState<Tracking>('weight_reps')

  async function onSubmit(e: Event) {
    e.preventDefault()
    if (!name.trim()) return
    onDone(await createCustomExercise({ name, primary, equipment, tracking }))
  }

  return (
    <form class="card stack" onSubmit={onSubmit}>
      <h2>New exercise</h2>
      <label class="field" for="nx-name">
        <span>Name</span>
        <input id="nx-name" value={name} onInput={(e) => setName(e.currentTarget.value)} required />
      </label>
      <div class="grid2">
        <label class="field" for="nx-muscle">
          <span>Main muscle</span>
          <select id="nx-muscle" value={primary} onChange={(e) => setPrimary(e.currentTarget.value)}>
            {MUSCLES.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}
          </select>
        </label>
        <label class="field" for="nx-equip">
          <span>Equipment</span>
          <select id="nx-equip" value={equipment} onChange={(e) => setEquipment(e.currentTarget.value)}>
            {EQUIPMENT.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}
          </select>
        </label>
      </div>
      <label class="field" for="nx-track">
        <span>What you log</span>
        <select id="nx-track" value={tracking} onChange={(e) => setTracking(e.currentTarget.value as Tracking)}>
          {TRACKING_LABELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <div class="grid2">
        <button type="button" class="btn" onClick={() => onDone(null)}>Cancel</button>
        <button class="btn primary" disabled={!name.trim()}>Create</button>
      </div>
    </form>
  )
}

/* ---------- Detail ---------- */

export function ExerciseDetail({ id }: { id: string }) {
  const { catalog } = useCatalog()
  const history = useLive(() => exerciseHistory(id), [id], null as Session[] | null)
  if (!catalog) return <div class="empty">Loading…</div>
  const e = catalog.byId.get(id) ?? unknownExercise(id)
  const weighted = usesWeight(e.tracking)

  return (
    <div class="stack">
      <h2 class="ex-title">{e.name}</h2>
      {e.images.length > 0 && (
        <div class="ex-images">
          {e.images.slice(0, 2).map((p) => (
            <img key={p} src={imageUrl(p)} alt={`${e.name}, position ${p.endsWith('0.jpg') ? 'start' : 'end'}`} loading="lazy" />
          ))}
        </div>
      )}
      <div class="chips">
        {e.primaryMuscles.map((m) => <span key={m} class="chip strong">{titleCase(m)}</span>)}
        {e.secondaryMuscles.map((m) => <span key={m} class="chip">{titleCase(m)}</span>)}
        {[e.equipment, e.mechanic, e.level].filter(Boolean).map((x) => <span key={x} class="chip quiet">{titleCase(x!)}</span>)}
      </div>

      {history && history.length > 0 && <Records sessions={history} weighted={weighted} tracking={e.tracking} />}

      {history && history.length > 0 && (
        <section class="list">
          <h3 class="day">Your sessions</h3>
          {history.slice(0, 20).map((s) => (
            <a key={s.workout.id} class="row plain" href={href('workout', s.workout.id)}>
              <span class="row-text">
                <b>{new Date(s.workout.started_at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                <span class="muted">{s.sets.map((x) => setText(x, e.tracking)).join(', ')}</span>
              </span>
              {weighted && (
                <span class="row-kcal">
                  <b>{one(Math.max(...s.sets.map((x) => e1rm(x.weight_kg, x.reps))))}</b>
                  <span class="muted">e1RM</span>
                </span>
              )}
            </a>
          ))}
        </section>
      )}

      {e.instructions.length > 0 && (
        <section>
          <h3 class="day">How to</h3>
          <ol class="howto">
            {e.instructions.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        </section>
      )}
      {e.custom && !e.instructions.length && !history?.length && <p class="muted">Your own exercise. Log it in a workout to see your records here.</p>}
    </div>
  )
}

function Records({ sessions, weighted, tracking }: { sessions: Session[]; weighted: boolean; tracking: Tracking }) {
  const sets = sessions.flatMap((s) => s.sets.map((x) => ({ ...x, date: s.workout.started_at })))
  const best = (f: (x: (typeof sets)[number]) => number) => sets.reduce((b, x) => (f(x) > f(b) ? x : b), sets[0])
  const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  const items: [string, string, string][] = []
  if (weighted) {
    const b1 = best((x) => e1rm(x.weight_kg, x.reps))
    const heavy = best((x) => x.weight_kg ?? 0)
    const vol = sessions.reduce((b, s) => {
      const v = s.sets.reduce((t, x) => t + (x.weight_kg ?? 0) * (x.reps ?? 0), 0)
      return v > b.v ? { v, d: s.workout.started_at } : b
    }, { v: 0, d: '' })
    items.push(['Best e1RM', `${one(e1rm(b1.weight_kg, b1.reps))} kg`, `${setText(b1, tracking)}, ${date(b1.date)}`])
    items.push(['Heaviest', `${one(heavy.weight_kg ?? 0)} kg`, `${setText(heavy, tracking)}, ${date(heavy.date)}`])
    items.push(['Best session', `${int(vol.v)} kg`, `volume, ${date(vol.d)}`])
  } else if (tracking === 'duration') {
    const b = best((x) => x.duration_s ?? 0)
    items.push(['Longest hold', `${b.duration_s ?? 0} s`, date(b.date)])
  } else {
    const b = best((x) => x.reps ?? 0)
    items.push(['Most reps', String(b.reps ?? 0), date(b.date)])
  }
  items.push(['Sessions', String(sessions.length), `last ${date(sessions[0].workout.started_at)}`])
  return (
    <section class="records">
      {items.map(([l, v, sub]) => (
        <div key={l}>
          <span class="muted">{l}</span>
          <b>{v}</b>
          <span class="muted small">{sub}</span>
        </div>
      ))}
    </section>
  )
}
