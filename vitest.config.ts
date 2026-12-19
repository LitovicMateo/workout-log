import { defineConfig } from 'vitest/config'

// Unit tests are pure functions: keep them independent of .env.local, so a configured
// Supabase project never gets dialled (or needs WebSocket support) from a test run.
export default defineConfig({
  test: {
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_KEY: '' },
  },
})
