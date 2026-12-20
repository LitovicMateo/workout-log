import { useEffect, useState } from 'preact/hooks'
import type { ComponentType } from 'preact'
import { useAuth, type AuthState } from './lib/auth'
import { supabase } from './lib/supabase'
import { href, useRoute, type Route } from './lib/router'
import { useOnline, useUpdateReady } from './lib/device'
import { setCurrentUser } from './db/write'
import { startSync, stopSync } from './db/sync'
import { SignIn } from './views/SignIn'
import { Settings } from './views/Settings'
import { History, Today } from './views/Activities'
import { Trends } from './views/Trends'
import { FoodAdd, FoodDay, FoodEdit, FoodItem } from './views/Food'
import { MealEdit, MealLog, MealsList } from './views/Meals'
import { Favorites } from './views/Favorites'
import { Library, RecipeView } from './views/Recipes'
import { Scan } from './views/Scan'
import { RoutineEditor, Train } from './views/Train'
import { WorkoutView } from './views/WorkoutView'
import { ExerciseDetail, ExercisePicker } from './views/Exercises'
import { CardioForm, cardioTitle } from './views/CardioForm'
import { adjustRest, stopRest, useRest } from './lib/rest'
import { useThemeColor } from './lib/theme'
import { IconFood, IconHistory, IconMeal, IconSettings, IconToday, IconTrain } from './icons'

const TABS: { route: Route; label: string; Icon: ComponentType }[] = [
  { route: 'today', label: 'Today', Icon: IconToday },
  { route: 'train', label: 'Train', Icon: IconTrain },
  { route: 'food', label: 'Diary', Icon: IconFood },
  { route: 'recipes', label: 'Recipes', Icon: IconMeal },
  { route: 'history', label: 'History', Icon: IconHistory },
]

const TITLES: Record<Route, string> = {
  today: 'Today',
  train: 'Train',
  food: 'Diary',
  history: 'History',
  settings: 'Settings',
  cardio: '',
  workout: 'Workout',
  exercises: 'Exercises',
  exercise: 'Exercise',
  routine: 'Routine',
  scan: 'Scan barcode',
  'food-add': 'Add food',
  'food-item': 'Log food',
  'food-entry': 'Edit entry',
  'food-edit': 'Food',
  meals: 'Meals',
  favorites: 'Favorites',
  'meal-edit': 'Edit meal',
  'meal-log': 'Log meal',
  recipes: 'Recipes',
  recipe: 'Recipe',
}

/** Sub-screens get a back button and keep their tab lit. */
const PARENT: Partial<Record<Route, Route>> = {
  cardio: 'train',
  workout: 'train',
  exercises: 'train',
  exercise: 'train',
  routine: 'train',
  scan: 'food',
  'food-add': 'food',
  'food-item': 'food',
  'food-entry': 'food',
  'food-edit': 'food',
  meals: 'food',
  favorites: 'recipes',
  'meal-edit': 'recipes',
  'meal-log': 'food',
  recipe: 'recipes',
}

type SignedIn = Extract<AuthState, { status: 'in' }>
const PREVIEW: SignedIn = { status: 'in', userId: 'preview', email: 'Preview mode: saved on this device only', offline: false }

export function App() {
  const auth = useAuth()
  // Local development without Supabase settings can still show the shell.
  const [preview, setPreview] = useState(false)

  if (!supabase && !preview) return <NotConfigured onPreview={() => setPreview(true)} />
  if (preview) return <Shell auth={PREVIEW} sync={false} />
  if (auth.status === 'loading') return <div class="splash" aria-busy="true" />
  if (auth.status === 'out') return <SignIn />
  return <Shell auth={auth} sync />
}

function Shell({ auth, sync }: { auth: SignedIn; sync: boolean }) {
  // Writes need the owner before any screen renders.
  setCurrentUser(auth.userId)
  const { route, param } = useRoute()
  const online = useOnline()
  const [updateReady, reload] = useUpdateReady()

  useEffect(() => {
    if (sync) void startSync()
    return () => stopSync()
  }, [sync, auth.userId])

  const parent = PARENT[route]
  const sub = !!parent
  const tab: Route = parent ?? route
  useThemeColor(tab)
  const title =
    route === 'cardio'
      ? cardioTitle(param)
      : route === 'exercises' && param
        ? 'Add exercises'
        : route === 'food-edit'
          ? param?.startsWith('new') ? (param.endsWith('~fav') ? 'New favorite' : 'New food') : 'Edit food'
          : route === 'meal-edit'
          ? `${param?.startsWith('new') ? 'New' : 'Edit'} ${param?.endsWith('~recipe') ? 'recipe' : 'meal'}`
          : route === 'food-entry' && param === 'quick'
            ? 'Quick add'
            : TITLES[route]

  return (
    <div class={`shell tone-${tab}`}>
      <header class="top">
        {sub && (
          <button class="icon-btn back" onClick={() => (history.length > 1 ? history.back() : (location.hash = href(parent!)))} aria-label="Back">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        <h1>{title}</h1>
        <a class={`icon-btn${route === 'settings' ? ' on' : ''}`} href={href('settings')} aria-label="Settings">
          <IconSettings />
        </a>
      </header>

      {!online && <div class="banner">Offline. Everything you log is kept on this phone and syncs later.</div>}
      {updateReady && (
        <div class="banner update">
          <span>A new version is ready.</span>
          <button class="btn small" onClick={reload}>
            Reload
          </button>
        </div>
      )}

      <main class="content">
        {route === 'today' && <Today />}
        {route === 'train' && <Train />}
        {route === 'food' && <FoodDay date={param} />}
        {route === 'history' && (param === 'trends' ? <Trends /> : <History />)}
        {route === 'settings' && <Settings email={auth.email} offline={auth.offline} />}
        {route === 'cardio' &&
          (param === 'bike' || param === 'walk' ? (
            <CardioForm key={param} modality={param === 'bike' ? 'stationary_bike' : 'walk'} />
          ) : param ? (
            <CardioForm key={param} editId={param} />
          ) : null)}
        {route === 'workout' && param && <WorkoutView key={param} id={param} />}
        {route === 'exercises' && <ExercisePicker key={param ?? 'browse'} target={param} />}
        {route === 'exercise' && param && <ExerciseDetail key={param} id={param} />}
        {route === 'routine' && param && <RoutineEditor key={param} id={param} />}
        {route === 'scan' && <Scan />}
        {route === 'food-add' && <FoodAdd />}
        {route === 'food-item' && param && <FoodItem key={param} foodId={param} />}
        {route === 'food-entry' && param && <FoodItem key={param} entryId={param} />}
        {route === 'food-edit' && param && <FoodEdit key={param} param={param} />}
        {route === 'meals' && <MealsList />}
        {route === 'favorites' && <Favorites />}
        {route === 'meal-edit' && param && <MealEdit key={param} param={param} />}
        {route === 'meal-log' && param && <MealLog key={param} recipeId={param} />}
        {route === 'recipes' && <Library />}
        {route === 'recipe' && param && <RecipeView key={param} id={param} />}
      </main>

      <RestBar />

      <nav class="tabs" aria-label="Sections">
        {TABS.map(({ route: r, label, Icon }) => (
          <a key={r} href={href(r)} class={`tab tab-${r}${tab === r ? ' on' : ''}`} aria-current={tab === r ? 'page' : undefined}>
            <Icon />
            <span>{label}</span>
          </a>
        ))}
      </nav>
    </div>
  )
}

function NotConfigured({ onPreview }: { onPreview: () => void }) {
  return (
    <div class="signin">
      <h1>Workout Log</h1>
      <p>This build has no Supabase settings, so it can't sign you in.</p>
      <p class="muted">
        Locally: copy <code>.env.example</code> to <code>.env.local</code> and fill in your project URL and publishable key. On GitHub: add the
        repository variables <code>SUPABASE_URL</code> and <code>SUPABASE_KEY</code>, then run the deploy workflow again.
      </p>
      {import.meta.env.DEV && (
        <button class="btn" onClick={onPreview}>
          Look around without signing in
        </button>
      )}
    </div>
  )
}

/** Rest countdown above the tab bar, started by ticking a set. */
function RestBar() {
  const { remaining, total, running } = useRest()
  if (!running) return null
  const m = Math.floor(remaining / 60)
  const s = String(remaining % 60).padStart(2, '0')
  return (
    <div class="rest-bar" role="timer" aria-label={`Rest, ${m} minutes ${s} seconds left`}>
      <div class="rest-fill" style={{ width: `${Math.min(100, (remaining / Math.max(1, total)) * 100)}%` }} />
      <button class="btn small" onClick={() => adjustRest(-15)}>−15</button>
      <b>
        Rest {m}:{s}
      </b>
      <button class="btn small" onClick={() => adjustRest(15)}>+15</button>
      <button class="btn small" onClick={stopRest}>Skip</button>
    </div>
  )
}
