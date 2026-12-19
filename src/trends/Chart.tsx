import { useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { daysBetween, shiftDays } from './aggregate'

// Hand-drawn SVG charts, sized to their card in real pixels so text never scales.
// Marks: 2px lines, ≥8px dots with a 2px surface ring, columns ≤24px with a rounded
// top, hairline solid grid, dashed reference line in the secondary text colour.

export interface Pt {
  x: string // local date
  y: number | null
}

interface Props {
  kind: 'line' | 'columns'
  series: Pt[]
  /** Gray context dots under the line (raw weigh-ins under the trend). */
  context?: Pt[]
  from: string
  to: string
  /** Column width: one day or one week (columns sit on the week's Monday). */
  bucket?: 'day' | 'week'
  /** CSS colour of the series, e.g. var(--red). */
  color: string
  dots?: boolean
  reference?: { value: number; label: string }
  /** Value text for labels and the tooltip, e.g. 82.4 → "82.4 kg". */
  format: (n: number) => string
  /** Tick text; defaults to format. */
  tick?: (n: number) => string
  /** Tooltip rows: series name and, optionally, the context name. */
  name: string
  contextName?: string
  /** Label the last point at the line's end. */
  endLabel?: boolean
  height?: number
}

const M = { top: 14, right: 14, bottom: 26, left: 42 }

export function TimeChart(p: Props) {
  const box = useRef<HTMLDivElement>(null)
  const width = useWidth(box)
  const [hover, setHover] = useState<number | null>(null)
  const height = p.height ?? 190

  const span = Math.max(1, daysBetween(p.from, p.to) + 1)
  const W = Math.max(0, width - M.left - M.right)
  const H = height - M.top - M.bottom
  const unit = p.bucket === 'week' ? 7 : 1
  // x is the centre of the point's bucket.
  const xOf = (date: string) => M.left + ((daysBetween(p.from, date) + unit / 2) / span) * W

  const points = p.series.filter((s): s is { x: string; y: number } => s.y != null)
  const ctx = (p.context ?? []).filter((s): s is { x: string; y: number } => s.y != null)
  const values = [...points.map((s) => s.y), ...ctx.map((s) => s.y), ...(p.reference ? [p.reference.value] : [])]
  const [lo, hi, ticks] = scale(values, p.kind === 'columns')
  const yOf = (v: number) => M.top + H - ((v - lo) / (hi - lo || 1)) * H
  const colW = Math.max(2, Math.min(24, (W / span) * unit - 2))

  // Keyboard and pointer both move the same highlighted index.
  function onPointer(e: PointerEvent) {
    if (!points.length) return
    const r = (e.currentTarget as SVGElement).getBoundingClientRect()
    const x = e.clientX - r.left
    let best = 0
    points.forEach((pt, i) => {
      if (Math.abs(xOf(pt.x) - x) < Math.abs(xOf(points[best].x) - x)) best = i
    })
    setHover(best)
  }
  function onKey(e: KeyboardEvent) {
    if (!points.length) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const d = e.key === 'ArrowRight' ? 1 : -1
      setHover((h) => Math.min(points.length - 1, Math.max(0, (h ?? (d > 0 ? -1 : points.length)) + d)))
    }
    if (e.key === 'Escape') setHover(null)
  }

  const hp = hover != null ? points[hover] : null
  const hx = hp ? xOf(hp.x) : 0
  const ctxAt = hp && p.contextName ? ctx.find((c) => c.x === hp.x) : undefined
  const last = points[points.length - 1]

  return (
    <div class="chart" ref={box} style={{ height: `${height}px` }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${p.name} chart. Use the arrow keys to read values; the table below has them all.`}
          tabIndex={0}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line class="grid" x1={M.left} x2={M.left + W} y1={yOf(t)} y2={yOf(t)} />
              <text class="tick" x={M.left - 8} y={yOf(t)} text-anchor="end" dominant-baseline="middle">
                {(p.tick ?? p.format)(t)}
              </text>
            </g>
          ))}
          {xTicks(p.from, p.to).map((d) => (
            <text key={d} class="tick" x={M.left + (daysBetween(p.from, d) / span) * W} y={height - 8} text-anchor="middle">
              {shortDate(d, span)}
            </text>
          ))}

          {p.kind === 'columns' &&
            points.map((pt, i) => {
              const x = xOf(pt.x) - colW / 2
              const y = yOf(pt.y)
              const h = Math.max(0, yOf(lo) - y)
              const r = Math.min(4, colW / 2, h)
              return (
                <path
                  key={pt.x}
                  class={`col${hover === i ? ' on' : ''}`}
                  style={{ fill: p.color }}
                  d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + colW - r} Q${x + colW},${y} ${x + colW},${y + r} V${y + h} Z`}
                />
              )
            })}

          {p.reference && (
            <g class="ref">
              <line x1={M.left} x2={M.left + W} y1={yOf(p.reference.value)} y2={yOf(p.reference.value)} />
              <text x={M.left + W} y={yOf(p.reference.value) - 6} text-anchor="end">
                {p.reference.label}
              </text>
            </g>
          )}

          {ctx.map((pt) => (
            <circle key={pt.x} class="ctx-dot" cx={xOf(pt.x)} cy={yOf(pt.y)} r={3} />
          ))}

          {p.kind === 'line' && points.length > 1 && (
            <polyline class="line" style={{ stroke: p.color }} points={points.map((pt) => `${xOf(pt.x)},${yOf(pt.y)}`).join(' ')} />
          )}
          {p.kind === 'line' &&
            (p.dots ? points : last ? [last] : []).map((pt) => <circle key={pt.x} class="dot" style={{ fill: p.color }} cx={xOf(pt.x)} cy={yOf(pt.y)} r={4} />)}
          {p.endLabel && last && (
            <text class="end-label" x={Math.min(xOf(last.x), M.left + W)} y={yOf(last.y) - 10} text-anchor="end">
              {p.format(last.y)}
            </text>
          )}

          {hp && (
            <g class="hover" aria-hidden="true">
              <line x1={hx} x2={hx} y1={M.top} y2={M.top + H} />
              {p.kind === 'line' && <circle class="dot" style={{ fill: p.color }} cx={hx} cy={yOf(hp.y)} r={5} />}
            </g>
          )}
        </svg>
      )}
      {hp && (
        <div class="tip" style={{ left: `${Math.min(Math.max(hx, 70), width - 70)}px` }} role="status">
          <b>{p.format(hp.y)}</b>
          <span>
            <i class="key" style={{ background: p.color }} /> {p.name}
          </span>
          {ctxAt && (
            <span>
              <i class="key ctx" /> {p.contextName} {p.format(ctxAt.y)}
            </span>
          )}
          <span class="muted">{longDate(hp.x, p.bucket)}</span>
        </div>
      )}
      {!points.length && <p class="chart-empty muted">Nothing logged in this period yet.</p>}
    </div>
  )
}

/** A chart's numbers as a table, for screen readers and anyone who wants exact values. */
export function TableView({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return null
  return (
    <details class="table-view">
      <summary>Show as table</summary>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

/** Ranked horizontal bars, one hue, each value at the bar's tip. */
export function MeterList({ rows, color, format }: { rows: { label: string; value: number }[]; color: string; format: (n: number) => string }) {
  const max = Math.max(...rows.map((r) => r.value), 0)
  return (
    <ul class="meters">
      {rows.map((r) => (
        <li key={r.label} tabIndex={0} aria-label={`${r.label}: ${format(r.value)}`}>
          <span class="meter-name">{r.label}</span>
          <span class="meter-track">
            <span class="meter-fill" style={{ width: `${max ? (r.value / max) * 100 : 0}%`, background: color }} />
          </span>
          <span class="meter-value">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  )
}

export function Stat({ label, value, note }: { label: string; value: ComponentChildren; note?: ComponentChildren }) {
  return (
    <div class="stat">
      <span class="stat-label">{label}</span>
      <b class="stat-value">{value}</b>
      {note && <span class="stat-note">{note}</span>}
    </div>
  )
}

/* ---------- helpers ---------- */

function useWidth(ref: { current: HTMLElement | null }): number {
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return w
}

/** Clean ticks (1, 2, 2.5 or 5 × 10ⁿ); columns start at zero, lines hug their data. */
export function scale(values: number[], fromZero: boolean): [number, number, number[]] {
  if (!values.length) return [0, 1, [0, 1]]
  let lo = fromZero ? 0 : Math.min(...values)
  let hi = Math.max(...values)
  if (hi === lo) {
    hi += fromZero ? 1 : 1
    lo -= fromZero ? 0 : 1
  }
  const raw = (hi - lo) / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  const start = Math.floor(lo / step) * step
  const end = Math.ceil(hi / step) * step
  const ticks: number[] = []
  for (let t = start; t <= end + step / 2; t += step) ticks.push(Math.round(t * 1000) / 1000)
  return [start, end, ticks]
}

/** About four labels: Mondays for short spans, month starts for long ones. */
function xTicks(from: string, to: string): string[] {
  const span = daysBetween(from, to) + 1
  const out: string[] = []
  if (span <= 45) {
    let d = from
    while (toDate(d).getDay() !== 1 && d <= to) d = shiftDays(d, 1) // first Monday
    for (; d <= to; d = shiftDays(d, 7)) out.push(d)
    return span > 28 ? out.filter((_, i) => i % 2 === 0) : out
  }
  const [y, m] = from.split('-').map(Number)
  const every = span > 200 ? 3 : span > 100 ? 2 : 1
  for (let i = 1; ; i++) {
    const d = new Date(y, m - 1 + i, 1)
    const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
    if (s > to) break
    if ((i - 1) % every === 0) out.push(s)
  }
  return out
}

const toDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day)
}

function shortDate(d: string, span: number): string {
  return span <= 45
    ? toDate(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    : toDate(d).toLocaleDateString(undefined, { month: 'short' })
}

export function longDate(d: string, bucket?: 'day' | 'week'): string {
  const s = toDate(d).toLocaleDateString(undefined, { weekday: bucket === 'week' ? undefined : 'short', day: 'numeric', month: 'short' })
  return bucket === 'week' ? `Week of ${s}` : s
}
