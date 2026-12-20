import { useState } from 'preact/hooks'
import { db } from '../db/local'
import { useLive } from '../db/queries'
import { saveOffProduct, searchLocal } from '../db/food'
import { favoriteFoods, mealTotals, savedMeals, setFavorite, suggestedFavorites, type SavedMeal } from '../db/meals'
import { brandOf, kcalPer100, nameOf, OffError, searchProducts, type OffProduct } from '../food/off'
import { int } from '../calc/format'
import { href } from '../lib/router'
import { useOnline } from '../lib/device'
import { IconEdit, IconScan, IconStar } from '../icons'
import type { Food } from '../db/types'
import { Scanner } from './Scan'
import { NameEditor, Thumb } from './Food'
import { ingredientText } from './Meals'

const per100 = (f: Food) => [f.brand, f.kcal_100g != null ? `${int(f.kcal_100g)} kcal / 100 g` : 'no calorie data'].filter(Boolean).join(' · ')

/** Stars a food by id. Says what happened, for the scanner to flash. */
async function star(id: string): Promise<string> {
  const food = await db.foods.get(id)
  if (!food) return ''
  if (food.favorite) return `${food.name} is already in favorites`
  await setFavorite(food, true)
  return `★ ${food.name} added`
}

/**
 * #/favorites: your go-to foods. Scan or search to add them; nothing is logged.
 * They show first when you add food or build a meal.
 */
export function Favorites() {
  const [mode, setMode] = useState<'list' | 'scan' | 'search'>('list')
  const [editing, setEditing] = useState<string | null>(null)
  const favorites = useLive(favoriteFoods, [], null as Food[] | null)
  const suggested = useLive(() => suggestedFavorites(8), [], [] as Food[])
  const meals = useLive(savedMeals, [], [] as SavedMeal[])

  if (favorites === null) return null
  return (
    <div class="stack">
      <div class="grid2">
        <button class={`btn${mode === 'scan' ? ' primary green' : ''}`} onClick={() => setMode(mode === 'scan' ? 'list' : 'scan')} aria-pressed={mode === 'scan'}>
          <IconScan width="20" height="20" /> {mode === 'scan' ? 'Done' : 'Scan to add'}
        </button>
        <button class={`btn${mode === 'search' ? ' primary green' : ''}`} onClick={() => setMode(mode === 'search' ? 'list' : 'search')} aria-pressed={mode === 'search'}>
          {mode === 'search' ? 'Done' : 'Search to add'}
        </button>
      </div>

      {mode === 'scan' && (
        <section class="stack">
          <p class="muted small">Scan one product after another. Each goes into favorites without being logged.</p>
          <Scanner keepGoing onFood={star} createSuffix="~fav" />
        </section>
      )}
      {mode === 'search' && <FavoriteSearch />}

      <section class="stack tight">
        <div class="section-head">
          <h3 class="list-title">
            {favorites.length} food{favorites.length === 1 ? '' : 's'}
          </h3>
        </div>
        {favorites.length === 0 ? (
          <div class="empty">
            <h2>No favorites yet</h2>
            <p class="muted">Scan the foods you eat most, say your top 10 to 20. They'll show first when you log food or build a meal.</p>
          </div>
        ) : (
          <div class="list">
            {favorites.map((f) =>
              editing === f.id ? (
                <div key={f.id} class="food-row editing">
                  <NameEditor food={f} onDone={() => setEditing(null)} />
                </div>
              ) : (
                <div key={f.id} class="food-row">
                  <Thumb src={f.image_url} />
                  <a class="food-text" href={href('food-item', f.id)}>
                    <b>{f.name}</b>
                    <span class="muted">{per100(f)}</span>
                  </a>
                  <button class="icon-btn small" aria-label={`Edit name and brand of ${f.name}`} onClick={() => setEditing(f.id)}>
                    <IconEdit width="20" height="20" />
                  </button>
                  <button class="icon-btn star on" aria-label={`Remove ${f.name} from favorites`} onClick={() => setFavorite(f, false)}>
                    <IconStar on />
                  </button>
                </div>
              ),
            )}
          </div>
        )}
      </section>

      {suggested.length > 0 && (
        <div class="suggest">
          <span class="muted small">You eat these often. Tap to add:</span>
          <div class="chips">
            {suggested.map((f) => (
              <button key={f.id} class="chip" onClick={() => setFavorite(f, true)} aria-label={`Add ${f.name} to favorites`}>
                <IconStar width="16" height="16" /> {f.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <a class="btn" href={href('food-edit', 'new~fav')}>
        Create a food from its label
      </a>

      <section class="stack tight">
        <div class="section-head">
          <h3 class="list-title">
            {meals.length} meal{meals.length === 1 ? '' : 's'}
          </h3>
        </div>
        {meals.length === 0 ? (
          <p class="muted">Combine your favorites into a meal you eat often, like your usual breakfast. It's saved, not logged, and you can log it with one tap later.</p>
        ) : (
          <div class="list">
            {meals.map((m) => (
              <a key={m.recipe.id} class="food-row" href={href('meal-edit', `${m.recipe.id}~fav`)} aria-label={`Edit ${m.recipe.name}`}>
                <span class="food-text">
                  <b>{m.recipe.name}</b>
                  <span class="muted">
                    {int(mealTotals(m).kcal)} kcal · {ingredientText(m)}
                  </span>
                </span>
                <span class="icon-btn small" aria-hidden="true">
                  <IconEdit width="20" height="20" />
                </span>
              </a>
            ))}
          </div>
        )}
        <a class="btn" href={href('meal-edit', 'new~fav')}>
          Create a meal
        </a>
      </section>
    </div>
  )
}

/** Your saved foods as you type, Open Food Facts on request; tap a star to add or remove. */
function FavoriteSearch() {
  const [q, setQ] = useState('')
  const [remote, setRemote] = useState<{ q: string; state: 'loading' | 'done' | 'error'; items: OffProduct[]; error?: string } | null>(null)
  const [starredCodes, setStarredCodes] = useState<Set<string>>(new Set())
  const online = useOnline()
  const local = useLive(() => searchLocal(q), [q], [] as Food[])
  const query = q.trim()

  async function searchOff(e?: Event) {
    e?.preventDefault()
    if (query.length < 2 || remote?.state === 'loading') return
    setRemote({ q: query, state: 'loading', items: [] })
    try {
      setRemote({ q: query, state: 'done', items: await searchProducts(query) })
    } catch (err) {
      setRemote({ q: query, state: 'error', items: [], error: err instanceof OffError ? err.message : 'Search failed.' })
    }
  }

  async function starProduct(p: OffProduct) {
    await star(await saveOffProduct(p))
    setStarredCodes(new Set(starredCodes).add(p.code))
  }

  return (
    <section class="stack">
      <form class="search-row" onSubmit={searchOff}>
        <input type="search" placeholder="Search foods" value={q} onInput={(e) => setQ(e.currentTarget.value)} enterKeyHint="search" aria-label="Search foods" autoFocus />
      </form>
      {query && (
        <div class="list">
          {local.map((f) => (
            <button key={f.id} type="button" class="food-row" onClick={() => setFavorite(f, !f.favorite)} aria-pressed={!!f.favorite}>
              <Thumb src={f.image_url} />
              <span class="food-text">
                <b>{f.name}</b>
                <span class="muted">{per100(f)}</span>
              </span>
              <span class={`star-mark${f.favorite ? ' on' : ''}`} aria-hidden="true">
                <IconStar on={!!f.favorite} />
              </span>
            </button>
          ))}
        </div>
      )}
      {query.length >= 2 && (remote?.q !== query || remote.state === 'error') && (
        <button type="button" class="btn" onClick={() => searchOff()} disabled={!online}>
          {online ? `Search Open Food Facts for “${query}”` : 'Offline: only your saved foods can be searched'}
        </button>
      )}
      {remote?.state === 'loading' && <p class="muted">Searching Open Food Facts…</p>}
      {remote?.state === 'error' && <p class="error">{remote.error}</p>}
      {remote?.state === 'done' && remote.q === query && (
        <div class="list">
          {remote.items.length === 0 && <p class="muted">Nothing found.</p>}
          {remote.items.map((p) => {
            const on = starredCodes.has(p.code)
            const kcal = kcalPer100(p.nutriments)
            return (
              <button key={p.code} type="button" class="food-row" onClick={() => !on && starProduct(p)} aria-pressed={on}>
                <Thumb src={p.image_front_small_url} />
                <span class="food-text">
                  <b>{nameOf(p)}</b>
                  <span class="muted">{[brandOf(p), kcal != null ? `${int(kcal)} kcal / 100 g` : 'no calorie data'].filter(Boolean).join(' · ')}</span>
                </span>
                <span class={`star-mark${on ? ' on' : ''}`} aria-hidden="true">
                  <IconStar on={on} />
                </span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
