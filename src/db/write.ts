import { db } from './local'
import { requestSync } from './sync'
import { keyOf, SHARED_TABLES, type SyncedTable } from './types'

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
 * Stamps owner and updated_at, so callers pass only the fields they own. A shared row
 * (foods, recipes) keeps the family member who made it when someone else edits it.
 */
export async function save(...changes: Change[]): Promise<void> {
  const user_id = getCurrentUser()
  const now = new Date().toISOString()
  await db.transaction('rw', db.tables, async () => {
    for (const { table, row } of changes) {
      const owner = SHARED_TABLES.has(table) && typeof row.user_id === 'string' ? row.user_id : user_id
      const stamped = { ...row, user_id: owner, updated_at: now }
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
