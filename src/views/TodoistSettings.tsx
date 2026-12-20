import { useState } from 'preact/hooks'
import { clearTodoist, createProject, getTodoist, listProjects, setTodoist, TodoistError, type Project, type TodoistLink } from '../lib/todoist'
import { useOnline } from '../lib/device'

const TOKEN_PAGE = 'https://app.todoist.com/app/settings/integrations/developer'
const NEW_PROJECT = '__new__'

/** A likely shopping list among your projects, else the Inbox. */
function guessProject(projects: Project[]): string {
  const shop = projects.find((p) => /shop|grocer|kupovin|namirnic|trgovin|nabav/i.test(p.name))
  return (shop ?? projects.find((p) => p.inbox_project) ?? projects[0])?.id ?? NEW_PROJECT
}

/** Settings → Todoist: link it once, then recipes can send their ingredients there. */
export function TodoistSettings() {
  const [link, setLink] = useState<TodoistLink | null>(getTodoist)
  const [token, setToken] = useState('')
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const online = useOnline()

  const fail = (e: unknown) => setError(e instanceof TodoistError ? e.message : 'Something went wrong talking to Todoist.')

  async function loadProjects(t: string) {
    setBusy(true)
    setError('')
    try {
      const list = await listProjects(t)
      setProjects(list)
      setPick(link?.projectId && list.some((p) => p.id === link.projectId) ? link.projectId : guessProject(list))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    const t = link?.token ?? token.trim()
    if (!t || !pick) return
    setBusy(true)
    setError('')
    try {
      const project = pick === NEW_PROJECT ? await createProject(t, 'Shopping') : projects!.find((p) => p.id === pick)!
      const next = { token: t, projectId: project.id, projectName: project.name }
      setTodoist(next)
      setLink(next)
      setProjects(null)
      setToken('')
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  function disconnect() {
    clearTodoist()
    setLink(null)
    setProjects(null)
    setError('')
  }

  return (
    <section class="card">
      <h2>Todoist</h2>
      {projects ? (
        <>
          <label class="field" for="td-project">
            <span>Send ingredients to</span>
            <select id="td-project" value={pick} onChange={(e) => setPick(e.currentTarget.value)}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value={NEW_PROJECT}>New project “Shopping”</option>
            </select>
          </label>
          <div class="grid2">
            <button class="btn" onClick={() => setProjects(null)} disabled={busy}>
              Cancel
            </button>
            <button class="btn primary green" onClick={save} disabled={busy || !pick}>
              {busy ? 'Saving…' : 'Use this project'}
            </button>
          </div>
        </>
      ) : link ? (
        <>
          <p>
            Connected. Recipes send their ingredients to <b>{link.projectName}</b>. Sending an ingredient that's already on the list adds to its amount.
          </p>
          <div class="grid2">
            <button class="btn" onClick={() => loadProjects(link.token)} disabled={busy || !online}>
              {busy ? 'Loading…' : 'Change project'}
            </button>
            <button class="btn ghost" onClick={disconnect}>
              Disconnect
            </button>
          </div>
        </>
      ) : (
        <form
          class="stack tight"
          onSubmit={(e) => {
            e.preventDefault()
            if (token.trim()) void loadProjects(token.trim())
          }}
        >
          <p class="muted">
            Send a recipe's ingredients to a Todoist project. If one is already there, its amount goes up instead of adding it twice.
          </p>
          <p class="muted small">
            Copy your API token from{' '}
            <a href={TOKEN_PAGE} target="_blank" rel="noreferrer">
              Todoist → Settings → Integrations → Developer
            </a>{' '}
            and paste it here. It stays on this phone only and is removed when you sign out.
          </p>
          <label class="field" for="td-token">
            <span>API token</span>
            <input id="td-token" type="password" autoComplete="off" spellcheck={false} value={token} onInput={(e) => setToken(e.currentTarget.value)} />
          </label>
          <button class="btn" disabled={busy || !token.trim() || !online}>
            {busy ? 'Checking…' : online ? 'Connect' : 'Offline'}
          </button>
        </form>
      )}
      {error && <p class="error">{error}</p>}
    </section>
  )
}
