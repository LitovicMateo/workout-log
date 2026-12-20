import { useEffect, useRef, useState } from 'preact/hooks'
import { cameraProblem, getDetector, openCamera, type Camera } from '../food/scanner'
import { normaliseBarcode, validBarcode } from '../food/nutrition'
import { OffError } from '../food/off'
import { resolveBarcode } from '../db/food'
import { go } from '../lib/router'

type State =
  | { kind: 'starting' }
  | { kind: 'scanning' }
  | { kind: 'camera-off'; message: string }
  | { kind: 'looking'; code: string }
  | { kind: 'not-found'; code: string }
  | { kind: 'offline'; code: string }
  | { kind: 'error'; code: string; message: string }

/** #/scan: scan, then log what you scanned. */
export function Scan() {
  return <Scanner onFood={(id) => void go('food-item', id, true)} />
}

interface ScannerProps {
  /** Called with the saved food's id. In keepGoing mode, return a short note to flash. */
  onFood: (id: string) => void | string | Promise<void | string>
  /** Stay open after each food: for scanning a pile of foods in one go. */
  keepGoing?: boolean
  /**
   * Where "Enter it from the label" goes for an unknown barcode: a food-edit param suffix
   * (e.g. '~fav'), or null to explain instead of leaving (when leaving would lose your work).
   */
  createSuffix?: string | null
  /** What to tell you when an unknown product can't be entered from here. */
  createHint?: string
}

export function Scanner({ onFood, keepGoing = false, createSuffix = '', createHint }: ScannerProps) {
  const video = useRef<HTMLVideoElement>(null)
  const camera = useRef<Camera | null>(null)
  const [state, setState] = useState<State>({ kind: 'starting' })
  const [torch, setTorch] = useState<boolean | null>(null)
  const [typed, setTyped] = useState('')
  const [run, setRun] = useState(0) // bump to scan again
  const [flash, setFlash] = useState<{ text: string; n: number } | null>(null)
  const handled = useRef('') // in keepGoing mode, the code just added: ignored while it's still in view

  // Camera and detection loop. Needs the same code in two frames in a row, and a valid
  // check digit, before acting: single-frame reads of a blurry code are often wrong.
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let last = ''
    setState({ kind: 'starting' })

    ;(async () => {
      try {
        const [detector, cam] = await Promise.all([getDetector(), openCamera(video.current!)])
        if (stopped) return cam.stop()
        camera.current = cam
        setTorch(cam.torch ? false : null)
        setState({ kind: 'scanning' })
        const tick = async () => {
          if (stopped) return
          try {
            const v = video.current!
            if (v.readyState >= 2) {
              const found = await detector.detect(v)
              const code = found.map((b) => normaliseBarcode(b.rawValue)).find(validBarcode)
              if (code && code === last && code !== handled.current) {
                navigator.vibrate?.(60)
                if (!keepGoing) {
                  stopCamera()
                  return void handle(code)
                }
                // Keep the camera running; pause detection while this one is looked up.
                handled.current = code
                const ok = await handle(code)
                if (stopped) return
                if (!ok) return stopCamera()
                setState({ kind: 'scanning' })
              }
              last = code ?? ''
              // Once the added product leaves the frame, the same code can be scanned again.
              if (!code) handled.current = ''
            }
          } catch {
            /* a bad frame; keep going */
          }
          timer = setTimeout(tick, 120)
        }
        void tick()
      } catch (e) {
        if (!stopped) setState({ kind: 'camera-off', message: cameraProblem(e) })
      }
    })()

    return () => {
      stopped = true
      clearTimeout(timer)
      stopCamera()
    }
  }, [run])

  function stopCamera() {
    camera.current?.stop()
    camera.current = null
    setTorch(null)
  }

  /** Looks the code up and hands the food on. False when it couldn't be found. */
  async function handle(code: string): Promise<boolean> {
    setState({ kind: 'looking', code })
    try {
      const res = await resolveBarcode(code)
      if ('id' in res) {
        const note = await onFood(res.id)
        if (note) setFlash((f) => ({ text: note, n: (f?.n ?? 0) + 1 }))
        return true
      }
      setState({ kind: res.missing, code })
    } catch (e) {
      setState({ kind: 'error', code, message: e instanceof OffError ? e.message : 'Something went wrong looking that up.' })
    }
    return false
  }

  function onTyped(e: Event) {
    e.preventDefault()
    const code = normaliseBarcode(typed)
    if (!code) return
    if (!keepGoing) stopCamera()
    setTyped('')
    // In keepGoing mode the camera (if any) is still running: go back to what it was doing.
    const before = state.kind === 'looking' ? ({ kind: 'scanning' } as State) : state
    void handle(code).then((ok) => {
      if (ok && keepGoing) setState(before)
    })
  }

  async function toggleTorch() {
    if (!camera.current || torch === null) return
    await camera.current.setTorch(!torch).catch(() => undefined)
    setTorch(!torch)
  }

  const live = state.kind === 'starting' || state.kind === 'scanning' || (keepGoing && state.kind === 'looking' && !!camera.current)
  const typedCode = normaliseBarcode(typed)

  return (
    <div class="stack">
      <div class={`viewfinder${live ? '' : ' idle'}`}>
        <video ref={video} playsInline muted autoPlay aria-label="Camera preview" />
        {live && <div class="frame" aria-hidden="true"><span class="laser" /></div>}
        {state.kind === 'starting' && <p class="vf-note">Starting camera…</p>}
        {state.kind === 'scanning' && <p class="vf-note">Hold the barcode inside the frame</p>}
        {live && state.kind === 'looking' && <p class="vf-note">Looking up {state.code}…</p>}
        {flash && (
          <p key={flash.n} class="vf-flash" role="status">
            {flash.text}
          </p>
        )}
        {torch !== null && (
          <button class={`btn small torch${torch ? ' on' : ''}`} onClick={toggleTorch} aria-pressed={torch}>
            {torch ? 'Light on' : 'Light'}
          </button>
        )}
        {!live && (
          <Outcome
            state={state}
            onAgain={() => {
              handled.current = ''
              setRun((r) => r + 1)
            }}
            againLabel={keepGoing ? 'Scan next' : 'Scan again'}
            createSuffix={createSuffix}
            createHint={createHint}
          />
        )}
      </div>

      <form class="card stack" onSubmit={onTyped}>
        <label class="field" for="bc">
          <span>Or type the numbers under the barcode</span>
          <input id="bc" inputMode="numeric" autoComplete="off" enterKeyHint="search" placeholder="e.g. 3017624010701" value={typed} onInput={(e) => setTyped(e.currentTarget.value)} />
        </label>
        {typedCode.length >= 8 && !validBarcode(typedCode) && <p class="muted small">That doesn't look like a complete barcode; check the last digit.</p>}
        <button class="btn" disabled={typedCode.length < 8 || state.kind === 'looking'}>
          Look up
        </button>
      </form>
    </div>
  )
}

function Outcome({
  state,
  onAgain,
  againLabel,
  createSuffix,
  createHint,
}: {
  state: State
  onAgain: () => void
  againLabel: string
  createSuffix: string | null
  createHint?: string
}) {
  const again = (
    <button class="btn" onClick={onAgain}>
      {againLabel}
    </button>
  )
  const enter = (code: string) =>
    createSuffix === null ? (
      createHint && <p class="muted small">{createHint}</p>
    ) : (
      <button class="btn primary green" onClick={() => go('food-edit', `new-${code}${createSuffix}`, true)}>
        Enter it from the label
      </button>
    )
  switch (state.kind) {
    case 'camera-off':
      return (
        <div class="outcome">
          <p>{state.message}</p>
          {again}
        </div>
      )
    case 'looking':
      return (
        <div class="outcome">
          <b>{state.code}</b>
          <p>Looking it up…</p>
        </div>
      )
    case 'not-found':
      return (
        <div class="outcome">
          <b>{state.code}</b>
          <p>Open Food Facts doesn't know this product yet. Add it once from the label and it's saved for next time.</p>
          {enter(state.code)}
          {again}
        </div>
      )
    case 'offline':
      return (
        <div class="outcome">
          <b>{state.code}</b>
          <p>You're offline and this product isn't saved on your phone yet. Enter it from the label, or scan it again when you're online.</p>
          {enter(state.code)}
          {again}
        </div>
      )
    case 'error':
      return (
        <div class="outcome">
          <b>{state.code}</b>
          <p>{state.message}</p>
          {enter(state.code)}
          {again}
        </div>
      )
    default:
      return null
  }
}
