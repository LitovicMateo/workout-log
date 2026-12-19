import type { Tracking, WorkoutSet } from '../db/types'

const n = (v: number) => (Math.round(v * 100) / 100).toLocaleString()

/** "60 × 8", "× 12", "+10 × 6", "45 s", "1.2 km · 10 min". Empty when the set has no values. */
export function setText(s: Pick<WorkoutSet, 'weight_kg' | 'reps' | 'duration_s' | 'distance_m'>, tracking: Tracking): string {
  switch (tracking) {
    case 'reps':
      return s.reps ? `× ${s.reps}` : ''
    case 'weighted_bodyweight':
      return s.reps ? `${s.weight_kg ? `+${n(s.weight_kg)} ` : ''}× ${s.reps}` : ''
    case 'assisted_bodyweight':
      return s.reps ? `${s.weight_kg ? `−${n(s.weight_kg)} ` : ''}× ${s.reps}` : ''
    case 'duration':
      return s.duration_s ? `${s.duration_s} s` : ''
    case 'distance_duration': {
      const bits = []
      if (s.distance_m) bits.push(`${n(s.distance_m / 1000)} km`)
      if (s.duration_s) bits.push(`${n(s.duration_s / 60)} min`)
      return bits.join(' · ')
    }
    default:
      return s.reps ? `${n(s.weight_kg ?? 0)} × ${s.reps}` : ''
  }
}

/** Input columns for a tracking type: [field, header]. */
export function columns(tracking: Tracking): [keyof WorkoutSet, string][] {
  switch (tracking) {
    case 'reps':
      return [['reps', 'Reps']]
    case 'weighted_bodyweight':
      return [['weight_kg', '+kg'], ['reps', 'Reps']]
    case 'assisted_bodyweight':
      return [['weight_kg', '−kg'], ['reps', 'Reps']]
    case 'duration':
      return [['duration_s', 'Sec']]
    case 'distance_duration':
      return [['distance_m', 'km'], ['duration_s', 'Min']]
    default:
      return [['weight_kg', 'kg'], ['reps', 'Reps']]
  }
}

/** Stored value → input text, and back. Distance is shown in km, cardio time in minutes. */
export function toInput(field: keyof WorkoutSet, v: unknown, tracking: Tracking): string {
  if (v == null || v === '') return ''
  const x = Number(v)
  if (field === 'distance_m') return n(x / 1000)
  if (field === 'duration_s' && tracking === 'distance_duration') return n(x / 60)
  return n(x)
}

export function fromInput(field: keyof WorkoutSet, text: string, tracking: Tracking): number | null {
  const t = text.trim().replace(',', '.')
  if (!t) return null
  const x = Number(t)
  if (!Number.isFinite(x) || x < 0) return null
  if (field === 'distance_m') return Math.round(x * 1000)
  if (field === 'duration_s') return Math.round(tracking === 'distance_duration' ? x * 60 : x)
  if (field === 'reps') return Math.round(x)
  return x
}

export const usesWeight = (t: Tracking) => t === 'weight_reps' || t === 'weighted_bodyweight'

export const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
