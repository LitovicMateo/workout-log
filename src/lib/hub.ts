// Sends uncaught errors to Project Hub (the "workout-log" project).
// Only in production builds that have VITE_HUB_INGEST_KEY. The key ends up in
// the public bundle by design: all it allows is sending error reports, which
// the hub rate-limits.

const INGEST_URL =
  import.meta.env.VITE_HUB_INGEST_URL?.trim() || 'https://project-hub-xi-smoky.vercel.app/api/ingest'
const KEY = import.meta.env.VITE_HUB_INGEST_KEY?.trim()
const RELEASE = import.meta.env.VITE_APP_RELEASE?.trim() || __APP_VERSION__
const MAX_PER_PAGE = 10

const seen = new Set<string>()
let sent = 0

// Origin and path only: the query and hash can hold personal data.
function clean(url: string | undefined) {
  if (!url) return undefined
  try {
    const u = new URL(url, location.href)
    return u.origin + u.pathname
  } catch {
    return undefined
  }
}

export function reportError(message: unknown, stack?: unknown, context?: Record<string, unknown>) {
  if (!KEY || !import.meta.env.PROD || sent >= MAX_PER_PAGE) return
  const text = String(message || 'Unknown error').slice(0, 1000)
  if (seen.has(text)) return
  seen.add(text)
  sent++
  const body = JSON.stringify({
    message: text,
    stack: stack ? String(stack).slice(0, 8000) : undefined,
    level: 'error',
    source: 'web',
    environment: 'production',
    release: RELEASE,
    url: clean(location.href),
    context: { ...context, userAgent: navigator.userAgent, standalone: matchMedia('(display-mode: standalone)').matches },
  })
  const target = `${INGEST_URL}?key=${encodeURIComponent(KEY)}`
  try {
    if (!navigator.sendBeacon?.(target, body)) {
      fetch(target, { method: 'POST', body, keepalive: true }).catch(() => {})
    }
  } catch {
    // Reporting must never break the app.
  }
}

export function startErrorReporting() {
  addEventListener('error', (e) => {
    // Browser extensions and cross-origin scripts give no useful detail.
    if (e.filename && !e.filename.startsWith(location.origin)) return
    if (e.message === 'Script error.') return
    reportError(e.message, e.error?.stack, {
      kind: 'error',
      filename: clean(e.filename),
      line: e.lineno,
      column: e.colno,
    })
  })
  addEventListener('unhandledrejection', (e) => {
    const reason = e.reason as { message?: unknown; stack?: unknown } | undefined
    reportError(reason?.message ?? reason, reason?.stack, { kind: 'unhandledrejection' })
  })
}
