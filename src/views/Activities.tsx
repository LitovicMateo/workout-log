import type { ComponentType } from 'preact'
import { useState } from 'preact/hooks'
import { duration, int, num, one, pace } from '../calc/format'
import { localDate } from '../db/local'
import { activities, getProfile, useLive, weekStart, type Activity } from '../db/queries'
import { logWeight, recentWeighIns } from '../db/trends'
import { shiftDays, smoothWeight } from '../trends/aggregate'
import { HistorySwitch } from './Trends'
import { dayLog } from '../db/food'
import type { FoodLogEntry } from '../db/types'
import { href } from '../lib/router'
import { setTarget } from '../food/target'
import { mealFor, totals } from '../food/nutrition'
import { IconBike, IconMeal, IconScan, IconTrain, IconWalk } from '../icons'

/* ---------- Today ---------- */

export function Today() {
  const today = localDate()
  // Two days back covers any time zone offset; then keep only today's local date.
  const since = new Date(Date.now() - 2 * 86400000).toISOString()
  const list = useLive(() => activities(since), [], null as Activity[] | null)
  const todays = (list ?? []).filter((a) => localDate(new Date(a.started_at)) === today)
  const active = todays.reduce((s, a) => s + (a.kcal_active ?? 0), 0)
  const minutes = todays.reduce((s, a) => s + a.duration_s, 0) / 60
  const km = todays.reduce((s, a) => s + (a.cardio?.distance_m ?? 0), 0) / 1000
  const food = useLive(() => dayLog(today), [today], [] as FoodLogEntry[])
  const profile = useLive(getProfile, [], null)
  const eaten = totals(food).kcal
  const target = profile?.kcal_target ?? null
  const left = target != null ? Math.round(target + active - eaten) : null

  return (
    <div class="stack">
      <p class="muted date">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <section class="card budget">
        <Ring share={target ? Math.min(1, eaten / (target + active)) : Math.min(1, active / 500)} />
        <div>
          <div class="big">{left != null ? int(Math.abs(left)) : int(active)}</div>
          <div>{left == null ? 'active kcal today' : left >= 0 ? 'kcal left today' : 'kcal over today'}</div>
          <div class="muted">
            {left != null
              ? `${int(eaten)} eaten · ${int(active)} burned`
              : `${int(eaten)} kcal eaten${todays.length ? ` · ${int(minutes)} min · ${one(km)} km` : ''}`}
          </div>
        </div>
      </section>
      <div class="quick">
        <QuickLink to={href('scan')} label="Scan" tone="green" Icon={IconScan} />
        <QuickLink to={href('meals')} label="Meal" tone="violet" Icon={IconMeal} onClick={() => setTarget({ date: today, meal: mealFor() })} />
        <QuickLink to={href('train')} label="Lift" tone="red" Icon={IconTrain} />
        <QuickLink to={href('cardio', 'bike')} label="Bike" tone="blue" Icon={IconBike} />
        <QuickLink to={href('cardio', 'walk')} label="Walk" tone="ink" Icon={IconWalk} />
      </div>
      {list === null ? null : todays.length ? (
        <section class="list">
          {todays.map((a) => (
            <ActivityRow key={a.id} a={a} />
          ))}
        </section>
      ) : (
        <Empty title="Nothing logged yet" text="Tap Lift to start a workout, or Bike or Walk after a session." />
      )}
      <WeighIn />
    </div>
  )
}

/** Today's weigh-in, with the smoothed trend of the last 30 days beside it. */
function WeighIn() {
  const today = localDate()
  const rows = useLive(() => recentWeighIns(30), [], null)
  const [kg, setKg] = useState('')
  const [editing, setEditing] = useState(false)
  if (!rows) return null
  const all = smoothWeight(rows)
  const recent = all.filter((p) => p.date >= shiftDays(today, -29))
  const todays = all.find((p) => p.date === today)
  const last = all[all.length - 1]
  const monthAgo = recent[0]
  const change = last && monthAgo && last !== monthAgo ? last.trend - monthAgo.trend : null
  const v = num(kg)
  const valid = v != null && v >= 25 && v <= 350

  async function submit(e: Event) {
    e.preventDefault()
    if (!valid) return
    await logWeight(v!)
    setKg('')
    setEditing(false)
  }

  return (
    <section class="card weigh-in">
      <div class="card-head">
        <h2>Weight</h2>
        <a class="link small" href={href('history', 'trends')}>
          Trends
        </a>
      </div>
      <div class="weigh-row">
        <div>
          {last ? (
            <>
              <b class="stat-value">{one(last.trend)} kg</b>
              <div class="muted small">
                trend{change != null ? ` · ${change > 0 ? '+' : change < 0 ? '−' : '±'}${one(Math.abs(change))} kg in 30 days` : ''}
              </div>
            </>
          ) : (
            <div class="muted small">Weigh in each morning for a steady trend line.</div>
          )}
        </div>
        {recent.length > 1 && <Sparkline values={recent.map((p) => p.trend)} />}
      </div>
      {todays && !editing ? (
        <p class="muted small weigh-done">
          Today: {one(todays.kg)} kg.{' '}
          <button class="link" type="button" onClick={() => (setKg(String(todays.kg)), setEditing(true))}>
            Change
          </button>
        </p>
      ) : (
        <form class="weigh-form" onSubmit={submit}>
          <label class="sr-only" for="w-kg">
            Weight today in kg
          </label>
          <input id="w-kg" type="text" inputMode="decimal" placeholder={last ? one(last.kg) : 'kg'} value={kg} onInput={(e) => setKg(e.currentTarget.value)} />
          <span class="muted">kg</span>
          <button class="btn primary" disabled={!valid}>
            Save
          </button>
        </form>
      )}
    </section>
  )
}

function Sparkline({ values }: { values: number[] }) {
  const w = 96
  const h = 32
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const y = (v: number) => 3 + (hi === lo ? (h - 6) / 2 : (1 - (v - lo) / (hi - lo)) * (h - 6))
  const pts = values.map((v, i) => [3 + (i / (values.length - 1)) * (w - 6), y(v)])
  const [ex, ey] = pts[pts.length - 1]
  return (
    <svg class="spark" width={w} height={h} aria-hidden="true">
      <polyline points={pts.map((p) => p.join(',')).join(' ')} />
      <circle cx={ex} cy={ey} r={3} />
    </svg>
  )
}

/** Progress ring toward a nominal 500 active kcal. */
function Ring({ share }: { share: number }) {
  const c = 2 * Math.PI * 32
  return (
    <svg viewBox="0 0 80 80" width="84" height="84" aria-hidden="true">
      <circle cx="40" cy="40" r="32" class="ring-bg" />
      {share > 0 && (
        <circle cx="40" cy="40" r="32" class="ring-fg" stroke-dasharray={`${share * c} ${c}`} transform="rotate(-90 40 40)" />
      )}
    </svg>
  )
}

function QuickLink({ to, label, tone, Icon, onClick }: { to: string; label: string; tone: string; Icon: ComponentType; onClick?: () => void }) {
  return (
    <a class={`quick-btn ${tone}`} href={to} onClick={onClick}>
      <Icon />
      <span>{label}</span>
    </a>
  )
}

/* ---------- History ---------- */

export function History() {
  const list = useLive(() => activities(), [], null as Activity[] | null)
  if (list === null) return null
  if (!list.length)
    return (
      <div class="stack">
        <HistorySwitch on="log" />
        <Empty title="No history yet" text="Every workout, ride and walk you log appears here, newest first." />
      </div>
    )

  const ws = weekStart().toISOString()
  const week = list.filter((a) => a.started_at >= ws)
  const rides = week.filter((a) => a.cardio?.modality === 'stationary_bike' && a.cardio.avg_watts)
  const avgW = rides.length ? rides.reduce((s, a) => s + a.cardio!.avg_watts! * a.duration_s, 0) / rides.reduce((s, a) => s + a.duration_s, 0) : null

  const days = new Map<string, Activity[]>()
  for (const a of list) {
    const d = localDate(new Date(a.started_at))
    days.set(d, [...(days.get(d) ?? []), a])
  }

  return (
    <div class="stack">
      <HistorySwitch on="log" />
      <section class="card">
        <h2>This week</h2>
        <div class="result-row">
          <Stat v={String(week.length)} l={week.length === 1 ? 'session' : 'sessions'} />
          <Stat v={one(week.reduce((s, a) => s + (a.cardio?.distance_m ?? 0), 0) / 1000)} l="km" />
          <Stat v={int(week.reduce((s, a) => s + (a.kcal_active ?? 0), 0))} l="active kcal" />
          <Stat v={avgW ? int(avgW) : '–'} l="avg bike W" />
        </div>
      </section>
      {[...days].map(([day, items]) => (
        <section key={day} class="list">
          <h3 class="day">{dayLabel(day)}</h3>
          {items.map((a) => (
            <ActivityRow key={a.id} a={a} />
          ))}
        </section>
      ))}
    </div>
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

/* ---------- Shared ---------- */

function ActivityRow({ a }: { a: Activity }) {
  const c = a.cardio
  const isBike = c?.modality === 'stationary_bike'
  const km = c ? c.distance_m / 1000 : 0
  const bits = [duration(a.duration_s)]
  if (km > 0) bits.push(`${one(km)} km`)
  if (isBike && c?.avg_watts) bits.push(`${int(c.avg_watts)} W`)
  if (!isBike && km > 0) bits.push(pace(a.duration_s / km))
  if (a.stats) {
    bits.push(`${a.stats.sets} sets`)
    if (a.stats.volumeKg > 0) bits.push(`${int(a.stats.volumeKg)} kg`)
  }
  const Icon = isBike ? IconBike : a.kind === 'walk' ? IconWalk : IconTrain
  const time = new Date(a.started_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  const to = a.kind === 'strength' ? href('workout', a.id) : href('cardio', a.id)

  return (
    <a class={`row ${isBike ? 'blue' : a.kind === 'walk' ? 'ink' : 'red'}`} href={to}>
      <span class="row-icon">
        <Icon />
      </span>
      <span class="row-text">
        <b>{isBike ? 'Stationary bike' : a.kind === 'walk' ? 'Walk' : a.title ?? 'Workout'}</b>
        <span class="muted">
          {time} · {bits.join(' · ')}
        </span>
      </span>
      <span class="row-kcal">
        <b>{int(a.kcal_active ?? 0)}</b>
        <span class="muted">kcal</span>
      </span>
    </a>
  )
}

function dayLabel(d: string): string {
  const today = localDate()
  const y = new Date()
  y.setDate(y.getDate() - 1)
  if (d === today) return 'Today'
  if (d === localDate(y)) return 'Yesterday'
  const [yy, mm, dd] = d.split('-').map(Number)
  return new Date(yy, mm - 1, dd).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <section class="empty">
      <h2>{title}</h2>
      <p class="muted">{text}</p>
    </section>
  )
}
