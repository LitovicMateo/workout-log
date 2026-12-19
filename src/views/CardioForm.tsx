import { useEffect, useMemo, useState } from 'preact/hooks'
import { bike } from '../calc/bike'
import { walk } from '../calc/walk'
import { int, num, one, pace, toLocalInput, two } from '../calc/format'
import { localDate } from '../db/local'
import { activity, getProfile, latestWeight, useLive, weightOn, type Activity } from '../db/queries'
import { remove, save, type Change } from '../db/write'
import { go } from '../lib/router'
import type { Cardio, Workout } from '../db/types'

type Modality = Cardio['modality']

interface Fields {
  finished: string
  min: string
  sec: string
  km: string
  kcal: string
  kg: string
  level: string
  cadence: string
  hr: string
  elevation: string
  steps: string
  notes: string
}

const EMPTY: Fields = {
  finished: '',
  min: '',
  sec: '',
  km: '',
  kcal: '',
  kg: '',
  level: '',
  cadence: '',
  hr: '',
  elevation: '',
  steps: '',
  notes: '',
}

const str = (n: number | null | undefined) => (n == null ? '' : String(n))

function fromActivity(a: Activity): Fields {
  const c = a.cardio
  const finished = new Date(new Date(a.started_at).getTime() + a.duration_s * 1000)
  return {
    finished: toLocalInput(finished),
    min: String(Math.floor(a.duration_s / 60)),
    sec: a.duration_s % 60 ? String(a.duration_s % 60) : '',
    km: c ? str(Math.round(c.distance_m) / 1000) : '',
    kcal: str(c?.console_kcal),
    kg: str(a.body_weight_kg),
    level: str(c?.level),
    cadence: str(c?.cadence_rpm),
    hr: str(c?.avg_hr),
    elevation: str(c?.elevation_gain_m),
    steps: str(c?.steps),
    notes: a.notes ?? '',
  }
}

/** New ride or walk (`modality`), or edit an existing one (`editId`). */
export function CardioForm({ modality: initialModality, editId }: { modality?: Modality; editId?: string }) {
  const [existing, setExisting] = useState<Activity | null | undefined>(editId ? undefined : null)
  const [f, setF] = useState<Fields>({ ...EMPTY, finished: toLocalInput(new Date()) })
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const profile = useLive(getProfile, [], null)

  // Load the row being edited, or prefill the latest body weight for a new one.
  useEffect(() => {
    if (editId) {
      activity(editId).then((a) => {
        setExisting(a ?? null)
        if (a) setF(fromActivity(a))
      })
    } else {
      latestWeight().then((w) => w && setF((p) => (p.kg ? p : { ...p, kg: String(w.weight_kg) })))
    }
  }, [editId])

  const modality: Modality | undefined = existing?.cardio?.modality ?? initialModality
  const isBike = modality === 'stationary_bike'
  const set = (k: keyof Fields) => (e: Event) => setF({ ...f, [k]: (e.currentTarget as HTMLInputElement).value })

  const durationS = (num(f.min) ?? 0) * 60 + (num(f.sec) ?? 0)
  const km = num(f.km) ?? 0
  const kg = num(f.kg) ?? 0
  const efficiency = profile?.bike_efficiency ?? undefined

  const bikeResult = useMemo(
    () => (isBike ? bike({ durationS, consoleKcal: num(f.kcal) ?? 0, distanceKm: km, weightKg: kg, efficiency }) : null),
    [isBike, durationS, f.kcal, km, kg, efficiency],
  )
  const walkResult = useMemo(
    () => (!isBike ? walk({ durationS, distanceKm: km, weightKg: kg, elevationGainM: num(f.elevation) ?? 0 }) : null),
    [isBike, durationS, km, kg, f.elevation],
  )

  if (editId && existing === undefined) return <div class="empty">Loading…</div>
  if (editId && existing === null)
    return (
      <div class="empty">
        <h2>Not found</h2>
        <p class="muted">This entry was deleted, or hasn't synced to this phone yet.</p>
      </div>
    )
  if (!modality) return null

  const missing: string[] = []
  if (!(durationS > 0)) missing.push('time')
  if (isBike && !((num(f.kcal) ?? 0) > 0)) missing.push('console kcal')
  if (!isBike && !(km > 0)) missing.push('distance')
  if (!(kg > 0)) missing.push('body weight')
  const finishedAt = new Date(f.finished)
  if (Number.isNaN(finishedAt.getTime())) missing.push('finish time')

  async function onSave(e: Event) {
    e.preventDefault()
    if (missing.length || saving) return
    setSaving(true)
    setError(null)
    try {
      const id = existing?.id ?? crypto.randomUUID()
      const started = new Date(finishedAt.getTime() - durationS * 1000)
      const optional = (s: string) => num(s)
      const workout: Partial<Workout> = {
        ...(existing ? stripCardio(existing) : {}),
        id,
        kind: isBike ? 'bike' : 'walk',
        title: null,
        started_at: started.toISOString(),
        duration_s: Math.round(durationS),
        body_weight_kg: kg,
        kcal_gross: isBike ? bikeResult!.kcalGross : round1(walkResult!.kcalGross),
        kcal_active: isBike ? round1(bikeResult!.kcalActive ?? 0) : round1(walkResult!.kcalActive),
        kcal_method: isBike ? 'bike_console' : 'acsm_walk',
        met: isBike ? null : round2(walkResult!.met),
        notes: f.notes.trim() || null,
        deleted_at: null,
      }
      const cardio: Partial<Cardio> = {
        ...(existing?.cardio ?? {}),
        workout_id: id,
        modality: modality!,
        distance_m: Math.round(km * 1000),
        console_kcal: isBike ? num(f.kcal) : null,
        avg_watts: isBike ? round1(bikeResult!.avgWatts) : null,
        avg_speed_kmh: isBike ? (bikeResult!.speedKmh ? round2(bikeResult!.speedKmh) : null) : round2(walkResult!.speedKmh),
        level: isBike ? optional(f.level) : null,
        cadence_rpm: isBike ? optional(f.cadence) : null,
        avg_hr: optional(f.hr),
        elevation_gain_m: isBike ? null : optional(f.elevation),
        steps: isBike ? null : optional(f.steps),
        deleted_at: null,
      }
      const changes: Change[] = [
        { table: 'workouts', row: workout },
        { table: 'cardio', row: cardio },
      ]
      // Record the weight for that day if it's new information.
      const day = localDate(finishedAt)
      const latest = await latestWeight(day)
      if (!latest || Math.abs(latest.weight_kg - kg) >= 0.05) {
        const sameDay = await weightOn(day)
        changes.push({
          table: 'body_metrics',
          row: { ...(sameDay ?? {}), id: sameDay?.id ?? crypto.randomUUID(), measured_on: day, weight_kg: kg, deleted_at: null },
        })
      }
      await save(...changes)
      go(existing ? 'history' : 'today')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }

  async function onDelete() {
    if (!existing) return
    if (!confirmDelete) return setConfirmDelete(true)
    await remove('workouts', existing.id)
    if (existing.cardio) await remove('cardio', existing.id)
    go('history')
  }

  return (
    <form class={`stack cardio ${isBike ? 'bike' : 'walk'}`} onSubmit={onSave}>
      <p class="muted">{isBike ? 'Type what the console shows.' : 'Type time and distance from your watch or a maps app.'}</p>

      <div class="grid2">
        <Field id="c-min" label="Minutes" value={f.min} onInput={set('min')} mode="numeric" autoFocus={!existing} />
        <Field id="c-sec" label="Seconds" value={f.sec} onInput={set('sec')} mode="numeric" />
        <Field id="c-km" label={isBike ? 'Distance (km, optional)' : 'Distance (km)'} value={f.km} onInput={set('km')} />
        {isBike ? (
          <Field id="c-kcal" label="Console kcal" value={f.kcal} onInput={set('kcal')} mode="numeric" />
        ) : (
          <Field id="c-elev" label="Climb (m, optional)" value={f.elevation} onInput={set('elevation')} mode="numeric" />
        )}
        <Field id="c-kg" label="Body weight (kg)" value={f.kg} onInput={set('kg')} />
        <label class="field" for="c-finished">
          <span>Finished at</span>
          <input id="c-finished" type="datetime-local" value={f.finished} onInput={set('finished')} max={toLocalInput(new Date(Date.now() + 86400000))} />
        </label>
      </div>

      {isBike ? <BikeResult r={bikeResult} /> : <WalkResult r={walkResult} />}

      <details class="more" open={!!(f.level || f.cadence || f.hr || f.steps || f.notes)}>
        <summary>More details</summary>
        <div class="grid2">
          {isBike && <Field id="c-level" label="Resistance level" value={f.level} onInput={set('level')} mode="numeric" />}
          {isBike && <Field id="c-cad" label="Cadence (rpm)" value={f.cadence} onInput={set('cadence')} mode="numeric" />}
          {!isBike && <Field id="c-steps" label="Steps" value={f.steps} onInput={set('steps')} mode="numeric" />}
          <Field id="c-hr" label="Average heart rate" value={f.hr} onInput={set('hr')} mode="numeric" />
        </div>
        <label class="field" for="c-notes">
          <span>Notes</span>
          <textarea id="c-notes" rows={2} value={f.notes} onInput={set('notes')} />
        </label>
      </details>

      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <button class="btn primary tone" disabled={missing.length > 0 || saving}>
        {saving ? 'Saving…' : missing.length ? `Add ${missing.join(', ')}` : existing ? 'Save changes' : isBike ? 'Save ride' : 'Save walk'}
      </button>
      {existing && (
        <button type="button" class={`btn ${confirmDelete ? 'danger' : 'ghost'}`} onClick={onDelete}>
          {confirmDelete ? 'Tap again to delete' : 'Delete'}
        </button>
      )}
    </form>
  )
}

function BikeResult({ r }: { r: ReturnType<typeof bike> }) {
  if (!r) return <div class="result muted">Average power appears once you add time and console kcal.</div>
  return (
    <section class="result" aria-live="polite">
      <div class="result-main">
        <span class="muted">Average power</span>
        <b>{int(r.avgWatts)} W</b>
      </div>
      <div class="result-row">
        <Stat v={r.wattsPerKg != null ? two(r.wattsPerKg) : '–'} l="W/kg" />
        <Stat v={r.speedKmh != null ? one(r.speedKmh) : '–'} l="km/h" />
        <Stat v={int(r.workKj)} l="kJ work" />
        <Stat v={r.kcalActive != null ? int(r.kcalActive) : '–'} l="active kcal" />
      </div>
      {r.acsmKcal != null && (
        <p class="muted small">
          For comparison, the ACSM cycling equation puts {int(r.avgWatts)} W at about {int(r.acsmKcal)} kcal. Consoles and equations often differ by 20–30%.
        </p>
      )}
    </section>
  )
}

function WalkResult({ r }: { r: ReturnType<typeof walk> }) {
  if (!r) return <div class="result muted">Calories appear once you add time, distance and body weight.</div>
  return (
    <section class="result" aria-live="polite">
      <div class="result-main">
        <span class="muted">Active calories</span>
        <b>{int(r.kcalActive)} kcal</b>
      </div>
      <div class="result-row">
        <Stat v={one(r.speedKmh)} l="km/h" />
        <Stat v={pace(r.paceS).replace(' /km', '')} l="min/km" />
        <Stat v={one(r.met)} l="MET" />
        <Stat v={int(r.kcalGross)} l="gross kcal" />
      </div>
      <p class="muted small">
        {r.inAcsmRange
          ? `The Compendium gives ${one(r.compendiumMet)} MET at this speed, about ${int(r.compendiumKcal)} kcal gross.`
          : `The ACSM equation is validated for 3–6 km/h. At this speed the Compendium figure, ${int(r.compendiumKcal)} kcal gross, is more reliable.`}
      </p>
    </section>
  )
}

function Stat({ v, l }: { v: string; l: string }) {
  return (
    <div>
      <b>{v}</b>
      <span>{l}</span>
    </div>
  )
}

function Field(props: {
  id: string
  label: string
  value: string
  onInput: (e: Event) => void
  mode?: 'numeric' | 'decimal'
  autoFocus?: boolean
}) {
  return (
    <label class="field" for={props.id}>
      <span>{props.label}</span>
      <input
        id={props.id}
        type="text"
        inputMode={props.mode ?? 'decimal'}
        autoComplete="off"
        value={props.value}
        onInput={props.onInput}
        autoFocus={props.autoFocus}
      />
    </label>
  )
}

function stripCardio(a: Activity): Workout {
  const { cardio: _c, ...w } = a
  return w
}

const round1 = (n: number) => Math.round(n * 10) / 10
const round2 = (n: number) => Math.round(n * 100) / 100

/** Header title for the cardio route. */
export function cardioTitle(param: string | null): string {
  if (param === 'bike') return 'Stationary bike'
  if (param === 'walk') return 'Walk'
  return 'Edit'
}

