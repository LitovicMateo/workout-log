import { useState } from 'preact/hooks'
import { sendCode, verifyCode } from '../lib/auth'
import { IconTrain } from '../icons'

const EMAIL_KEY = 'workout-log-email'

function savedEmail(): string {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? ''
  } catch {
    return ''
  }
}

export function SignIn() {
  const [email, setEmail] = useState(savedEmail)
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onEmail(e: Event) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err = await sendCode(email.trim())
    setBusy(false)
    if (err) return setError(friendly(err))
    try {
      localStorage.setItem(EMAIL_KEY, email.trim())
    } catch {
      /* private mode: fine */
    }
    setStep('code')
  }

  async function onCode(e: Event) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const err = await verifyCode(email.trim(), code.replace(/\s/g, ''))
    setBusy(false)
    if (err) setError(friendly(err))
    // On success useAuth() hears SIGNED_IN and the app swaps this screen out.
  }

  return (
    <div class="signin">
      <div class="signin-mark">
        <IconTrain width={40} height={40} />
      </div>
      <h1>Workout Log</h1>

      {step === 'email' ? (
        <form onSubmit={onEmail} class="stack">
          <p class="muted">We'll email you a sign-in code. Only accounts already set up can sign in.</p>
          <label class="field">
            <span>Email</span>
            <input
              id="signin-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onInput={(e) => setEmail(e.currentTarget.value)}
            />
          </label>
          <button class="btn primary" disabled={busy || !email.includes('@')}>
            {busy ? 'Sending…' : 'Email me a code'}
          </button>
        </form>
      ) : (
        <form onSubmit={onCode} class="stack">
          <p class="muted">
            Enter the code sent to <b>{email}</b>. It's valid for one hour.
          </p>
          <label class="field">
            <span>Code</span>
            <input
              id="signin-code"
              class="code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,12}"
              maxLength={12}
              required
              value={code}
              onInput={(e) => setCode(e.currentTarget.value)}
            />
          </label>
          <button class="btn primary" disabled={busy || code.replace(/\D/g, '').length < 6}>
            {busy ? 'Checking…' : 'Sign in'}
          </button>
          <button
            type="button"
            class="btn ghost"
            onClick={() => {
              setStep('email')
              setCode('')
              setError(null)
            }}
          >
            Use a different email
          </button>
        </form>
      )}

      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function friendly(message: string): string {
  if (/signups? not allowed|user not found/i.test(message))
    return 'No account with that email. Add yourself as a user in the Supabase dashboard first.'
  if (/expired|invalid/i.test(message)) return 'That code is wrong or has expired. Request a new one.'
  if (/rate limit|too many/i.test(message)) return 'Too many emails sent. Wait a few minutes, then try again.'
  if (/fetch|network/i.test(message)) return 'No connection. Sign-in needs internet once; after that the app works offline.'
  return message
}
