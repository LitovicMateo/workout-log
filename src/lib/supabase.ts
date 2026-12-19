import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_KEY?.trim()

/** Where supabase-js keeps the session. Fixed so the offline fallback can read it. */
export const AUTH_STORAGE_KEY = 'workout-log-auth'

/** null when the build has no Supabase settings (see .env.example). */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // Sign-in uses an emailed code, never a link, so there is nothing to read from the URL.
          detectSessionInUrl: false,
          storageKey: AUTH_STORAGE_KEY,
        },
      })
    : null
