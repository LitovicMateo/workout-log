import { useEffect, useState } from 'preact/hooks'
import { liveQuery } from 'dexie'
import { supabase } from '../lib/supabase'
import { db } from './local'
import { keyOf, SYNCED_TABLES } from './types'

/*
 * Two moves, one user, last write wins:
 *  1. push: upsert every row named in the outbox, then clear those entries.
 *  2. pull: per table, fetch rows whose server updated_at is past the saved cursor.
 *
 * updated_at is never sent. The server sets it (default now() on insert, a
 * trigger on update), so pull cursors always compare server clocks and a phone
 * with a wrong clock can't hide rows from another device.
 */

const PAGE = 1000
const PUSH_CHUNK = 500
const TIMESTAMP_FIELDS = ['updated_at', 'deleted_at', 'started_at', 'eaten_at']

export type SyncState = 'disabled' | 'idle' | 'syncing' | 'offline' | 'error'
export interface SyncStatus {
  state: SyncState
  lastSync: string | null
  error: string | null
}

let status: SyncStatus = { state: 'disabled', lastSync: null, error: null }
const listeners = new Set<(s: SyncStatus) => void>()
const setStatus = (patch: Partial<SyncStatus>) => {
  status = { ...status, ...patch }
  listeners.forEach((f) => f(status))
}

let enabled = false
let running: Promise<void> | null = null
let again = false
let timer: ReturnType<typeof setTimeout> | undefined
let interval: ReturnType<typeof setInterval> | undefined

async function push() {
  const sb = supabase!
  const items = await db.outbox.orderBy('seq').toArray()
  if (!items.length) return
  const lastSeq = items[items.length - 1].seq!
  // Table order satisfies foreign keys: workouts before cardio, and so on.
  for (const table of SYNCED_TABLES) {
    const keys = [...new Set(items.filter((i) => i.table === table).map((i) => i.key))]
    if (!keys.length) continue
    const rows = (await db.table(table).bulkGet(keys))
      .filter(Boolean)
      .map(({ updated_at: _ignored, ...rest }) => rest)
    for (let i = 0; i < rows.length; i += PUSH_CHUNK) {
      const { error } = await sb.from(table).upsert(rows.slice(i, i + PUSH_CHUNK))
      if (error) throw new Error(`${table}: ${error.message}`)
    }
  }
  // Only what was pushed: changes made meanwhile have a higher seq and go next time.
  await db.outbox.where('seq').belowOrEqual(lastSeq).delete()
}

async function pull() {
  const sb = supabase!
  for (const table of SYNCED_TABLES) {
    const cursorKey = `cursor:${table}`
    let cursor = (await db.meta.get(cursorKey))?.value as string | undefined
    for (;;) {
      let q = sb.from(table).select('*').order('updated_at', { ascending: true }).limit(PAGE)
      if (cursor) q = q.gt('updated_at', cursor)
      const { data, error } = await q
      if (error) throw new Error(`${table}: ${error.message}`)
      if (!data?.length) break
      // A row with unpushed local edits keeps the local version; it wins on the next push.
      const pending = new Set(
        (await db.outbox.where('table').equals(table).toArray()).map((i) => i.key),
      )
      const incoming = data.filter((r) => !pending.has(keyOf(table, r))).map(normalise)
      await db.transaction('rw', db.table(table), db.meta, async () => {
        await db.table(table).bulkPut(incoming)
        cursor = data[data.length - 1].updated_at as string
        await db.meta.put({ key: cursorKey, value: cursor })
      })
      if (data.length < PAGE) break
    }
  }
}

/** Server timestamps ("…+00:00", microseconds) → the app's ISO form, so string sorting works. */
function normalise(row: Record<string, unknown>) {
  const out = { ...row }
  for (const f of TIMESTAMP_FIELDS) {
    if (typeof out[f] === 'string') out[f] = new Date(out[f] as string).toISOString()
  }
  return out
}

export function runSync(): Promise<void> {
  if (!enabled || !supabase) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  if (!navigator.onLine) {
    setStatus({ state: 'offline' })
    return Promise.resolve()
  }
  running = (async () => {
    setStatus({ state: 'syncing', error: null })
    try {
      await push()
      await pull()
      const lastSync = new Date().toISOString()
      await db.meta.put({ key: 'lastSync', value: lastSync })
      setStatus({ state: 'idle', lastSync })
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      setStatus(
        navigator.onLine && !/fetch|network/i.test(message)
          ? { state: 'error', error: message }
          : { state: 'offline' },
      )
    } finally {
      running = null
      if (again) {
        again = false
        void runSync()
      }
    }
  })()
  return running
}

/** Debounced sync after a local write, so a burst of edits becomes one push. */
export function requestSync() {
  clearTimeout(timer)
  timer = setTimeout(() => void runSync(), 1500)
}

const onOnline = () => void runSync()
const onVisible = () => document.visibilityState === 'visible' && void runSync()

export async function startSync() {
  if (enabled || !supabase) return
  enabled = true
  const last = (await db.meta.get('lastSync'))?.value as string | undefined
  setStatus({ state: 'idle', lastSync: last ?? null })
  addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  interval = setInterval(() => void runSync(), 5 * 60_000)
  void runSync()
}

export function stopSync() {
  enabled = false
  removeEventListener('online', onOnline)
  document.removeEventListener('visibilitychange', onVisible)
  clearInterval(interval)
  clearTimeout(timer)
  setStatus({ state: 'disabled', lastSync: null, error: null })
}

export function useSyncStatus(): SyncStatus & { pending: number } {
  const [s, setS] = useState(status)
  const [pending, setPending] = useState(0)
  useEffect(() => {
    listeners.add(setS)
    const sub = liveQuery(() => db.outbox.count()).subscribe({ next: setPending })
    return () => {
      listeners.delete(setS)
      sub.unsubscribe()
    }
  }, [])
  return { ...s, pending }
}
