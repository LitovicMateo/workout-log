import { useEffect, useState } from 'preact/hooks'
import type { Session } from '@supabase/supabase-js'
import { AUTH_STORAGE_KEY, supabase } from './supabase'

export type AuthState =
  | { status: 'loading' }
  | { status: 'out' }
  | { status: 'in'; userId: string; email: string; offline: boolean }

const fromSession = (s: Session | null): AuthState =>
  s ? { status: 'in', userId: s.user.id, email: s.user.email ?? '', offline: false } : { status: 'out' }

/** The user from the stored session, without asking the server. */
function storedUser(): { userId: string; email: string } | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    const user = raw ? JSON.parse(raw)?.user : null
    return user?.id ? { userId: user.id, email: user.email ?? '' } : null
  } catch {
    return null
  }
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ status: 'loading' })

  useEffect(() => {
    const sb = supabase
    if (!sb) {
      setState({ status: 'out' })
      return
    }
    sb.auth.getSession().then(({ data, error }) => {
      if (data.session) return setState(fromSession(data.session))
      // At the gym with no signal and an expired access token, supabase-js can't
      // refresh. The refresh token is still stored, so stay signed in locally:
      // everything is written to the phone first and sync waits for a connection.
      const user = error || !navigator.onLine ? storedUser() : null
      setState(user ? { status: 'in', ...user, offline: true } : { status: 'out' })
    })
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return
      if (session) setState(fromSession(session))
      else if (event === 'SIGNED_OUT') setState({ status: 'out' })
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return state
}

/** Step 1: email a sign-in code. Never creates an account. */
export async function sendCode(email: string): Promise<string | null> {
  if (!supabase) return 'Supabase is not configured.'
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  })
  return error ? error.message : null
}

/** Step 2: exchange the emailed code for a session. */
export async function verifyCode(email: string, code: string): Promise<string | null> {
  if (!supabase) return 'Supabase is not configured.'
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
  return error ? error.message : null
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut()
}
