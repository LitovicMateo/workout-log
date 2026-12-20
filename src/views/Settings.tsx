import { useEffect, useState } from 'preact/hooks'
import { signOut } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { clearLocal } from '../db/local'
import { getProfile, latestWeight, useLive } from '../db/queries'
import { cardioCsv, foodCsv, logWeight, saveFile, strongCsv, weightCsv } from '../db/trends'
import { useCatalog } from '../exercises/catalog'
import { runSync, useSyncStatus, type SyncStatus } from '../db/sync'
import { save } from '../db/write'
import { num } from '../calc/format'
import { isStandalone, requestPersistentStorage, useOnline } from '../lib/device'
import { clearTodoist } from '../lib/todoist'
import { TodoistSettings } from './TodoistSettings'

type Check = { state: 'checking' | 'ok' | 'warn' | 'bad'; text: string }

export function Settings({ email, offline }: { email: string; offline: boolean }) {
  const online = useOnline()
  const sync = useSyncStatus()
  const [dbCheck, setDbCheck] = useState<Check>({ state: 'checking', text: 'Checking…' })
  const [storage, setStorage] = useState<Check>({ state: 'checking', text: 'Checking…' })
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    checkDatabase(online).then(setDbCheck)
  }, [online])

  useEffect(() => {
    requestPersistentStorage().then((p) =>
      setStorage(
        p === null
          ? { state: 'warn', text: 'This browser does not report storage persistence.' }
          : p
            ? { state: 'ok', text: 'Protected: the browser will not clear this data on its own.' }
            : { state: 'warn', text: 'Not protected yet. Installing the app to your home screen usually fixes this.' },
      ),
    )
  }, [])

  async function onSignOut() {
    if (sync.pending > 0 && !confirming) return setConfirming(true)
    await clearLocal()
    clearTodoist()
    await signOut()
  }

  return (
    <div class="stack">
      <Body />
      <Targets />
      <Export />
      <TodoistSettings />

      <section class="card">
        <h2>Sync</h2>
        <ul class="status">
          <Status label={syncLabel(sync)} check={syncCheck(sync)} />
        </ul>
        {supabase && (
          <button class="btn" onClick={() => void runSync()} disabled={sync.state === 'syncing' || !online}>
            {sync.state === 'syncing' ? 'Syncing…' : 'Sync now'}
          </button>
        )}
      </section>

      <section class="card">
        <h2>Status</h2>
        <ul class="status">
          <Status label="Connection" check={online ? { state: 'ok', text: 'Online' } : { state: 'warn', text: 'Offline. Logging still works on this phone.' }} />
          <Status label="Database" check={dbCheck} />
          <Status label="Phone storage" check={storage} />
          <Status
            label="Installed"
            check={
              isStandalone()
                ? { state: 'ok', text: 'Running as an installed app.' }
                : { state: 'warn', text: 'Running in the browser. Add it to your home screen for full-screen use and offline start.' }
            }
          />
        </ul>
      </section>

      <section class="card">
        <h2>Account</h2>
        <p>{email}</p>
        {offline && <p class="muted">Signed in offline. The session refreshes when you're back online.</p>}
        <button class={`btn${confirming ? ' danger' : ''}`} onClick={onSignOut}>
          {confirming ? `Sign out and discard ${sync.pending} unsynced changes` : 'Sign out'}
        </button>
      </section>

      <p class="muted small">
        Version {__APP_VERSION__}. Food data from Open Food Facts (ODbL). Exercise data from free-exercise-db (public domain). Calories use the
        ACSM metabolic equations and the 2024 Compendium of Physical Activities.
      </p>
    </div>
  )
}

/** Body weight (for calorie maths) and the bike efficiency used for watts. */
function Body() {
  const latest = useLive(() => latestWeight(), [], undefined)
  const profile = useLive(getProfile, [], null)
  const [kg, setKg] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (latest && !kg) setKg(String(latest.weight_kg))
  }, [latest])

  async function saveWeight(e: Event) {
    e.preventDefault()
    const v = num(kg)
    if (!v || v < 25 || v > 350) return
    await logWeight(v)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  async function setEfficiency(e: Event) {
    const v = Number((e.currentTarget as HTMLSelectElement).value)
    const p = await getProfile()
    await save({ table: 'profile', row: { ...p, bike_efficiency: v, deleted_at: null } })
  }

  const eff = profile?.bike_efficiency ?? 0.24
  const v = num(kg)

  return (
    <section class="card">
      <h2>Body</h2>
      <form class="inline" onSubmit={saveWeight}>
        <label class="field" for="s-weight">
          <span>Body weight (kg){latest ? `, last set ${latest.measured_on}` : ''}</span>
          <input id="s-weight" type="text" inputMode="decimal" value={kg} onInput={(e) => setKg(e.currentTarget.value)} />
        </label>
        <button class="btn" disabled={!v || v < 25 || v > 350}>
          {saved ? 'Saved' : 'Save'}
        </button>
      </form>
      <label class="field" for="s-eff">
        <span>Bike efficiency, for average watts</span>
        <select id="s-eff" value={String(eff)} onChange={setEfficiency}>
          {[0.18, 0.2, 0.22, 0.24, 0.26].map((x) => (
            <option key={x} value={String(x)}>
              {Math.round(x * 100)}%{x === 0.24 ? ' (default)' : ''}
            </option>
          ))}
        </select>
      </label>
      <p class="muted small">Your legs turn roughly a quarter of the energy you burn into work at the pedals, so 1 kJ of work ≈ 1 kcal at 24%. Lower it if your console seems generous.</p>
    </section>
  )
}

function Targets() {
  const profile = useLive(getProfile, [], null)
  if (!profile) return null
  return <TargetsForm kcal={profile.kcal_target ?? null} protein={profile.protein_g ?? null} />
}

function TargetsForm({ kcal, protein }: { kcal: number | null; protein: number | null }) {
  const [k, setK] = useState(kcal != null ? String(kcal) : '')
  const [p, setP] = useState(protein != null ? String(protein) : '')
  const [saved, setSaved] = useState(false)
  const kv = num(k)
  const pv = num(p)
  const valid = (!k.trim() || (kv != null && kv >= 800 && kv <= 6000)) && (!p.trim() || (pv != null && pv >= 10 && pv <= 400))

  async function onSave(e: Event) {
    e.preventDefault()
    if (!valid) return
    const prof = await getProfile()
    await save({ table: 'profile', row: { ...prof, kcal_target: kv != null ? Math.round(kv) : null, protein_g: pv != null ? Math.round(pv) : null, deleted_at: null } })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <form class="card stack" onSubmit={onSave}>
      <h2>Daily targets</h2>
      <div class="grid2">
        <label class="field" for="s-kcal">
          <span>Calories (kcal)</span>
          <input id="s-kcal" inputMode="numeric" placeholder="e.g. 2200" value={k} onInput={(e) => setK(e.currentTarget.value)} />
        </label>
        <label class="field" for="s-prot">
          <span>Protein (g)</span>
          <input id="s-prot" inputMode="numeric" placeholder="e.g. 140" value={p} onInput={(e) => setP(e.currentTarget.value)} />
        </label>
      </div>
      <p class="muted small">What you burn in logged workouts is added to the day's calories, so a 300 kcal ride gives you 300 kcal more to eat. Leave a box empty for no target.</p>
      <button class="btn" disabled={!valid}>
        {saved ? 'Saved' : 'Save targets'}
      </button>
    </form>
  )
}

/** Your data as CSV files: strength history in Strong's columns, which Hevy and most other trackers import. */
function Export() {
  const { catalog } = useCatalog()
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const stamp = new Date().toISOString().slice(0, 10)

  async function run(kind: string, make: () => Promise<string>) {
    setBusy(kind)
    setNote('')
    try {
      const text = await make()
      const rows = text.split('\r\n').length - 2
      const r = await saveFile(`workout-log-${kind}-${stamp}.csv`, text)
      if (r !== 'cancelled') setNote(`${kind[0].toUpperCase() + kind.slice(1)}: ${rows} row${rows === 1 ? '' : 's'} ${r === 'shared' ? 'shared' : 'downloaded'}.`)
    } catch (e) {
      setNote(`Couldn't export: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const name = (id: string) => catalog?.byId.get(id)?.name ?? id
  const files: [string, string, () => Promise<string>][] = [
    ['strength', 'Strength (Strong format)', () => strongCsv(name)],
    ['cardio', 'Rides and walks', cardioCsv],
    ['food', 'Food log', foodCsv],
    ['weight', 'Weight', weightCsv],
  ]

  return (
    <section class="card">
      <h2>Export</h2>
      <p class="muted small">
        CSV files you can open in a spreadsheet. Strength uses Strong's columns (one row per set, kg), which Hevy and most other trackers can import.
      </p>
      <div class="export-grid">
        {files.map(([kind, label, make]) => (
          <button key={kind} class="btn" disabled={busy != null || (kind === 'strength' && !catalog)} onClick={() => run(kind, make)}>
            {busy === kind ? 'Exporting…' : label}
          </button>
        ))}
      </div>
      {note && <p class="muted small" role="status">{note}</p>}
    </section>
  )
}

function syncLabel(s: SyncStatus & { pending: number }): string {
  return s.pending ? `${s.pending} change${s.pending === 1 ? '' : 's'} waiting` : 'Everything synced'
}

function syncCheck(s: SyncStatus & { pending: number }): Check {
  const last = s.lastSync ? `Last synced ${new Date(s.lastSync).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.` : 'Not synced yet.'
  switch (s.state) {
    case 'disabled':
      return { state: 'warn', text: 'Sync is off in preview mode. Data stays on this device.' }
    case 'syncing':
      return { state: 'checking', text: 'Syncing…' }
    case 'offline':
      return { state: 'warn', text: `Offline. ${last}` }
    case 'error':
      return { state: 'bad', text: `Sync failed: ${s.error}` }
    default:
      return { state: s.pending ? 'warn' : 'ok', text: last }
  }
}

function Status({ label, check }: { label: string; check: Check }) {
  return (
    <li>
      <span class={`dot ${check.state}`} aria-hidden="true" />
      <div>
        <b>{label}</b>
        <div class="muted">{check.text}</div>
      </div>
    </li>
  )
}

/** Confirms the schema exists and row-level security lets this user read. */
async function checkDatabase(online: boolean): Promise<Check> {
  if (!supabase) return { state: 'bad', text: 'Supabase is not configured in this build.' }
  if (!online) return { state: 'warn', text: 'Will check when back online.' }
  const { error } = await supabase.from('profile').select('user_id').limit(1)
  if (!error) {
    const cols = await supabase.from('sets').select('done').limit(1)
    if (cols.error && /done/.test(cols.error.message))
      return { state: 'bad', text: 'Connected, but the sets table is out of date. Run supabase/migrations/002_sets_done.sql.' }
    return { state: 'ok', text: 'Connected. Tables found and readable.' }
  }
  if (/relation .* does not exist|could not find the table/i.test(error.message))
    return { state: 'bad', text: 'Connected, but the tables are missing. Run supabase/schema.sql in the SQL editor.' }
  if (/permission denied/i.test(error.message))
    return { state: 'bad', text: 'Connected, but access is denied. Re-run the grant at the end of schema.sql.' }
  return { state: 'bad', text: error.message }
}
