import { useEffect, useState } from 'preact/hooks'
import { liveQuery } from 'dexie'
import { db } from '../db/local'
import type { CustomExercise, Tracking } from '../db/types'
import { byName } from '../lib/text'

/** Pinned free-exercise-db release. public/data/exercises.json is its dist file. */
export const FEDB_VERSION = '1.1.0'
const IMAGE_BASE = `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@${FEDB_VERSION}/exercises/`

interface RawExercise {
  id: string
  name: string
  force: 'pull' | 'push' | 'static' | null
  level: 'beginner' | 'intermediate' | 'expert'
  mechanic: 'compound' | 'isolation' | null
  equipment: string | null
  primaryMuscles: string[]
  secondaryMuscles: string[]
  instructions: string[]
  category: string
  images: string[]
}

export interface Exercise extends Omit<RawExercise, 'level'> {
  level: RawExercise['level'] | null
  tracking: Tracking
  custom: boolean
}

export const MUSCLES = [
  'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'glutes', 'hamstrings',
  'lats', 'lower back', 'middle back', 'neck', 'quadriceps', 'shoulders', 'traps', 'triceps',
] as const

export const EQUIPMENT = [
  'barbell', 'dumbbell', 'cable', 'machine', 'body only', 'kettlebells', 'bands', 'e-z curl bar',
  'medicine ball', 'exercise ball', 'foam roll', 'other',
] as const

/** The dataset has no tracking type, so derive one from its fields. */
export function trackingFor(e: Pick<RawExercise, 'category' | 'force' | 'equipment'>): Tracking {
  if (e.category === 'cardio') return 'distance_duration'
  if (e.category === 'stretching' || e.force === 'static') return 'duration'
  if (e.equipment === 'body only') return 'reps'
  return 'weight_reps'
}

export const imageUrl = (path: string) => IMAGE_BASE + path

const HEAVY_LOWER = new Set(['quadriceps', 'hamstrings', 'glutes', 'lower back'])
/** Barbell compound lifts for the legs or back: squats, deadlifts and the like. */
export const isHeavyLower = (e: Exercise) =>
  e.equipment === 'barbell' && e.mechanic === 'compound' && e.primaryMuscles.some((m) => HEAVY_LOWER.has(m))

let base: Promise<Exercise[]> | null = null

function loadBase(): Promise<Exercise[]> {
  base ??= fetch(`${import.meta.env.BASE_URL}data/exercises.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`Exercise list failed to load (${r.status})`)
      return r.json() as Promise<RawExercise[]>
    })
    .then((rows) => rows.map((r) => ({ ...r, tracking: trackingFor(r), custom: false })))
    .catch((e) => {
      base = null // allow a retry
      throw e
    })
  return base
}

function fromCustom(c: CustomExercise): Exercise {
  return {
    id: c.id,
    name: c.name,
    force: null,
    level: null,
    mechanic: null,
    equipment: c.equipment ?? null,
    primaryMuscles: c.primary_muscles,
    secondaryMuscles: c.secondary_muscles,
    instructions: c.instructions ?? [],
    category: c.category ?? 'strength',
    images: [],
    tracking: c.tracking,
    custom: true,
  }
}

export interface Catalog {
  list: Exercise[]
  byId: Map<string, Exercise>
}

/** The full catalog plus your own exercises, sorted by name. */
export function useCatalog(): { catalog: Catalog | null; error: string | null } {
  const [raw, setRaw] = useState<Exercise[] | null>(null)
  const [custom, setCustom] = useState<CustomExercise[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadBase().then(setRaw, (e) => setError(e instanceof Error ? e.message : String(e)))
    const sub = liveQuery(() => db.exercises_custom.filter((c) => !c.deleted_at).toArray()).subscribe({ next: setCustom })
    return () => sub.unsubscribe()
  }, [])

  if (!raw) return { catalog: null, error }
  const list = [...raw, ...custom.map(fromCustom)].sort(byName)
  return { catalog: { list, byId: new Map(list.map((e) => [e.id, e])) }, error }
}

/** Placeholder for an exercise id the catalog doesn't know (e.g. a deleted custom one). */
export const unknownExercise = (id: string): Exercise => ({
  id,
  name: id.replace(/_/g, ' '),
  force: null,
  level: null,
  mechanic: null,
  equipment: null,
  primaryMuscles: [],
  secondaryMuscles: [],
  instructions: [],
  category: 'strength',
  images: [],
  tracking: 'weight_reps',
  custom: true,
})
