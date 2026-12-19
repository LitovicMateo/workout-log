// Pure trend maths: no database, no DOM, so every number here is unit tested.

export type Range = '4w' | '3m' | '6m' | '1y'
export const RANGES: { id: Range; label: string; days: number }[] = [
  { id: '4w', label: '4 weeks', days: 28 },
  { id: '3m', label: '3 months', days: 91 },
  { id: '6m', label: '6 months', days: 182 },
  { id: '1y', label: '1 year', days: 365 },
]

const parse = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day)
}
const fmt = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const shiftDays = (date: string, n: number) => {
  const d = parse(date)
  d.setDate(d.getDate() + n)
  return fmt(d)
}

/** Whole days from a to b (b later is positive); safe across daylight-saving changes. */
export const daysBetween = (a: string, b: string) => Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 86400000)
const ymd = (d: string): [number, number, number] => {
  const [y, m, day] = d.split('-').map(Number)
  return [y, m - 1, day]
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = shiftDays(d, 1)) out.push(d)
  return out
}

/** The Monday of a date's week. */
export function weekOf(date: string): string {
  const d = parse(date)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return fmt(d)
}

export const rangeFrom = (range: Range, today: string) => shiftDays(today, -(RANGES.find((r) => r.id === range)!.days - 1))

/** Daily bars stay readable up to about three months; past that, weeks. */
export const bucketFor = (range: Range): 'day' | 'week' => (range === '4w' || range === '3m' ? 'day' : 'week')

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)

/* ---------- Weight ---------- */

export interface WeighIn {
  date: string
  kg: number
}
export interface WeightPoint extends WeighIn {
  trend: number
}

/**
 * Smooths daily weigh-ins the way The Hacker's Diet does: each day moves the trend 10%
 * of the way toward the scale. A gap of n days counts as n steps toward the new reading,
 * so a weigh-in after a week away still pulls the trend most of the way.
 */
export function smoothWeight(points: WeighIn[], alpha = 0.1): WeightPoint[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date))
  const out: WeightPoint[] = []
  for (const p of sorted) {
    const prev = out[out.length - 1]
    if (!prev) {
      out.push({ ...p, trend: p.kg })
      continue
    }
    const gap = Math.max(1, daysBetween(prev.date, p.date))
    const pull = 1 - (1 - alpha) ** gap
    out.push({ ...p, trend: prev.trend + pull * (p.kg - prev.trend) })
  }
  return out
}

/** Least-squares slope of the weigh-ins, in kg per week; needs a week of data. */
export function weeklyRate(points: WeighIn[]): number | null {
  if (points.length < 3) return null
  const x0 = points[0].date
  const xs = points.map((p) => daysBetween(x0, p.date))
  if (Math.max(...xs) - Math.min(...xs) < 7) return null
  const mx = avg(xs)!
  const my = avg(points.map((p) => p.kg))!
  let num = 0
  let den = 0
  points.forEach((p, i) => {
    num += (xs[i] - mx) * (p.kg - my)
    den += (xs[i] - mx) ** 2
  })
  return den ? (num / den) * 7 : null
}

/* ---------- Calories ---------- */

export interface DayEnergy {
  date: string
  /** null when nothing was logged that day: an unlogged day is not a 0 kcal day. */
  eaten: number | null
  protein: number | null
  active: number
}

export function energyByDay(
  days: string[],
  food: { log_date: string; kcal: number; protein_g?: number | null }[],
  activity: { date: string; kcal: number }[],
): DayEnergy[] {
  const eaten = new Map<string, { kcal: number; protein: number }>()
  for (const f of food) {
    const e = eaten.get(f.log_date) ?? { kcal: 0, protein: 0 }
    e.kcal += f.kcal
    e.protein += f.protein_g ?? 0
    eaten.set(f.log_date, e)
  }
  const burned = new Map<string, number>()
  for (const a of activity) burned.set(a.date, (burned.get(a.date) ?? 0) + a.kcal)
  return days.map((date) => {
    const e = eaten.get(date)
    return { date, eaten: e ? Math.round(e.kcal) : null, protein: e ? Math.round(e.protein) : null, active: Math.round(burned.get(date) ?? 0) }
  })
}

export interface WeekEnergy {
  week: string
  /** Average over the days you logged food, not over all seven. */
  eaten: number | null
  loggedDays: number
  active: number
}

export function energyByWeek(days: DayEnergy[]): WeekEnergy[] {
  const weeks = new Map<string, DayEnergy[]>()
  for (const d of days) {
    const w = weekOf(d.date)
    weeks.set(w, [...(weeks.get(w) ?? []), d])
  }
  return [...weeks].map(([week, ds]) => {
    const logged = ds.filter((d) => d.eaten != null)
    const e = avg(logged.map((d) => d.eaten!))
    return { week, eaten: e == null ? null : Math.round(e), loggedDays: logged.length, active: Math.round(avg(ds.map((d) => d.active)) ?? 0) }
  })
}

export function energySummary(days: DayEnergy[]) {
  const logged = days.filter((d) => d.eaten != null)
  return {
    loggedDays: logged.length,
    avgEaten: logged.length ? Math.round(avg(logged.map((d) => d.eaten!))!) : null,
    avgProtein: logged.length ? Math.round(avg(logged.map((d) => d.protein ?? 0))!) : null,
    avgActive: days.length ? Math.round(avg(days.map((d) => d.active))!) : 0,
  }
}

/* ---------- Strength ---------- */

export interface VolumeSet {
  primary: string[]
  secondary: string[]
  set_type: string
}

/**
 * Hard sets per muscle per week: warm-ups don't count; a set counts fully for its
 * prime movers and half for the muscles that assist, the usual way to tally it.
 */
export function setsPerMuscle(sets: VolumeSet[], weeks: number): { muscle: string; sets: number }[] {
  const tally = new Map<string, number>()
  const add = (m: string, n: number) => tally.set(m, (tally.get(m) ?? 0) + n)
  for (const s of sets) {
    if (s.set_type === 'warmup') continue
    s.primary.forEach((m) => add(m, 1))
    s.secondary.forEach((m) => add(m, 0.5))
  }
  const w = Math.max(1, weeks)
  return [...tally]
    .map(([muscle, n]) => ({ muscle, sets: Math.round((n / w) * 10) / 10 }))
    .filter((x) => x.sets > 0)
    .sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle))
}

/* ---------- Bike ---------- */

export interface Ride {
  id: string
  date: string
  watts: number
  kg: number | null
  minutes: number
}

export function bikeSummary(rides: Ride[]) {
  if (!rides.length) return null
  const best = rides.reduce((b, r) => (r.watts > b.watts ? r : b))
  const latest = rides[rides.length - 1]
  const n = Math.min(3, Math.floor(rides.length / 2))
  // First few rides against the last few: one hard or easy day doesn't swing it.
  const change = n >= 1 ? avg(rides.slice(-n).map((r) => r.watts))! - avg(rides.slice(0, n).map((r) => r.watts))! : null
  return { best, latest, avg: Math.round(avg(rides.map((r) => r.watts))!), change: change == null ? null : Math.round(change) }
}

/* ---------- CSV ---------- */

/** RFC 4180: quote fields with commas, quotes or line breaks; double the quotes. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v == null) return ''
    const s = String(v)
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** Strong's columns, in Strong's order. */
export const STRONG_HEADER = ['Date', 'Workout Name', 'Duration', 'Exercise Name', 'Set Order', 'Weight', 'Reps', 'Distance', 'Seconds', 'Notes', 'Workout Notes', 'RPE']

/** "2026-12-18 07:05:00", local time. */
export function strongDate(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${fmt(d)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

/** "1h 5m", "45m". */
export function strongDuration(seconds: number): string {
  const m = Math.round(seconds / 60)
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}
