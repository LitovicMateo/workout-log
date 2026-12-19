import type { BarcodeDetector as Ponyfill } from 'barcode-detector/ponyfill'

// Android Chrome has a built-in BarcodeDetector. iPhone Safari doesn't, so there we load
// ZXing compiled to WebAssembly (about 1 MB, fetched the first time you scan and then
// cached). It's served from this app, not a CDN, so scanning keeps working offline.

type Detector = Pick<Ponyfill, 'detect'>
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const

let detector: Promise<Detector> | null = null

export function getDetector(): Promise<Detector> {
  detector ??= create().catch((e) => {
    detector = null
    throw e
  })
  return detector
}

async function create(): Promise<Detector> {
  const Native = (window as unknown as { BarcodeDetector?: typeof Ponyfill }).BarcodeDetector
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats()
      if (FORMATS.some((f) => supported.includes(f))) return new Native({ formats: FORMATS.filter((f) => supported.includes(f)) })
    } catch {
      /* fall through to ZXing */
    }
  }
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ])
  prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
    fireImmediately: false,
  })
  return new BarcodeDetector({ formats: [...FORMATS] })
}

export interface Camera {
  stream: MediaStream
  torch: boolean
  setTorch(on: boolean): Promise<void>
  stop(): void
}

export async function openCamera(video: HTMLVideoElement): Promise<Camera> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  })
  video.srcObject = stream
  await video.play().catch(() => undefined)
  const [track] = stream.getVideoTracks()
  const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] }
  if (caps.focusMode?.includes('continuous')) {
    await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined)
  }
  return {
    stream,
    torch: !!caps.torch,
    setTorch: (on) => track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }),
    stop: () => {
      stream.getTracks().forEach((t) => t.stop())
      video.srcObject = null
    },
  }
}

/** Why the camera didn't open, in words you can act on. */
export function cameraProblem(e: unknown): string {
  const name = (e as Error)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Camera access is blocked. Allow it for this app in your phone settings, or type the barcode below.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found. Type the barcode below instead.'
  if (name === 'NotReadableError') return 'The camera is busy in another app. Close it and try again.'
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser cannot use the camera here. Type the barcode below instead.'
  return "The camera didn't start. Type the barcode below instead."
}
