/** Epley estimated one-rep max. A single is taken as-is. */
export function e1rm(kg: number | null | undefined, reps: number | null | undefined): number {
  if (!kg || !reps || kg <= 0 || reps <= 0) return 0
  return reps === 1 ? kg : kg * (1 + reps / 30)
}

/** Resistance-training entries from the 2024 Adult Compendium of Physical Activities. */
export const STRENGTH_METS = [
  { code: '02054', met: 3.5, label: 'Multiple exercises, 8–15 reps' },
  { code: '02052', met: 5.0, label: 'Squats and deadlifts focus' },
  { code: '02055', met: 5.8, label: 'Circuit with supersets' },
  { code: '02050', met: 6.0, label: 'Vigorous powerlifting or bodybuilding' },
  { code: '02056', met: 3.0, label: 'Bodyweight, general' },
  { code: '02057', met: 6.5, label: 'Bodyweight, high intensity' },
] as const
export type MetCode = (typeof STRENGTH_METS)[number]['code']

export const metFor = (code: string | null | undefined) => STRENGTH_METS.find((m) => m.code === code) ?? STRENGTH_METS[0]

export interface SessionShape {
  durationS: number
  /** One entry per completed set. */
  sets: { bodyweight: boolean; heavyLower: boolean }[]
  rpe?: number | null
}

/**
 * Picks the Compendium entry that best fits a finished session. The user can
 * always change it; this only sets a sensible default.
 */
export function suggestMet({ durationS, sets, rpe }: SessionShape): { code: MetCode; reason: string } {
  const n = sets.length
  if (!n || !(durationS > 0)) return { code: '02054', reason: 'General resistance training.' }
  const share = (f: (s: SessionShape['sets'][number]) => boolean) => sets.filter(f).length / n
  const setsPerMin = n / (durationS / 60)
  const hard = (rpe ?? 0) >= 8

  if (share((s) => s.bodyweight) >= 0.7)
    return setsPerMin >= 0.5 || hard
      ? { code: '02057', reason: 'Mostly bodyweight work at a fast pace or high effort.' }
      : { code: '02056', reason: 'Mostly bodyweight work.' }
  if (setsPerMin >= 0.6) return { code: '02055', reason: `${n} sets in ${Math.round(durationS / 60)} min: short rests, circuit pace.` }
  if ((rpe ?? 0) >= 9) return { code: '02050', reason: 'Very hard session (RPE 9–10).' }
  if (share((s) => s.heavyLower) >= 0.4) return { code: '02052', reason: 'Many heavy squat, deadlift or similar sets.' }
  return { code: '02054', reason: 'Multiple exercises at normal rests.' }
}

/** kcal = MET × kg × hours; active leaves out the resting 1 MET. */
export function strengthKcal(met: number, weightKg: number, durationS: number) {
  const hours = durationS / 3600
  return { gross: met * weightKg * hours, active: Math.max(0, (met - 1) * weightKg * hours) }
}
