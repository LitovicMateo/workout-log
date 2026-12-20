import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { db, localDate } from '../db/local'
import { activities, getProfile, useLive, type Activity } from '../db/queries'
import {
  copyEntries,
  dayLog,
  deleteEntry,
  deleteFood,
  getEntry,
  logFood,
  quickAdd,
  recentFoods,
  renameFood,
  resolveBarcode,
  saveFood,
  saveOffProduct,
  searchLocal,
  type Amount,
  type FoodDraft,
  type RecentFood,
} from '../db/food'
import { amountText, forGrams, kcalFromMacros, MEALS, mealLabel, normaliseBarcode, round, totals, validBarcode, type Nutrients } from '../food/nutrition'
import { kcalPer100, brandOf, nameOf, OffError, productPage, searchProducts, type OffProduct } from '../food/off'
import { addDays, dayName, getTarget, setTarget, type FoodTarget } from '../food/target'
import { int, num, one } from '../calc/format'
import { go, href } from '../lib/router'
import { useOnline } from '../lib/device'
import { IconEdit, IconScan, IconStar } from '../icons'
import { favoriteFoods, lastAmounts, logMeal, loggedItems, savedMeals, setFavorite, suggestedFavorites, type SavedMeal } from '../db/meals'
import { startAmount, gramsOf } from '../food/meals'
import { MealEntry, MealRow } from './Meals'
import type { Food, FoodLogEntry, Meal, Portion } from '../db/types'

/* ---------- Food tab: one day ---------- */

export function FoodDay({ date }: { date: string | null }) {
  const today = localDate()
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today ? date : today
  const entries = useLive(() => dayLog(day), [day], null as FoodLogEntry[] | null)
  const before = useLive(() => dayLog(addDays(day, -1)), [day], [] as FoodLogEntry[])
  const foods = useFoodsFor(entries)
  const profile = useLive(getProfile, [], null)
  const acts = useLive(() => activities(new Date(Date.parse(day) - 2 * 86400000).toISOString()), [day], [] as Activity[])
  const burned = acts.filter((a) => localDate(new Date(a.started_at)) === day).reduce((s, a) => s + (a.kcal_active ?? 0), 0)

  const [collapsed, setCollapsed] = useState(readCollapsed)

  const list = entries ?? []
  const t = totals(list)
  const target = profile?.kcal_target ?? null
  const proteinTarget = profile?.protein_g ?? null

  function toggle(meal: Meal) {
    const next = new Set(collapsed)
    if (!next.delete(meal)) next.add(meal)
    setCollapsed(next)
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]))
  }

  function add(meal: Meal) {
    setTarget({ date: day, meal })
    go('food-add')
  }

  function scan() {
    setTarget({ date: day, meal: getTarget().date === day ? getTarget().meal : defaultMeal(day) })
    go('scan')
  }

  return (
    <div class="stack">
      <div class="day-nav">
        <button class="icon-btn" aria-label="Previous day" onClick={() => go('food', addDays(day, -1), true)}>
          ‹
        </button>
        <b>{dayName(day)}</b>
        <button class="icon-btn" aria-label="Next day" disabled={day >= today} onClick={() => go('food', addDays(day, 1), true)}>
          ›
        </button>
      </div>

      <Budget eaten={t} burned={burned} target={target} proteinTarget={proteinTarget} />

      <div class="grid3 food-actions">
        <button class="btn primary green" onClick={scan}>
          <IconScan /> Scan
        </button>
        <button class="btn" onClick={() => add(getTarget().date === day ? getTarget().meal : defaultMeal(day))}>
          Search
        </button>
        <a class="btn" href={href('favorites')}>
          <IconStar width="18" height="18" class="star-ico" /> Favorites
        </a>
      </div>

      {MEALS.map(({ id, label }) => {
        const items = list.filter((e) => e.meal === id)
        const prev = before.filter((e) => e.meal === id)
        const sum = totals(items)
        const shut = items.length > 0 && collapsed.has(id)
        return (
          <section key={id} class={`card meal meal-${id}${shut ? ' shut' : ''}`}>
            <div class="meal-head">
              {items.length > 0 ? (
                <button type="button" class="meal-toggle" aria-expanded={!shut} aria-controls={`meal-${id}-items`} onClick={() => toggle(id)}>
                  <span class="meal-dot" aria-hidden="true" />
                  <h2>{label}</h2>
                  <span class="muted">{int(sum.kcal)} kcal</span>
                  <span class="chev" aria-hidden="true">›</span>
                </button>
              ) : (
                <>
                  <span class="meal-dot" aria-hidden="true" />
                  <h2>{label}</h2>
                </>
              )}
              <button class="btn small" onClick={() => add(id)} aria-label={`Add to ${label}`}>
                + Add
              </button>
            </div>
            {shut && (
              <div class="meal-sum muted">
                <span>{items.length} item{items.length === 1 ? '' : 's'}</span>
                <span>
                  <b>{int(sum.protein_g ?? 0)}</b> g protein
                </span>
                <span>
                  <b>{int(sum.carbs_g ?? 0)}</b> g carbs
                </span>
                <span>
                  <b>{int(sum.fat_g ?? 0)}</b> g fat
                </span>
              </div>
            )}
            {shut && !!(target || proteinTarget) && (
              <div class="meal-share">
                {target ? <Share label="of daily kcal" value={sum.kcal} of={target} /> : null}
                {proteinTarget ? <Share label="of daily protein" value={sum.protein_g ?? 0} of={proteinTarget} /> : null}
              </div>
            )}
            <div id={`meal-${id}-items`} class="meal-items" hidden={shut}>
            {items.map((e) => (
              <a key={e.id} class="food-row" href={href('food-entry', e.id)}>
                <span class="food-text">
                  <b>{e.name}</b>
                  <span class="muted">
                    {e.items?.length
                      ? `Meal · ${e.items.length} ingredient${e.items.length === 1 ? '' : 's'}`
                      : entryAmount(e, e.food_id ? foods.get(e.food_id) : undefined) || 'Quick add'}
                  </span>
                </span>
                <span class="food-kcal">{int(e.kcal)}</span>
              </a>
            ))}
            </div>
            {!items.length && entries && prev.length > 0 && (
              <button class="btn ghost small left" onClick={() => copyEntries(prev, day, id)}>
                Same as {day === today ? 'yesterday' : 'the day before'}: {prev.length} item{prev.length === 1 ? '' : 's'}, {int(prev.reduce((s, e) => s + e.kcal, 0))} kcal
              </button>
            )}
          </section>
        )
      })}
      <p class="muted small credit">
        Product data from <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>, ODbL.
      </p>
    </div>
  )
}

/** One meal's part of a daily target, e.g. "32% of daily kcal", with a small bar. */
function Share({ label, value, of }: { label: string; value: number; of: number }) {
  const pct = Math.round((value / of) * 100)
  return (
    <div class="share">
      <span>
        <b>{pct}%</b> {label}
      </span>
      <span class="share-bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, pct)}%` }} />
      </span>
    </div>
  )
}

/** Meals you folded away stay folded, on every day, until you open them again. */
const COLLAPSED_KEY = 'food:collapsed'
function readCollapsed(): Set<Meal> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((m): m is Meal => MEALS.some((x) => x.id === m)) : [])
  } catch {
    return new Set()
  }
}

/** Today's meal by the clock; for past days, the first meal. */
const defaultMeal = (day: string): Meal => (day === localDate() ? getTarget().meal : 'breakfast')

function Budget({ eaten, burned, target, proteinTarget }: { eaten: Nutrients; burned: number; target: number | null; proteinTarget: number | null }) {
  const budget = target ? target + burned : null
  const left = budget != null ? Math.round(budget - eaten.kcal) : null
  const share = budget ? Math.min(1, eaten.kcal / budget) : 0
  return (
    <section class="card budget-card">
      <div class="budget-top">
        <div>
          <div class="big">{left != null ? int(Math.abs(left)) : int(eaten.kcal)}</div>
          <div>{left == null ? 'kcal eaten' : left >= 0 ? 'kcal left' : 'kcal over'}</div>
        </div>
        <div class="budget-sum muted">
          {target ? (
            <>
              {int(target)} target
              <br />+ {int(burned)} exercise
              <br />− {int(eaten.kcal)} food
            </>
          ) : (
            <>
              {int(burned)} kcal burned
              <br />
              <a href={href('settings')}>Set a daily target</a>
            </>
          )}
        </div>
      </div>
      {budget != null && (
        <div class={`bar${left! < 0 ? ' over' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={eaten.kcal} aria-label="Calories eaten">
          <span style={{ width: `${share * 100}%` }} />
        </div>
      )}
      <div class="macros">
        <Macro label="Protein" g={eaten.protein_g} target={proteinTarget} />
        <Macro label="Carbs" g={eaten.carbs_g} />
        <Macro label="Fat" g={eaten.fat_g} />
        <Macro label="Fibre" g={eaten.fiber_g} />
      </div>
    </section>
  )
}

function Macro({ label, g, target }: { label: string; g: number | null; target?: number | null }) {
  return (
    <div>
      <b>
        {int(g ?? 0)}
        {target ? <span class="muted">/{int(target)}</span> : null} g
      </b>
      <span class="muted">{label}</span>
    </div>
  )
}

function useFoodsFor(entries: FoodLogEntry[] | null): Map<string, Food> {
  const ids = [...new Set((entries ?? []).map((e) => e.food_id).filter((x): x is string => !!x))].sort().join(',')
  const foods = useLive(() => (ids ? db.foods.bulkGet(ids.split(',')) : Promise.resolve([])), [ids], [] as (Food | undefined)[])
  return useMemo(() => new Map(foods.filter((f): f is Food => !!f).map((f) => [f.id, f])), [foods])
}

function entryAmount(e: Pick<FoodLogEntry, 'grams' | 'portion_label'>, food?: Food): string {
  const p = food?.portions.find((x) => x.label === e.portion_label)
  return amountText(e.grams, p ? p.label : null, p?.g)
}

/* ---------- Add food: recent, search, quick add ---------- */

export function FoodAdd() {
  const [target, setT] = useState<FoodTarget>(getTarget)
  const [q, setQ] = useState('')
  const [remote, setRemote] = useState<{ q: string; state: 'loading' | 'done' | 'error'; items: OffProduct[]; error?: string } | null>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const online = useOnline()
  const recent = useLive(() => recentFoods(), [], null as RecentFood[] | null)
  const local = useLive(() => searchLocal(q), [q], [] as Food[])
  const meals = useLive(savedMeals, [], [] as SavedMeal[])
  const favorites = useLive(favoriteFoods, [], [] as Food[])
  const suggested = useLive(() => suggestedFavorites(), [], [] as Food[])
  const last = useLive(lastAmounts, [], new Map() as Awaited<ReturnType<typeof lastAmounts>>)

  function pickMeal(meal: Meal) {
    const t = { ...target, meal }
    setT(t)
    setTarget(t)
  }

  async function searchOff(e?: Event) {
    e?.preventDefault()
    const query = q.trim()
    if (query.length < 2 || remote?.state === 'loading') return
    setRemote({ q: query, state: 'loading', items: [] })
    try {
      // Typed digits are a barcode: look the product up directly.
      if (/^\d{8,14}$/.test(query)) {
        const res = await resolveBarcode(normaliseBarcode(query))
        if ('id' in res) return go('food-item', res.id)
        if (res.missing === 'not-found') return go('food-edit', `new-${normaliseBarcode(query)}`)
        throw new OffError('Offline, and this barcode is not saved on your phone.')
      }
      setRemote({ q: query, state: 'done', items: await searchProducts(query) })
    } catch (err) {
      setRemote({ q: query, state: 'error', items: [], error: err instanceof OffError ? err.message : 'Search failed.' })
    }
  }

  async function quickLog(r: RecentFood) {
    await logFood(r.food, r.last, target.meal, target.date)
    setAdded(new Set(added).add(r.food.id))
  }

  /** A favorite goes in at the amount you had last time, or its usual serving. */
  async function logFavorite(f: Food) {
    const prev = last.get(f.id)
    await logFood(f, prev ?? gramsOf(f, startAmount(f)), target.meal, target.date)
    setAdded(new Set(added).add(f.id))
  }

  async function quickMeal(m: SavedMeal) {
    await logMeal({ id: m.recipe.id, name: m.recipe.name }, loggedItems(m), target.meal, target.date)
    setAdded(new Set(added).add(m.recipe.id))
  }

  async function openProduct(p: OffProduct) {
    go('food-item', await saveOffProduct(p))
  }

  const typing = q.trim().length > 0

  return (
    <div class="stack">
      <MealPicker value={target.meal} onChange={pickMeal} date={target.date} />

      <form class="search-row" onSubmit={searchOff}>
        <input type="search" placeholder="Search foods" value={q} onInput={(e) => setQ(e.currentTarget.value)} enterKeyHint="search" aria-label="Search foods" />
        <a class="btn icon-only green" href={href('scan')} aria-label="Scan a barcode">
          <IconScan />
        </a>
      </form>

      {typing && (
        <section class="stack">
          {local.length > 0 && <h3 class="list-title">Your foods</h3>}
          <div class="list">
            {local.map((f) => (
              <FoodRow key={f.id} food={f} onOpen={() => go('food-item', f.id)} />
            ))}
          </div>
          {q.trim().length >= 2 && (remote?.q !== q.trim() || remote.state === 'error') && (
            <button class="btn" onClick={() => searchOff()} disabled={!online}>
              {online ? `Search Open Food Facts for “${q.trim()}”` : 'Offline: only your saved foods can be searched'}
            </button>
          )}
          {remote?.state === 'loading' && <p class="muted">Searching Open Food Facts…</p>}
          {remote?.state === 'error' && <p class="error">{remote.error}</p>}
          {remote?.state === 'done' && remote.q === q.trim() && (
            <>
              <h3 class="list-title">Open Food Facts · {remote.items.length ? `${remote.items.length} results` : 'no results'}</h3>
              <div class="list">
                {remote.items.map((p) => (
                  <button key={p.code} class="food-row" onClick={() => openProduct(p)}>
                    <Thumb src={p.image_front_small_url} />
                    <span class="food-text">
                      <b>{nameOf(p)}</b>
                      <span class="muted">
                        {[brandOf(p), kcalPer100(p.nutriments) != null ? `${int(kcalPer100(p.nutriments)!)} kcal / 100 g` : 'no calorie data'].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {!typing && (
        <section class="stack tight">
          <div class="section-head">
            <h3 class="list-title">Meals</h3>
            <a class="link small" href={href(meals.length ? 'meals' : 'meal-edit', meals.length ? undefined : 'new')}>
              {meals.length ? 'All meals' : 'Create a meal'}
            </a>
          </div>
          {meals.length ? (
            <div class="list">
              {meals.slice(0, 5).map((m) => (
                <MealRow key={m.recipe.id} m={m} done={added.has(m.recipe.id)} onAdd={() => quickMeal(m)} addLabel={`Add ${m.recipe.name} to ${mealLabel(target.meal)}`} />
              ))}
            </div>
          ) : (
            <p class="muted">Combine foods you eat together, like your usual breakfast, and log them in one tap.</p>
          )}
        </section>
      )}

      {!typing && (
        <section class="stack tight">
          <div class="section-head">
            <h3 class="list-title">Favorites</h3>
            <a class="link small" href={href('favorites')}>
              Add &amp; edit
            </a>
          </div>
          {favorites.length > 0 && (
            <div class="list">
              {favorites.map((f) => {
                const amt = last.get(f.id) ?? gramsOf(f, startAmount(f))
                const done = added.has(f.id)
                return (
                  <div key={f.id} class="food-row">
                    <a class="food-text" href={href('food-item', f.id)}>
                      <b>{f.name}</b>
                      <span class="muted">
                        {entryAmount(amt, f)} · {int(forGrams(f, amt.grams).kcal)} kcal
                      </span>
                    </a>
                    <button class={`check${done ? ' on' : ''}`} onClick={() => logFavorite(f)} disabled={f.kcal_100g == null} aria-label={done ? `${f.name} added` : `Add ${f.name} to ${mealLabel(target.meal)}`}>
                      {done ? '✓' : '+'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
          {!favorites.length && (
            <p class="muted">
              Keep the foods you eat most here. <a class="link" href={href('favorites')}>Scan them once</a> and log them with one tap.
            </p>
          )}
          {suggested.length > 0 && (
            <div class="suggest">
              <span class="muted small">You eat these often. Star them:</span>
              <div class="chips">
                {suggested.map((f) => (
                  <button key={f.id} class="chip" onClick={() => setFavorite(f, true)} aria-label={`Add ${f.name} to favorites`}>
                    <IconStar width="16" height="16" /> {f.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {!typing && (
        <section class="stack tight">
          <h3 class="list-title">Recent</h3>
          {recent && !recent.length && <p class="muted">Foods you log show up here, with the amount you had last time, for one-tap logging.</p>}
          <div class="list">
            {recent?.filter((r) => !r.food.favorite).map((r) => {
              const n = forGrams(r.food, r.last.grams)
              const done = added.has(r.food.id)
              return (
                <div key={r.food.id} class="food-row">
                  <a class="food-text" href={href('food-item', r.food.id)}>
                    <b>{r.food.name}</b>
                    <span class="muted">
                      {entryAmount(r.last, r.food)} · {int(n.kcal)} kcal
                    </span>
                  </a>
                  <button class={`check${done ? ' on' : ''}`} onClick={() => quickLog(r)} aria-label={done ? `${r.food.name} added` : `Add ${r.food.name} to ${mealLabel(target.meal)}`}>
                    {done ? '✓' : '+'}
                  </button>
                </div>
              )
            })}
          </div>
          {added.size > 0 && (
            <a class="btn primary green" href={href('food', target.date)}>
              Done
            </a>
          )}
        </section>
      )}

      <div class="grid2">
        <a class="btn" href={href('food-edit', 'new')}>
          Create a food
        </a>
        <a class="btn" href={href('meal-edit', 'new')}>
          Create a meal
        </a>
      </div>
      <div class="stack">
        <a class="btn" href={href('food-entry', 'quick')}>
          Quick add kcal
        </a>
      </div>
    </div>
  )
}

export function MealPicker({ value, onChange, date }: { value: Meal; onChange: (m: Meal) => void; date: string }) {
  return (
    <div class="stack tight">
      <div class="segmented" role="group" aria-label={`Meal, ${dayName(date)}`}>
        {MEALS.map((m) => (
          <button key={m.id} type="button" class={value === m.id ? 'on' : ''} aria-pressed={value === m.id} onClick={() => onChange(m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      {date !== localDate() && <p class="muted small">Logging to {dayName(date)}.</p>}
    </div>
  )
}

function FoodRow({ food, onOpen }: { food: Food; onOpen: () => void }) {
  return (
    <button class="food-row" onClick={onOpen}>
      <Thumb src={food.image_url} />
      <span class="food-text">
        <b>{food.name}</b>
        <span class="muted">{[food.brand, food.kcal_100g != null ? `${int(food.kcal_100g)} kcal / 100 g` : null].filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  )
}

export function Thumb({ src }: { src?: string | null }) {
  return src ? <img class="thumb" src={src} alt="" loading="lazy" /> : <span class="thumb blank" aria-hidden="true" />
}

/**
 * A saved food's name and brand, edited in place. Not a <form>: it sits inside the log form,
 * so Enter is handled here and kept from submitting that.
 */
export function NameEditor({ food, onDone }: { food: Food; onDone: () => void }) {
  const [name, setName] = useState(food.name)
  const [brand, setBrand] = useState(food.brand ?? '')
  const [busy, setBusy] = useState(false)
  const ok = name.trim().length > 0
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => {
    first.current?.focus()
    first.current?.select()
  }, [])

  async function onSave() {
    if (!ok || busy) return
    setBusy(true)
    await renameFood(food, name, brand)
    onDone()
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault()
      void onSave()
    } else if (e.key === 'Escape') onDone()
  }

  return (
    <div class="name-edit stack tight" role="group" aria-label={`Rename ${food.name}`}>
      <label class="field">
        <span>Name</span>
        <input value={name} onInput={(e) => setName(e.currentTarget.value)} onKeyDown={onKey} enterKeyHint="next" ref={first} />
      </label>
      <label class="field">
        <span>Brand</span>
        <input value={brand} onInput={(e) => setBrand(e.currentTarget.value)} onKeyDown={onKey} enterKeyHint="done" placeholder="None" />
      </label>
      <div class="grid2">
        <button type="button" class="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="button" class="btn primary green" onClick={() => void onSave()} disabled={!ok || busy}>
          Save
        </button>
      </div>
    </div>
  )
}

/* ---------- Log a food / edit an entry ---------- */

/** #/food-item/<foodId> adds; #/food-entry/<entryId> edits; #/food-entry/quick is quick add. */
export function FoodItem({ foodId, entryId }: { foodId?: string; entryId?: string }) {
  const data = useLive(
    async () => {
      if (entryId === 'quick') return { entry: null, food: null }
      if (entryId) {
        const entry = await getEntry(entryId)
        if (!entry) return null
        return { entry, food: entry.food_id ? ((await db.foods.get(entry.food_id)) ?? null) : null }
      }
      const food = await db.foods.get(foodId!)
      if (!food || food.deleted_at) return null
      const prior = await db.food_log.where('food_id').equals(food.id).toArray()
      const last = prior.filter((e) => !e.deleted_at).sort((a, b) => b.eaten_at.localeCompare(a.eaten_at))[0]
      return { entry: null, food, last }
    },
    [foodId, entryId],
    undefined as { entry: FoodLogEntry | null; food: Food | null; last?: FoodLogEntry } | null | undefined,
  )

  if (data === undefined) return <div class="empty">Loading…</div>
  if (data === null)
    return (
      <div class="empty">
        <h2>Not found</h2>
        <p class="muted">It was deleted, or hasn't synced to this phone yet.</p>
      </div>
    )
  if (data.entry?.items?.length) return <MealEntry entry={data.entry} />
  if (!data.food) return <QuickAdd entry={data.entry} />
  return <LogForm key={data.entry?.id ?? data.food.id} food={data.food} entry={data.entry} last={data.last} />
}

function LogForm({ food, entry, last }: { food: Food; entry: FoodLogEntry | null; last?: FoodLogEntry }) {
  const start = entry ?? last
  const startPortion = food.portions.findIndex((p) => p.label === start?.portion_label)
  const initial = (): { unit: number; qty: string } => {
    if (start?.grams != null) {
      return startPortion >= 0
        ? { unit: startPortion, qty: String(round(start.grams / food.portions[startPortion].g, 2)) }
        : { unit: -1, qty: String(round(start.grams, 1)) }
    }
    // A real serving, or a pack small enough to be one (a bar, a can); otherwise 100 g.
    const first = food.portions.findIndex((p) => p.label !== 'Whole pack' || p.g <= 250)
    return first >= 0 ? { unit: first, qty: '1' } : { unit: -1, qty: '100' }
  }
  const [{ unit, qty }, setAmount] = useState(initial)
  const [target, setT] = useState<FoodTarget>(() => (entry ? { date: entry.log_date, meal: entry.meal } : getTarget()))
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [renaming, setRenaming] = useState(false)

  const portion: Portion | undefined = food.portions[unit]
  const q = num(qty) ?? 0
  const grams = portion ? q * portion.g : q
  const amount: Amount = { grams: round(grams, 1), portion_label: portion?.label ?? null }
  const n = forGrams(food, grams)
  const valid = grams > 0 && grams <= 5000 && food.kcal_100g != null

  function setUnit(i: number) {
    // Keep the amount you have when switching to grams; start from one portion otherwise.
    setAmount({ unit: i, qty: i < 0 ? String(round(grams || 100, 1)) : '1' })
  }

  async function onSave(e: Event) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setTarget(target)
    await logFood(food, amount, target.meal, target.date, entry?.id)
    go('food', target.date, true)
  }

  async function onDelete() {
    if (!entry) return
    if (!confirm) return setConfirm(true)
    await deleteEntry(entry.id)
    go('food', entry.log_date, true)
  }

  return (
    <form class="stack" onSubmit={onSave}>
      {renaming ? (
        <NameEditor food={food} onDone={() => setRenaming(false)} />
      ) : (
      <div class="food-head">
        <Thumb src={food.image_url} />
        <div class="grow">
          <h2>{food.name}</h2>
          <span class="muted">{[food.brand, food.barcode].filter(Boolean).join(' · ')}</span>
        </div>
        <button type="button" class="icon-btn" aria-label="Edit name and brand" onClick={() => setRenaming(true)}>
          <IconEdit />
        </button>
        <button
          type="button"
          class={`icon-btn star${food.favorite ? ' on' : ''}`}
          aria-pressed={!!food.favorite}
          aria-label={food.favorite ? 'Remove from favorites' : 'Add to favorites'}
          onClick={() => setFavorite(food, !food.favorite)}
        >
          <IconStar on={!!food.favorite} />
        </button>
      </div>
      )}

      {food.kcal_100g == null && (
        <div class="card warn">
          <p>This product has no calorie data yet. Add the numbers from the label once and they're saved for next time.</p>
          <a class="btn" href={href('food-edit', food.id)}>
            Add nutrition
          </a>
        </div>
      )}

      <div class="amount">
        <label class="field" for="qty">
          <span>Amount</span>
          <input id="qty" type="text" inputMode="decimal" value={qty} onInput={(e) => setAmount({ unit, qty: e.currentTarget.value })} onFocus={(e) => e.currentTarget.select()} />
        </label>
        <label class="field" for="unit">
          <span>Unit</span>
          <select id="unit" value={String(unit)} onChange={(e) => setUnit(Number(e.currentTarget.value))}>
            <option value="-1">grams</option>
            {food.portions.map((p, i) => (
              <option key={i} value={String(i)}>
                {p.label} ({round(p.g, 1)} g)
              </option>
            ))}
          </select>
        </label>
      </div>

      <MealPicker value={target.meal} onChange={(meal) => setT({ ...target, meal })} date={target.date} />
      <label class="field" for="day">
        <span>Day</span>
        <input id="day" type="date" value={target.date} max={localDate()} onChange={(e) => e.currentTarget.value && setT({ ...target, date: e.currentTarget.value })} />
      </label>

      <NutritionTable food={food} n={n} grams={grams} />

      <button class="btn primary green" disabled={!valid || busy}>
        {entry ? 'Save changes' : `Add to ${mealLabel(target.meal)}`}
      </button>
      {entry && (
        <button type="button" class={`btn ${confirm ? 'danger' : 'ghost'}`} onClick={onDelete}>
          {confirm ? 'Tap again to remove' : 'Remove from log'}
        </button>
      )}
      <div class="links">
        <a href={href('food-edit', food.id)}>Edit food</a>
        {food.source === 'off' && food.barcode && (
          <a href={productPage(food.barcode)} target="_blank" rel="noreferrer">
            Open Food Facts page
          </a>
        )}
      </div>
    </form>
  )
}

function NutritionTable({ food, n, grams }: { food: Food; n: Nutrients; grams: number }) {
  const rows: [string, number | null | undefined, number | null | undefined, string, boolean?][] = [
    ['Protein', n.protein_g, food.protein_100g, 'g'],
    ['Carbs', n.carbs_g, food.carbs_100g, 'g'],
    ['of which sugars', food.sugars_100g != null ? (food.sugars_100g * grams) / 100 : null, food.sugars_100g, 'g', true],
    ['Fat', n.fat_g, food.fat_100g, 'g'],
    ['of which saturated', food.sat_fat_100g != null ? (food.sat_fat_100g * grams) / 100 : null, food.sat_fat_100g, 'g', true],
    ['Fibre', n.fiber_g, food.fiber_100g, 'g'],
    ['Salt', food.salt_100g != null ? (food.salt_100g * grams) / 100 : null, food.salt_100g, 'g'],
  ]
  return (
    <section class="card result">
      <div class="result-main">
        <span class="muted">Calories</span>
        <b>{int(n.kcal)} kcal</b>
      </div>
      <table class="nutri">
        <thead>
          <tr>
            <th />
            <th>{round(grams, 1)} g</th>
            <th>100 g</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Energy</th>
            <td>{int(n.kcal)} kcal</td>
            <td>{food.kcal_100g != null ? `${int(food.kcal_100g)} kcal` : '–'}</td>
          </tr>
          {rows.map(([label, v, per100, u, sub]) =>
            per100 == null ? null : (
              <tr key={label} class={sub ? 'sub' : ''}>
                <th>{label}</th>
                <td>
                  {one(v ?? 0)} {u}
                </td>
                <td>
                  {one(per100)} {u}
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </section>
  )
}

/* ---------- Quick add ---------- */

function QuickAdd({ entry }: { entry: FoodLogEntry | null }) {
  const [target, setT] = useState<FoodTarget>(() => (entry ? { date: entry.log_date, meal: entry.meal } : getTarget()))
  const [name, setName] = useState(entry?.name ?? '')
  const [kcal, setKcal] = useState(entry ? String(entry.kcal) : '')
  const [p, setP] = useState(entry?.protein_g != null ? String(entry.protein_g) : '')
  const [c, setC] = useState(entry?.carbs_g != null ? String(entry.carbs_g) : '')
  const [f, setF] = useState(entry?.fat_g != null ? String(entry.fat_g) : '')
  const [confirm, setConfirm] = useState(false)
  const k = num(kcal)
  const valid = k != null && k > 0 && k < 10000

  async function onSave(e: Event) {
    e.preventDefault()
    if (!valid) return
    await quickAdd(name, k!, { protein_g: num(p), carbs_g: num(c), fat_g: num(f) }, target.meal, target.date, entry?.id)
    go('food', target.date, true)
  }

  async function onDelete() {
    if (!entry) return
    if (!confirm) return setConfirm(true)
    await deleteEntry(entry.id)
    go('food', entry.log_date, true)
  }

  return (
    <form class="stack" onSubmit={onSave}>
      <p class="muted">For food without a label: a restaurant meal, a drink at a friend's. Log your best guess.</p>
      <label class="field" for="qa-name">
        <span>What was it</span>
        <input id="qa-name" value={name} placeholder="Pizza at Luca's" onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <label class="field" for="qa-kcal">
        <span>Calories (kcal)</span>
        <input id="qa-kcal" inputMode="numeric" value={kcal} onInput={(e) => setKcal(e.currentTarget.value)} />
      </label>
      <div class="grid3">
        <Num id="qa-p" label="Protein g" value={p} set={setP} />
        <Num id="qa-c" label="Carbs g" value={c} set={setC} />
        <Num id="qa-f" label="Fat g" value={f} set={setF} />
      </div>
      <MealPicker value={target.meal} onChange={(meal) => setT({ ...target, meal })} date={target.date} />
      <button class="btn primary green" disabled={!valid}>
        {entry ? 'Save changes' : `Add to ${mealLabel(target.meal)}`}
      </button>
      {entry && (
        <button type="button" class={`btn ${confirm ? 'danger' : 'ghost'}`} onClick={onDelete}>
          {confirm ? 'Tap again to remove' : 'Remove from log'}
        </button>
      )}
    </form>
  )
}

function Num({ id, label, value, set }: { id: string; label: string; value: string; set: (v: string) => void }) {
  return (
    <label class="field" for={id}>
      <span>{label}</span>
      <input id={id} inputMode="decimal" value={value} onInput={(e) => set(e.currentTarget.value)} />
    </label>
  )
}

/* ---------- Create or edit a food ---------- */

const NUTRIENTS = [
  ['kcal_100g', 'Calories (kcal)'],
  ['protein_100g', 'Protein'],
  ['carbs_100g', 'Carbs'],
  ['sugars_100g', 'of which sugars'],
  ['fat_100g', 'Fat'],
  ['sat_fat_100g', 'of which saturated'],
  ['fiber_100g', 'Fibre'],
  ['salt_100g', 'Salt'],
] as const
type NutrientKey = (typeof NUTRIENTS)[number][0]

/** #/food-edit/new, #/food-edit/new-<barcode>, or #/food-edit/<foodId>. */
export function FoodEdit({ param: raw }: { param: string }) {
  // "~fav": created from Favorites, so star it and go back there instead of logging it.
  const [param, flag] = raw.split('~')
  const isNew = param === 'new' || param.startsWith('new-')
  const food = useLive(() => (isNew ? Promise.resolve(null) : db.foods.get(param)), [param], undefined as Food | null | undefined)
  if (!isNew && food === undefined) return <div class="empty">Loading…</div>
  if (!isNew && !food) return <div class="empty"><h2>Food not found</h2></div>
  return <FoodForm key={raw} food={food ?? null} barcode={param.startsWith('new-') ? param.slice(4) : null} toFavorites={flag === 'fav'} />
}

function FoodForm({ food, barcode, toFavorites = false }: { food: Food | null; barcode: string | null; toFavorites?: boolean }) {
  const [name, setName] = useState(food?.name ?? '')
  const [brand, setBrand] = useState(food?.brand ?? '')
  const [code, setCode] = useState(food?.barcode ?? barcode ?? '')
  const [basis, setBasis] = useState<'100' | 'serving'>('100')
  const [servingG, setServingG] = useState(food?.portions[0] ? String(food.portions[0].g) : '')
  const [values, setValues] = useState<Record<NutrientKey, string>>(
    () => Object.fromEntries(NUTRIENTS.map(([k]) => [k, food?.[k] != null ? String(food[k]) : ''])) as Record<NutrientKey, string>,
  )
  const [portions, setPortions] = useState<{ label: string; g: string }[]>(() => (food?.portions ?? []).map((p) => ({ label: p.label, g: String(p.g) })))
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  const sg = num(servingG)
  const factor = basis === '100' ? 1 : sg && sg > 0 ? 100 / sg : NaN
  const per100 = (k: NutrientKey) => {
    const v = num(values[k])
    return v == null || !Number.isFinite(factor) ? null : round(v * factor, k === 'salt_100g' ? 2 : 1)
  }
  const kcal = per100('kcal_100g')
  const p = per100('protein_100g'), c = per100('carbs_100g'), f = per100('fat_100g')
  const est = p != null && c != null && f != null ? kcalFromMacros(p, c, f, per100('fiber_100g') ?? 0) : null
  const mismatch = kcal != null && est != null && Math.abs(est - kcal) > Math.max(25, kcal * 0.2)
  const cleanCode = code.replace(/\D/g, '')
  const codeOk = !cleanCode || validBarcode(cleanCode)
  const valid = name.trim().length > 0 && kcal != null && kcal <= 950 && codeOk && (basis === '100' || (sg ?? 0) > 0)

  async function onSave(e: Event) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    let list: Portion[] = portions.flatMap((x) => (x.label.trim() && (num(x.g) ?? 0) > 0 ? [{ label: x.label.trim(), g: num(x.g)! }] : []))
    if (basis === 'serving' && sg && !list.some((x) => x.g === sg)) list = [{ label: '1 serving', g: sg }, ...list]
    const draft: FoodDraft = {
      ...(food ?? {}),
      id: food?.id,
      source: food?.source ?? 'custom',
      barcode: cleanCode || null,
      name: name.trim(),
      brand: brand.trim() || null,
      image_url: food?.image_url ?? null,
      ...(Object.fromEntries(NUTRIENTS.map(([k]) => [k, per100(k)])) as Record<NutrientKey, number | null>),
      portions: list,
    }
    const id = await saveFood(draft)
    if (toFavorites) {
      const saved = await db.foods.get(id)
      if (saved) await setFavorite(saved, true)
      go('favorites', undefined, true)
    } else if (food) history.back()
    else go('food-item', id, true)
  }

  async function onDelete() {
    if (!food) return
    if (!confirm) return setConfirm(true)
    await deleteFood(food.id)
    go('food', undefined, true)
  }

  const setValue = (k: NutrientKey, v: string) => setValues({ ...values, [k]: v })

  return (
    <form class="stack" onSubmit={onSave}>
      <label class="field" for="fe-name">
        <span>Name</span>
        <input id="fe-name" value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="Greek yogurt 2%" />
      </label>
      <div class="grid2">
        <label class="field" for="fe-brand">
          <span>Brand</span>
          <input id="fe-brand" value={brand} onInput={(e) => setBrand(e.currentTarget.value)} />
        </label>
        <label class="field" for="fe-code">
          <span>Barcode</span>
          <input id="fe-code" inputMode="numeric" value={code} readOnly={!!barcode || !!food?.barcode} onInput={(e) => setCode(e.currentTarget.value)} />
        </label>
      </div>
      {!codeOk && <p class="error">That barcode's check digit doesn't match. Check the numbers.</p>}

      <section class="card stack">
        <h2>Nutrition</h2>
        <div class="segmented" role="group" aria-label="Label values are">
          <button type="button" class={basis === '100' ? 'on' : ''} aria-pressed={basis === '100'} onClick={() => setBasis('100')}>
            Per 100 g
          </button>
          <button type="button" class={basis === 'serving' ? 'on' : ''} aria-pressed={basis === 'serving'} onClick={() => setBasis('serving')}>
            Per serving
          </button>
        </div>
        {basis === 'serving' && (
          <label class="field" for="fe-sg">
            <span>Serving size (g)</span>
            <input id="fe-sg" inputMode="decimal" value={servingG} onInput={(e) => setServingG(e.currentTarget.value)} />
          </label>
        )}
        <div class="grid2">
          {NUTRIENTS.map(([k, label]) => (
            <label key={k} class="field" for={`fe-${k}`}>
              <span>
                {label}
                {k === 'kcal_100g' ? '' : ' (g)'}
              </span>
              <input id={`fe-${k}`} inputMode="decimal" value={values[k]} onInput={(e) => setValue(k, e.currentTarget.value)} />
            </label>
          ))}
        </div>
        {basis === 'serving' && kcal != null && <p class="muted small">Saved as {int(kcal)} kcal per 100 g.</p>}
        {mismatch && <p class="error">The macros add up to about {int(est!)} kcal, not {int(kcal!)}. Check the numbers, or ignore this for alcohol and sugar alcohols.</p>}
        {kcal != null && kcal > 950 && <p class="error">More than 950 kcal per 100 g isn't possible. Were these values per serving?</p>}
      </section>

      <section class="card stack">
        <h2>Portions</h2>
        <p class="muted small">Amounts you usually have, like "1 slice" = 30 g, so you can log by portion.</p>
        {portions.map((x, i) => (
          <div key={i} class="portion-row">
            <input aria-label="Portion name" placeholder="1 slice" value={x.label} onInput={(e) => setPortions(portions.map((y, j) => (j === i ? { ...y, label: e.currentTarget.value } : y)))} />
            <input aria-label="Grams" inputMode="decimal" placeholder="g" value={x.g} onInput={(e) => setPortions(portions.map((y, j) => (j === i ? { ...y, g: e.currentTarget.value } : y)))} />
            <button type="button" class="mini" aria-label="Remove portion" onClick={() => setPortions(portions.filter((_, j) => j !== i))}>
              ✕
            </button>
          </div>
        ))}
        <button type="button" class="btn ghost small" onClick={() => setPortions([...portions, { label: '', g: '' }])}>
          + Add portion
        </button>
      </section>

      <button class="btn primary green" disabled={!valid || busy}>
        {food ? 'Save food' : toFavorites ? 'Save to favorites' : 'Save and log'}
      </button>
      {food && (
        <button type="button" class={`btn ${confirm ? 'danger' : 'ghost'}`} onClick={onDelete}>
          {confirm ? 'Tap again to delete this food' : 'Delete food'}
        </button>
      )}
      {food && <p class="muted small">Changes apply to future logs. Entries already in your log keep their numbers.</p>}
    </form>
  )
}
