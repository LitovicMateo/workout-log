import { useEffect, useState } from 'preact/hooks'

// One rest timer for the whole app. It starts when you tick a set and ends with
// a vibration (Android) and a short beep. Browsers pause timers while the phone
// is locked, so the alert only sounds if the app is on screen.

const KEY = 'workout-log-rest-seconds'
let endsAt: number | null = null
let total = loadDefault()
let timeout: ReturnType<typeof setTimeout> | undefined
let audio: AudioContext | null = null
const listeners = new Set<() => void>()

function loadDefault(): number {
  try {
    const v = Number(localStorage.getItem(KEY))
    return v >= 15 && v <= 600 ? v : 90
  } catch {
    return 90
  }
}

const emit = () => listeners.forEach((f) => f())

export function startRest(seconds = total) {
  total = seconds
  endsAt = Date.now() + seconds * 1000
  // Must happen inside the tap, or iOS keeps audio locked.
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch {
    /* no audio: vibration only */
  }
  schedule()
  emit()
}

/** Changes the running rest and remembers the new length as the default. */
export function adjustRest(delta: number) {
  if (!endsAt) return
  endsAt += delta * 1000
  total = Math.min(600, Math.max(15, total + delta))
  try {
    localStorage.setItem(KEY, String(total))
  } catch {
    /* fine */
  }
  if (endsAt <= Date.now()) finish(false)
  else {
    schedule()
    emit()
  }
}

export function stopRest() {
  endsAt = null
  clearTimeout(timeout)
  emit()
}

function schedule() {
  clearTimeout(timeout)
  timeout = setTimeout(() => finish(true), Math.max(0, endsAt! - Date.now()))
}

function finish(alert: boolean) {
  endsAt = null
  if (alert) {
    navigator.vibrate?.([200, 100, 200])
    beep()
  }
  emit()
}

function beep() {
  const ctx = audio
  if (!ctx) return
  for (const t of [0, 0.25]) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const at = ctx.currentTime + t
    o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(0.3, at + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18)
    o.connect(g).connect(ctx.destination)
    o.start(at)
    o.stop(at + 0.2)
  }
}

export function useRest(): { remaining: number; total: number; running: boolean } {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((x) => x + 1)
    listeners.add(f)
    const iv = setInterval(() => endsAt && f(), 250)
    return () => {
      listeners.delete(f)
      clearInterval(iv)
    }
  }, [])
  return { remaining: endsAt ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : 0, total, running: endsAt !== null }
}

/** Re-renders every second, for clocks. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(iv)
  }, [])
  return now
}
