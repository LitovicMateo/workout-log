import { useMemo, useState } from 'preact/hooks'
import { localDate } from '../db/local'
import { getProfile, useLive } from '../db/queries'
import { loadTrends, type TrendData } from '../db/trends'
import { useCatalog, unknownExercise } from '../exercises/catalog'
import { titleCase } from '../exercises/format'
import {
  RANGES,
  bikeSummary,
  bucketFor,
  daysBetween,
  eachDay,
  energyByDay,
  energyByWeek,
  energySummary,
  rangeFrom,
  setsPerMuscle,
  smoothWeight,
  weekOf,
  weeklyRate,
  type Range,
  type Ride,
} from '../trends/aggregate'
import { longDate, MeterList, Stat, TableView, TimeChart } from '../trends/Chart'
import { int, one } from '../calc/format'
import { href } from '../lib/router'

const KEY = 'workout-log-trend-range'

export function HistorySwitch({ on }: { on: 'log' | 'trends' }) {
  return (
    <nav class="segmented" aria-label="History view">
      <a class={on === 'log' ? 'on' : ''} aria-current={on === 'log' ? 'page' : undefined} href={href('history')}>
        Log
      </a>
      <a class={on === 'trends' ? 'on' : ''} aria-current={on === 'trends' ? 'page' : undefined} href={href('history', 'trends')}>
        Trends
      </a>
    </nav>
  )
}

export function Trends() {
  const [range, setRange] = useState<Range>(() => (RANGES.some((r) => r.id === localStorage.getItem(KEY)) ? (localStorage.getItem(KEY) as Range) : '3m'))
  const to = localDate()
  const rangeStart = rangeFrom(range, to)
  const data = useLive(() => loadTrends(rangeStart, to), [rangeStart, to], null as TrendData | null)
  // Holding the last result while a new range loads keeps the charts from flashing.
  const [shown, setShown] = useState<TrendData | null>(null)
  if (data && data !== shown) setShown(data)
  const profile = useLive(getProfile, [], null)
  // A range longer than your history starts where your logging does.
  const from = shown?.since && shown.since > rangeStart ? shown.since : rangeStart

  function pick(r: Range) {
    setRange(r)
    localStorage.setItem(KEY, r)
  }

  return (
    <div class="stack">
      <HistorySwitch on="trends" />
      <div class="segmented range" role="group" aria-label="Time range">
        {RANGES.map((r) => (
          <button key={r.id} class={range === r.id ? 'on' : ''} aria-pressed={range === r.id} onClick={() => pick(r.id)}>
            {r.label}
          </button>
        ))}
      </div>
      {shown && from !== rangeStart && <p class="muted small range-note">Showing everything since you started logging on {longDate(from)}.</p>}
      {shown && (
        <div class={`stack${data ? '' : ' refreshing'}`}>
          <WeightCard data={shown} from={from} to={to} />
          <EnergyCard data={shown} from={from} to={to} range={range} target={profile?.kcal_target ?? null} />
          <TrainingCard data={shown} from={from} to={to} />
          <BikeCard data={shown} from={from} to={to} />
        </div>
      )}
    </div>
  )
}

/* ---------- Weight ---------- */

function WeightCard({ data, from, to }: { data: TrendData; from: string; to: string }) {
  const all = useMemo(() => smoothWeight(data.weighIns), [data])
  const pts = all.filter((p) => p.date >= from)
  const first = pts[0]
  const last = pts[pts.length - 1]
  const rate = weeklyRate(pts)
  const kg = (n: number) => `${one(n)} kg`
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${one(Math.abs(n))} kg`

  return (
    <section class="card trend-card">
      <div class="card-head">
        <h2>Weight</h2>
        <a class="btn small" href={href('today')}>
          Weigh in
        </a>
      </div>
      {last ? (
        <div class="stats">
          <Stat label="Trend" value={kg(last.trend)} note={`scale ${one(last.kg)} on ${longDate(last.date)}`} />
          <Stat label="Change" value={first && last !== first ? signed(last.trend - first.trend) : '–'} note="over this period" />
          <Stat label="Per week" value={rate != null ? signed(rate) : '–'} note={rate != null ? 'fitted to weigh-ins' : 'needs a week of weigh-ins'} />
        </div>
      ) : (
        <p class="muted">Weigh in on the Today screen. Daily weigh-ins work best: the trend line smooths out water and food swings.</p>
      )}
      {pts.length > 0 && (
        <>
          <TimeChart
            kind="line"
            series={pts.map((p) => ({ x: p.date, y: Math.round(p.trend * 10) / 10 }))}
            context={pts.map((p) => ({ x: p.date, y: p.kg }))}
            from={from}
            to={to}
            color="var(--ink)"
            format={kg}
            tick={(n) => one(n)}
            name="Trend"
            contextName="Scale"
            endLabel
          />
          <p class="muted small">Line: smoothed trend, which moves 10% toward each day's reading. Dots: what the scale said.</p>
          <TableView head={['Date', 'Scale (kg)', 'Trend (kg)']} rows={[...pts].reverse().map((p) => [longDate(p.date), one(p.kg), one(p.trend)])} />
        </>
      )}
    </section>
  )
}

/* ---------- Calories ---------- */

function EnergyCard({ data, from, to, range, target }: { data: TrendData; from: string; to: string; range: Range; target: number | null }) {
  const days = useMemo(
    () => energyByDay(eachDay(from, to), data.food, data.acts.map((a) => ({ date: a.date, kcal: a.kcal_active ?? 0 }))),
    [data, from, to],
  )
  const s = energySummary(days)
  const bucket = bucketFor(range)
  const weeks = energyByWeek(days)
  const series = bucket === 'day' ? days.map((d) => ({ x: d.date, y: d.eaten })) : weeks.map((w) => ({ x: w.week, y: w.eaten }))
  const kcal = (n: number) => `${int(n)} kcal`

  return (
    <section class="card trend-card">
      <div class="card-head">
        <h2>Calories</h2>
        <a class="btn small" href={href('food')}>
          Log food
        </a>
      </div>
      <div class="stats">
        <Stat label="Eaten" value={s.avgEaten != null ? int(s.avgEaten) : '–'} note="kcal a day, on days logged" />
        <Stat label="Burned" value={int(s.avgActive)} note="active kcal a day" />
        <Stat label="Protein" value={s.avgProtein != null ? `${int(s.avgProtein)} g` : '–'} note="a day, on days logged" />
        <Stat label="Days logged" value={`${s.loggedDays}/${days.length}`} />
      </div>
      {s.loggedDays > 0 ? (
        <>
          <TimeChart
            kind="columns"
            series={series}
            from={bucket === 'week' ? weekOf(from) : from}
            to={to}
            bucket={bucket}
            color="var(--green)"
            reference={target ? { value: target, label: `Target ${int(target)}` } : undefined}
            format={kcal}
            tick={(n) => (n >= 10000 ? `${n / 1000}K` : int(n))}
            name={bucket === 'day' ? 'Eaten' : 'Average eaten'}
          />
          <p class="muted small">
            {bucket === 'day' ? 'Food eaten each day.' : 'Average a day, per week.'} Days with nothing logged are left blank rather than counted as zero
            {target ? '; the dashed line is your daily target (before exercise)' : ''}.
          </p>
          <TableView
            head={bucket === 'day' ? ['Date', 'Eaten (kcal)', 'Protein (g)', 'Active (kcal)'] : ['Week of', 'Eaten a day (kcal)', 'Days logged', 'Active a day (kcal)']}
            rows={
              bucket === 'day'
                ? [...days].reverse().map((d) => [longDate(d.date), d.eaten ?? '–', d.protein ?? '–', d.active])
                : [...weeks].reverse().map((w) => [longDate(w.week), w.eaten ?? '–', w.loggedDays, w.active])
            }
          />
        </>
      ) : (
        <p class="muted">No food logged in this period yet.</p>
      )}
    </section>
  )
}

/* ---------- Training ---------- */

function TrainingCard({ data, from, to }: { data: TrendData; from: string; to: string }) {
  const { catalog } = useCatalog()
  const weeks = (daysBetween(from, to) + 1) / 7
  const strength = data.acts.filter((a) => a.kind === 'strength')
  const muscles = useMemo(() => {
    if (!catalog) return []
    return setsPerMuscle(
      data.sets.map((s) => {
        const ex = catalog.byId.get(s.exercise_id) ?? unknownExercise(s.exercise_id)
        return { primary: ex.primaryMuscles, secondary: ex.secondaryMuscles, set_type: s.set_type }
      }),
      weeks,
    )
  }, [catalog, data, weeks])
  const hardSets = data.sets.filter((s) => s.set_type !== 'warmup').length
  const volume = strength.reduce((s, a) => s + (a.stats?.volumeKg ?? 0), 0)

  return (
    <section class="card trend-card">
      <div class="card-head">
        <h2>Strength</h2>
        <a class="btn small" href={href('train')}>
          Train
        </a>
      </div>
      <div class="stats">
        <Stat label="Workouts" value={one(strength.length / weeks)} note="a week" />
        <Stat label="Hard sets" value={one(hardSets / weeks)} note="a week, warm-ups excluded" />
        <Stat label="Volume" value={volume >= 10000 ? `${one(volume / 1000)} t` : `${int(volume)} kg`} note="lifted in this period" />
      </div>
      {muscles.length > 0 ? (
        <>
          <h3 class="sub-head">Sets per muscle, a week</h3>
          <MeterList rows={muscles.map((m) => ({ label: titleCase(m.muscle), value: m.sets }))} color="var(--red)" format={(n) => one(n)} />
          <p class="muted small">A set counts fully for the muscles an exercise targets and half for those that assist. 10–20 hard sets a week is a common guideline for muscle growth.</p>
          <TableView head={['Muscle', 'Sets a week']} rows={muscles.map((m) => [titleCase(m.muscle), one(m.sets)])} />
        </>
      ) : (
        <p class="muted">No strength workouts in this period yet.</p>
      )}
    </section>
  )
}

/* ---------- Bike ---------- */

function BikeCard({ data, from, to }: { data: TrendData; from: string; to: string }) {
  const rides: Ride[] = data.acts
    .filter((a) => a.cardio?.modality === 'stationary_bike' && a.cardio.avg_watts)
    .map((a) => ({ id: a.id, date: a.date, watts: Math.round(a.cardio!.avg_watts!), kg: a.body_weight_kg ?? null, minutes: Math.round(a.duration_s / 60) }))
  // Two rides on one day: keep the harder one on the chart; the table lists both.
  const byDay = new Map<string, Ride>()
  for (const r of rides) if (!byDay.has(r.date) || byDay.get(r.date)!.watts < r.watts) byDay.set(r.date, r)
  const s = bikeSummary(rides)
  const w = (n: number) => `${int(n)} W`

  return (
    <section class="card trend-card">
      <div class="card-head">
        <h2>Bike power</h2>
        <a class="btn small" href={href('cardio', 'bike')}>
          Log ride
        </a>
      </div>
      {s ? (
        <>
          <div class="stats">
            <Stat label="Best" value={w(s.best.watts)} note={longDate(s.best.date)} />
            <Stat label="Average" value={w(s.avg)} note={`${rides.length} ride${rides.length === 1 ? '' : 's'}`} />
            <Stat
              label="Change"
              value={s.change != null ? `${s.change > 0 ? '+' : s.change < 0 ? '−' : '±'}${int(Math.abs(s.change))} W` : '–'}
              note={s.change != null ? 'latest rides vs first' : 'needs two rides'}
            />
          </div>
          <TimeChart kind="line" dots series={[...byDay.values()].map((r) => ({ x: r.date, y: r.watts }))} from={from} to={to} color="var(--blue)" format={w} tick={(n) => int(n)} name="Average power" endLabel />
          <p class="muted small">Average watts per ride, worked out from the console's kcal. Rising watts at the same effort is the clearest sign you're getting fitter.</p>
          <TableView
            head={['Date', 'Average W', 'W/kg', 'Minutes']}
            rows={[...rides].reverse().map((r) => [longDate(r.date), r.watts, r.kg ? (r.watts / r.kg).toFixed(2) : '–', r.minutes])}
          />
        </>
      ) : (
        <p class="muted">No bike rides in this period yet.</p>
      )}
    </section>
  )
}
