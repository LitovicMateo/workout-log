import { db } from './local'
import { requestSync } from './sync'
import { keyOf, type SyncedTable } from './types'

let currentUser: string | null = null

/** Set by the app shell once someone is signed in. */
export function setCurrentUser(id: string | null) {
  currentUser = id
}

export function getCurrentUser(): string {
  if (!currentUser) throw new Error('Not signed in')
  return currentUser
}

export type Change = { table: SyncedTable; row: Record<string, unknown> }

/**
 * Writes rows to the phone and queues them for sync, all or nothing.
 * Stamps owner and updated_at, so callers pass only the fields they own.
 */
export async function save(...changes: Change[]): Promise<void> {
  const user_id = getCurrentUser()
  const now = new Date().toISOString()
  await db.transaction('rw', db.tables, async () => {
    for (const { table, row } of changes) {
      const stamped = { ...row, user_id, updated_at: now }
      await db.table(table).put(stamped)
      await db.outbox.add({ table, key: keyOf(table, stamped), queued_at: now })
    }
  })
  requestSync()
}

/** Soft delete: other devices learn about it on their next pull. */
export async function remove(table: SyncedTable, key: string): Promise<void> {
  const row = await db.table(table).get(key)
  if (row) await save({ table, row: { ...row, deleted_at: new Date().toISOString() } })
}
