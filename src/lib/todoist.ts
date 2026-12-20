import { planSend, type ShoppingItem, type TaskLike } from '../food/shopping'

/*
 * Todoist, called straight from the app (its API allows any origin).
 * The personal API token stays in this phone's storage. It is never synced, logged
 * or put in error reports, and signing out removes it.
 */

const API = 'https://api.todoist.com/api/v1'
const KEY = 'workout-log-todoist'

export interface TodoistLink {
  token: string
  projectId: string
  projectName: string
}

export interface Project {
  id: string
  name: string
  inbox_project?: boolean
}

export class TodoistError extends Error {}

export function getTodoist(): TodoistLink | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TodoistLink | null
    return v?.token && v.projectId ? v : null
  } catch {
    return null
  }
}

export const setTodoist = (link: TodoistLink) => localStorage.setItem(KEY, JSON.stringify(link))
export const clearTodoist = () => localStorage.removeItem(KEY)

async function call<T>(token: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new TodoistError("Couldn't reach Todoist. Check your connection.")
  }
  // Messages never include the token or the response body.
  if (res.status === 401 || res.status === 403) throw new TodoistError('Todoist refused the token. Copy it again from Todoist → Settings → Integrations → Developer.')
  if (res.status === 429) throw new TodoistError('Todoist says too many requests. Try again in a minute.')
  if (!res.ok) throw new TodoistError(`Todoist returned an error (${res.status}).`)
  return (await res.json()) as T
}

async function all<T>(token: string, path: string): Promise<T[]> {
  const out: T[] = []
  let cursor: string | null = null
  do {
    const sep = path.includes('?') ? '&' : '?'
    const page: { results: T[]; next_cursor: string | null } = await call(token, `${path}${sep}limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    out.push(...page.results)
    cursor = page.next_cursor
  } while (cursor && out.length < 2000)
  return out
}

export const listProjects = (token: string) => all<Project>(token, '/projects')

export const createProject = (token: string, name: string) => call<Project>(token, '/projects', { name })

/**
 * Puts the ingredients in the linked project: an ingredient that already has an open
 * task there gets its amount raised; the rest become new tasks.
 */
export async function sendToTodoist(link: TodoistLink, items: ShoppingItem[]): Promise<{ added: number; updated: number }> {
  const open = await all<TaskLike>(link.token, `/tasks?project_id=${encodeURIComponent(link.projectId)}`)
  const plan = planSend(items, open)
  for (const u of plan.update) await call(link.token, `/tasks/${encodeURIComponent(u.id)}`, { content: u.content, description: u.description })
  for (const c of plan.create) await call(link.token, '/tasks', { ...c, project_id: link.projectId })
  return { added: plan.create.length, updated: plan.update.length }
}
