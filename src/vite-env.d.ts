/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_KEY?: string
  readonly VITE_HUB_INGEST_URL?: string
  readonly VITE_HUB_INGEST_KEY?: string
  readonly VITE_APP_RELEASE?: string
}

declare const __APP_VERSION__: string
