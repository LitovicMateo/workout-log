import { useEffect, useState } from 'preact/hooks'
import { registerSW } from 'virtual:pwa-register'

/* ---------- App updates ---------- */

let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null
let updateReady = false
const updateListeners = new Set<() => void>()

/** Registers the service worker. A new version waits until the user taps Reload. */
export function startServiceWorker() {
  applyUpdate = registerSW({
    onNeedRefresh() {
      updateReady = true
      updateListeners.forEach((f) => f())
    },
  })
}

export function useUpdateReady(): [boolean, () => void] {
  const [ready, setReady] = useState(updateReady)
  useEffect(() => {
    const f = () => setReady(true)
    updateListeners.add(f)
    return () => {
      updateListeners.delete(f)
    }
  }, [])
  return [ready, () => void applyUpdate?.(true)]
}

/* ---------- Connectivity ---------- */

export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    addEventListener('online', on)
    addEventListener('offline', off)
    return () => {
      removeEventListener('online', on)
      removeEventListener('offline', off)
    }
  }, [])
  return online
}

/* ---------- Storage ---------- */

/**
 * Asks the browser not to evict this app's IndexedDB under storage pressure.
 * Installed apps usually get it without a prompt. Returns the resulting state.
 */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export function isStandalone(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}
