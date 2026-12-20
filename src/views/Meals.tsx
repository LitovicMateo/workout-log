import { useEffect, useState } from 'preact/hooks'
import { db, localDate } from '../db/local'
import { useLive } from '../db/queries'
import { recentFoods, saveOffProduct, searchLocal, type RecentFood } from '../db/food'
import {
  deleteMeal,
  deleteMealEntry,
  favoriteFoods,
  lastAmounts,
  logMeal,
  loggedItems,
  mealTotals,
  saveMeal,
  savedMeal,
  savedMeals,
  type SavedMeal,
} from '../db/meals'
import { gramsOf, itemFor, startAmount, sumItems, switchUnit, type AmountState } from '../food/meals'
import { amountText, mealLabel, round, type Nutrients } from '../food/nutrition'
import { brandOf, kcalPer100, nameOf, OffError, searchProducts, type OffProduct } from '../food/off'
import { getTarget, setTarget, type FoodTarget } from '../food/target'
import { int, one } from '../calc/format'
import { go, href } from '../lib/router'
import { useOnline } from '../lib/device'
import type { Food, FoodLogEntry, LoggedItem, Meal, RecipeStep } from '../db/types'
import { MealPicker, Thumb } from './Food'
import { Scanner } from './Scan'
import { IconFlame, IconScan } from '../icons'
import { cleanSteps, isBake } from '../food/recipe'
import { cleanTags, sameTag, SUGGESTED_TAGS, tagsInUse } from '../food/tags'
import { fold } from '../lib/text'

/* ---------- Shared pieces ---------- */

/** Quantity and unit for one ingredient, compact enough for a row. */
function AmountFields({ food, value, onChange, label }: { food: Food; value: AmountState; onChange: (a: AmountState) => void; label: string }) {
  return (
    <div class="ing-amount">
      <input
        type="text"
        inputMode="decimal"
        aria-label={`${label}: amount`}
        value={value.qty}
        onInput={(e) => onChange({ ...value, qty: e.currentTarget.value })}
        onFocus={(e) => e.currentTarget.select()}
      />
      <select aria-label={`${label}: unit`} value={String(value.unit)} onChange={(e) => onChange(switchUnit(food, value, Number(e.currentTarget.value)))}>
        <option value="-1">g</option>
        {food.portions.map((p, i) => (
          <option key={i} value={String(i)}>
            {p.label} ({round(p.g, 1)} g)
          </option>
        ))}
      </select>
    </div>
  )
}

function Totals({ t, grams }: { t: Nutrients; grams?: number }) {
  return (
    <section class="card meal-totals" aria-live="polite">
      <div>
        <b class="stat-value">{int(t.kcal)} kcal</b>
        {grams != null && grams > 0 && <span class="muted small"> · {int(grams)} g</span>}
      </div>
      <div class="macros">
        {(
          [
            ['Protein', t.protein_g],
            ['Carbs', t.carbs_g],
            ['Fat', t.fat_g],
            ['Fibre', t.fiber_g],
          ] as const
        ).map(([l, g]) => (
          <div key={l}>
            <b>{g != null ? one(g) : '–'} g</b>
            <span class="muted">{l}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

export const ingredientText = (m: SavedMeal) => {
  const names = m.items.map((i) => i.food.name)
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ')
}

/* ---------- #/meals: your saved meals ---------- */

export function MealsList() {
  const meals = useLive(savedMeals, [], null as SavedMeal[] | null)
  const [target, setT] = useState<FoodTarget>(getTarget)
  const [added, setAdded] = useState<Set<string>>(new Set())

  function pickMeal(meal: Meal) {
    const t = { ...target, meal }
    setT(t)
    setTarget(t)
  }

  async function quickLog(m: SavedMeal) {
    await logMeal({ id: m.recipe.id, name: m.recipe.name }, loggedItems(m), target.meal, target.date)
    setAdded(new Set(added).add(m.recipe.id))
  }

  if (meals === null) return null
  return (
    <div class="stack">
      {meals.length > 0 && <MealPicker value={target.meal} onChange={pickMeal} date={target.date} />}
      {meals.length === 0 ? (
        <div class="empty">
          <h2>No saved meals yet</h2>
          <p class="muted">Save something you eat often, like your usual breakfast, and log all of it with one tap.</p>
        </div>
      ) : (
        <div class="list">
          {meals.map((m) => (
            <MealRow key={m.recipe.id} m={m} done={added.has(m.recipe.id)} onAdd={() => quickLog(m)} addLabel={`Add ${m.recipe.name} to ${mealLabel(target.meal)}`} />
          ))}
        </div>
      )}
      {added.size > 0 && (
        <a class="btn primary green" href={href('food', target.date)}>
          Done
        </a>
      )}
      <a class="btn" href={href('meal-edit', 'new')}>
        Create a meal
      </a>
    </div>
  )
}

export function MealRow({ m, done, onAdd, addLabel }: { m: SavedMeal; done: boolean; onAdd: () => void; addLabel: string }) {
  const t = mealTotals(m)
  return (
    <div class="food-row">
      <a class="food-text" href={href('meal-log', m.recipe.id)}>
        <b>{m.recipe.name}</b>
        <span class="muted">
          {int(t.kcal)} kcal · {ingredientText(m)}
        </span>
      </a>
      <button class={`check${done ? ' on' : ''}`} onClick={onAdd} aria-label={done ? `${m.recipe.name} added` : addLabel}>
        {done ? '✓' : '+'}
      </button>
    </div>
  )
}

/* ---------- #/meal-edit/<id|new>: build a meal ---------- */

interface DraftItem {
  key: string
  id?: string
  food: Food
  amount: AmountState
}

/** Where the meal editor was opened from, which decides where saving goes. */
type EditFrom = 'fav' | 'recipe' | undefined

/**
 * #/meal-edit/new or #/meal-edit/<recipeId>. "~fav" when opened from Favorites, to go back
 * there instead of logging; "~recipe" from Recipes, to show the recipe after saving.
 */
export function MealEdit({ param: raw }: { param: string }) {
  const [param, flag] = raw.split('~')
  const isNew = param === 'new'
  const meal = useLive(() => (isNew ? Promise.resolve(null) : savedMeal(param)), [param], undefined as SavedMeal | null | undefined)
  if (meal === undefined) return <div class="empty">Loading…</div>
  if (!isNew && meal === null)
    return (
      <div class="empty">
        <h2>Meal not found</h2>
        <p class="muted">It was deleted, or hasn't synced to this phone yet.</p>
      </div>
    )
  return <MealForm key={raw} meal={meal} from={flag === 'fav' || flag === 'recipe' ? flag : undefined} />
}

function MealForm({ meal, from }: { meal: SavedMeal | null; from: EditFrom }) {
  const fromFavorites = from === 'fav'
  const [name, setName] = useState(meal?.recipe.name ?? '')
  const [items, setItems] = useState<DraftItem[]>(() =>
    (meal?.items ?? []).map((i) => ({ key: i.id, id: i.id, food: i.food, amount: startAmount(i.food, i.grams, i.portion_label) })),
  )
  const [steps, setSteps] = useState<DraftStep[]>(() => (meal?.recipe.steps ?? []).map((s) => ({ ...s, key: crypto.randomUUID() })))
  const [tags, setTags] = useState<string[]>(meal?.recipe.tags ?? [])
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  // The picker is a step in history, so the phone's back gesture closes it instead of leaving the meal.
  useEffect(() => {
    const onPop = () => setPicking(false)
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  function openPicker() {
    history.pushState({ picker: true }, '')
    setPicking(true)
  }

  function add(food: Food, amount: AmountState) {
    setItems((xs) => [...xs, { key: crypto.randomUUID(), food, amount }])
    history.back()
  }

  const logged = items.map((i) => {
    const g = gramsOf(i.food, i.amount)
    return itemFor(i.food, g.grams, g.portion_label)
  })
  const t = sumItems(logged)
  const amountsOk = logged.every((l) => l.grams > 0 && l.grams <= 5000)
  const valid = name.trim().length > 0 && items.length > 0 && amountsOk

  async function onSave(e: Event) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    const id = await saveMeal({
      id: meal?.recipe.id,
      name,
      notes: meal?.recipe.notes,
      items: items.map((i, n) => ({ id: i.id, food_id: i.food.id, grams: logged[n].grams, portion_label: logged[n].portion_label })),
      steps: cleanSteps(steps),
      tags: cleanTags(tags),
    })
    // From Favorites the meal is only saved; from Recipes you go to the recipe;
    // elsewhere you're usually about to eat it.
    if (fromFavorites || (from === 'recipe' && meal)) history.back()
    else if (from === 'recipe') go('recipe', id, true)
    else go('meal-log', id, true)
  }

  async function onDelete() {
    if (!meal) return
    if (!confirm) return setConfirm(true)
    await deleteMeal(meal.recipe.id)
    if (fromFavorites) history.back()
    else if (from === 'recipe') go('recipes', undefined, true)
    else go('meals', undefined, true)
  }

  if (picking) return <IngredientPicker onPick={add} added={new Set(items.map((i) => i.food.id))} />

  return (
    <form class="stack" onSubmit={onSave}>
      <label class="field" for="meal-name">
        <span>Name</span>
        <input id="meal-name" type="text" placeholder="Morning oats" value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </label>

      <TagsEditor tags={tags} onChange={setTags} />

      <section class="stack tight">
        <h3 class="list-title">Ingredients</h3>
        {items.length === 0 && <p class="muted">Add what goes into it, with the amounts you usually have. You can still change them each time you log it.</p>}
        <div class="list">
          {items.map((it, n) => (
            <div key={it.key} class="ing-row">
              <div class="ing-main">
                <b>{it.food.name}</b>
                <AmountFields food={it.food} value={it.amount} label={it.food.name} onChange={(amount) => setItems((xs) => xs.map((x) => (x.key === it.key ? { ...x, amount } : x)))} />
              </div>
              <span class="food-kcal">{int(logged[n].kcal)}</span>
              <button type="button" class="icon-btn small" aria-label={`Remove ${it.food.name}`} onClick={() => setItems((xs) => xs.filter((x) => x.key !== it.key))}>
                ×
              </button>
            </div>
          ))}
        </div>
        <button type="button" class="btn" onClick={openPicker}>
          + Add ingredient
        </button>
      </section>

      {items.length > 0 && <Totals t={t} grams={t.grams} />}
      {!amountsOk && <p class="error">Every ingredient needs an amount above 0.</p>}

      <StepsEditor steps={steps} onChange={setSteps} />

      <button class="btn primary green" disabled={!valid || busy}>
        {from === 'recipe' ? 'Save recipe' : meal ? 'Save meal' : fromFavorites ? 'Save to favorites' : 'Create meal'}
      </button>
      {fromFavorites && !meal && <p class="muted small">Saved without logging. Log it any time from Add food, with one tap.</p>}
      {meal && (
        <button type="button" class={`btn ${confirm ? 'danger' : 'ghost'}`} onClick={onDelete}>
          {confirm ? `Tap again to delete this ${from === 'recipe' ? 'recipe' : 'meal'}` : from === 'recipe' ? 'Delete recipe' : 'Delete meal'}
        </button>
      )}
      {meal && <p class="muted small">Changes apply next time you log it. Days you've already logged keep what you ate then.</p>}
    </form>
  )
}

/* ---------- Tags ---------- */

/** Tags you've used on any meal, for one-tap adding. */
async function usedTags(): Promise<string[]> {
  return tagsInUse((await db.recipes.toArray()).filter((r) => !r.deleted_at).map((r) => r.tags))
}

/** Tags as removable chips, a box to type new ones, and your earlier tags to tap. */
function TagsEditor({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const used = useLive(usedTags, [], [] as string[])
  const [text, setText] = useState('')
  const add = (raw: string) => {
    onChange(cleanTags([...tags, ...raw.split(',')]))
    setText('')
  }
  const typed = fold(text.trim())
  const offers = cleanTags([...used, ...SUGGESTED_TAGS])
    .filter((t) => !tags.some((x) => sameTag(x, t)))
    .filter((t) => !typed || fold(t).includes(typed))
    .slice(0, 14)

  return (
    <section class="stack tight">
      <h3 class="list-title">Tags</h3>
      {tags.length > 0 && (
        <div class="chips">
          {tags.map((t) => (
            <button key={t} type="button" class="chip tag on" aria-label={`Remove tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>
              {t}
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
      <div class="tag-add">
        <input
          type="text"
          placeholder={tags.length ? 'Add another tag' : 'Add a tag, e.g. simple'}
          aria-label="New tag"
          enterKeyHint="done"
          value={text}
          onInput={(e) => {
            const v = e.currentTarget.value
            // A comma ends a tag, like on most tag boxes; phones don't always send key events.
            if (v.includes(',')) add(v)
            else setText(v)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (text.trim()) add(text)
            }
          }}
          onBlur={() => text.trim() && add(text)}
        />
        <button type="button" class="btn small" disabled={!text.trim()} onClick={() => add(text)}>
          Add
        </button>
      </div>
      {offers.length > 0 && (
        <div class="chips">
          {offers.map((t) => (
            <button key={t} type="button" class="chip tag" onClick={() => add(t)}>
              + {t}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

/* ---------- Cooking steps ---------- */

interface DraftStep extends RecipeStep {
  key: string
}

/** The steps of a recipe: text, an oven toggle (guessed from the text until you set it), order. */
function StepsEditor({ steps, onChange }: { steps: DraftStep[]; onChange: (s: DraftStep[]) => void }) {
  const set = (key: string, patch: Partial<RecipeStep>) => onChange(steps.map((s) => (s.key === key ? { ...s, ...patch } : s)))
  function move(i: number) {
    const next = [...steps]
    ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
    onChange(next)
  }
  function add() {
    onChange([...steps, { key: crypto.randomUUID(), text: '' }])
    // Focus the new step once it's drawn.
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.step-edit:last-of-type textarea')?.focus())
  }

  return (
    <section class="stack tight">
      <h3 class="list-title">Steps</h3>
      {steps.length === 0 && <p class="muted">Optional: how to make it. Steps that use the oven are highlighted on the recipe page.</p>}
      {steps.map((s, i) => {
        const bake = isBake(s)
        return (
          <div key={s.key} class={`step-edit${bake ? ' bake' : ''}`}>
            <span class="step-num" aria-hidden="true">
              {i + 1}
            </span>
            <textarea
              rows={2}
              aria-label={`Step ${i + 1}`}
              placeholder={i === 0 ? 'Preheat the oven to 180 °C' : 'Next step'}
              value={s.text}
              onInput={(e) => set(s.key, { text: e.currentTarget.value })}
            />
            <div class="step-tools">
              <button type="button" class={`icon-btn small oven${bake ? ' on' : ''}`} aria-pressed={bake} aria-label={`Step ${i + 1} uses the oven`} onClick={() => set(s.key, { bake: !bake })}>
                <IconFlame width="20" height="20" />
              </button>
              {i > 0 && (
                <button type="button" class="icon-btn small" aria-label={`Move step ${i + 1} up`} onClick={() => move(i)}>
                  ↑
                </button>
              )}
              <button type="button" class="icon-btn small" aria-label={`Remove step ${i + 1}`} onClick={() => onChange(steps.filter((x) => x.key !== s.key))}>
                ×
              </button>
            </div>
          </div>
        )
      })}
      <button type="button" class="btn" onClick={add}>
        + Add step
      </button>
    </section>
  )
}

/* ---------- Choosing an ingredient ---------- */

function IngredientPicker({ onPick, added }: { onPick: (food: Food, amount: AmountState) => void; added: Set<string> }) {
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  const [remote, setRemote] = useState<{ q: string; state: 'loading' | 'done' | 'error'; items: OffProduct[]; error?: string } | null>(null)
  const online = useOnline()
  const favorites = useLive(favoriteFoods, [], [] as Food[])
  const recent = useLive(() => recentFoods(), [], [] as RecentFood[])
  const last = useLive(lastAmounts, [], new Map() as Awaited<ReturnType<typeof lastAmounts>>)
  const local = useLive(() => searchLocal(q), [q], [] as Food[])
  const typing = q.trim().length > 0

  const pick = (f: Food) => onPick(f, startAmount(f, last.get(f.id)?.grams, last.get(f.id)?.portion_label))

  async function searchOff(e?: Event) {
    e?.preventDefault()
    const query = q.trim()
    if (query.length < 2 || remote?.state === 'loading') return
    setRemote({ q: query, state: 'loading', items: [] })
    try {
      setRemote({ q: query, state: 'done', items: await searchProducts(query) })
    } catch (err) {
      setRemote({ q: query, state: 'error', items: [], error: err instanceof OffError ? err.message : 'Search failed.' })
    }
  }

  async function pickProduct(p: OffProduct) {
    const id = await saveOffProduct(p)
    const food = await db.foods.get(id)
    if (food) pick(food)
  }

  const row = (f: Food, sub?: string) => (
    <button key={f.id} type="button" class="food-row" onClick={() => pick(f)}>
      <Thumb src={f.image_url} />
      <span class="food-text">
        <b>{f.name}</b>
        <span class="muted">{sub ?? [f.brand, f.kcal_100g != null ? `${int(f.kcal_100g)} kcal / 100 g` : null].filter(Boolean).join(' · ')}</span>
      </span>
      {added.has(f.id) && <span class="muted small">in meal</span>}
    </button>
  )

  const recentOnly = recent.filter((r) => !r.food.favorite)

  return (
    <div class="stack">
      <div class="picker-head">
        <button type="button" class="btn small" onClick={() => history.back()}>
          ‹ Back to meal
        </button>
        <b>Add ingredient</b>
      </div>
      <form class="search-row" onSubmit={searchOff}>
        <input type="search" placeholder="Search foods" value={q} onInput={(e) => setQ(e.currentTarget.value)} enterKeyHint="search" aria-label="Search foods" />
        <button type="button" class={`btn scan-btn${scanning ? ' primary' : ' primary green'}`} onClick={() => setScanning(!scanning)} aria-pressed={scanning} aria-label={scanning ? 'Stop scanning' : 'Scan a barcode'}>
          {scanning ? '×' : <IconScan />}
        </button>
      </form>

      {scanning && (
        <Scanner
          onFood={async (id) => {
            const food = await db.foods.get(id)
            if (food) pick(food)
          }}
          createSuffix={null}
          createHint="Save it from its label first (Food → Favorites → Create a food), then add it here."
        />
      )}

      {scanning ? null : typing ? (
        <section class="stack">
          <div class="list">{local.map((f) => row(f))}</div>
          {q.trim().length >= 2 && (remote?.q !== q.trim() || remote.state === 'error') && (
            <button type="button" class="btn" onClick={() => searchOff()} disabled={!online}>
              {online ? `Search Open Food Facts for “${q.trim()}”` : 'Offline: only your saved foods can be searched'}
            </button>
          )}
          {remote?.state === 'loading' && <p class="muted">Searching Open Food Facts…</p>}
          {remote?.state === 'error' && <p class="error">{remote.error}</p>}
          {remote?.state === 'done' && remote.q === q.trim() && (
            <div class="list">
              {remote.items.map((p) => (
                <button key={p.code} type="button" class="food-row" onClick={() => pickProduct(p)}>
                  <Thumb src={p.image_front_small_url} />
                  <span class="food-text">
                    <b>{nameOf(p)}</b>
                    <span class="muted">{[brandOf(p), kcalPer100(p.nutriments) != null ? `${int(kcalPer100(p.nutriments)!)} kcal / 100 g` : 'no calorie data'].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          <section class="stack tight">
            <h3 class="list-title">Favorites</h3>
            {favorites.length ? <div class="list">{favorites.map((f) => row(f))}</div> : <p class="muted">Star a food on its page to keep it here.</p>}
          </section>
          {recentOnly.length > 0 && (
            <section class="stack tight">
              <h3 class="list-title">Recent</h3>
              <div class="list">{recentOnly.map((r) => row(r.food, `last time ${amountText(r.last.grams, r.last.portion_label, r.food.portions.find((p) => p.label === r.last.portion_label)?.g)}`))}</div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

/* ---------- #/meal-log/<id>, or a logged meal opened from the day ---------- */

export function MealLog({ recipeId }: { recipeId: string }) {
  const meal = useLive(() => savedMeal(recipeId), [recipeId], undefined as SavedMeal | null | undefined)
  if (meal === undefined) return <div class="empty">Loading…</div>
  if (meal === null)
    return (
      <div class="empty">
        <h2>Meal not found</h2>
        <p class="muted">It was deleted, or hasn't synced to this phone yet.</p>
      </div>
    )
  return <MealLogForm key={recipeId} name={meal.recipe.name} recipeId={meal.recipe.id} rows={meal.items.map((i) => ({ item: itemFor(i.food, i.grams, i.portion_label ?? null), food: i.food }))} entry={null} />
}

/** A logged meal, opened from the day to change amounts, move it or remove it. */
export function MealEntry({ entry }: { entry: FoodLogEntry }) {
  const items = entry.items ?? []
  const ids = items.map((i) => i.food_id).join(',')
  const foods = useLive(() => db.foods.bulkGet(items.map((i) => i.food_id)), [ids], null as (Food | undefined)[] | null)
  if (!foods) return <div class="empty">Loading…</div>
  return <MealLogForm key={entry.id} name={entry.name} recipeId={entry.recipe_id ?? null} rows={items.map((item, n) => ({ item, food: foods[n] }))} entry={entry} />
}

interface LogRow {
  key: string
  item: LoggedItem
  food?: Food
  amount?: AmountState
  on: boolean
}

function MealLogForm({ name, recipeId, rows: start, entry }: { name: string; recipeId: string | null; rows: { item: LoggedItem; food?: Food }[]; entry: FoodLogEntry | null }) {
  const [rows, setRows] = useState<LogRow[]>(() =>
    start.map(({ item, food }, n) => ({ key: `${n}-${item.food_id}`, item, food, amount: food ? startAmount(food, item.grams, item.portion_label) : undefined, on: true })),
  )
  const [target, setT] = useState<FoodTarget>(() => (entry ? { date: entry.log_date, meal: entry.meal } : getTarget()))
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  // An ingredient whose food is gone keeps the numbers it was saved with.
  const current = (r: LogRow): LoggedItem => {
    if (!r.food || !r.amount) return r.item
    const g = gramsOf(r.food, r.amount)
    return itemFor(r.food, g.grams, g.portion_label)
  }
  const chosen = rows.filter((r) => r.on).map(current)
  const t = sumItems(chosen)
  const valid = chosen.length > 0 && chosen.every((i) => i.grams > 0 && i.grams <= 5000)

  async function onSave(e: Event) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setTarget(target)
    await logMeal({ id: recipeId, name }, chosen, target.meal, target.date, entry?.id)
    go('food', target.date, true)
  }

  async function onDelete() {
    if (!entry) return
    if (!confirm) return setConfirm(true)
    await deleteMealEntry(entry.id)
    go('food', entry.log_date, true)
  }

  return (
    <form class="stack" onSubmit={onSave}>
      <div class="food-head">
        <div>
          <h2>{name}</h2>
          <span class="muted">
            {rows.length} ingredient{rows.length === 1 ? '' : 's'}. Untick what you skipped; change an amount just for this time.
          </span>
        </div>
      </div>

      <div class="list">
        {rows.map((r) => {
          const now = current(r)
          return (
            <div key={r.key} class={`ing-row${r.on ? '' : ' off'}`}>
              <input
                type="checkbox"
                class="ing-check"
                checked={r.on}
                aria-label={`Include ${r.item.name}`}
                onChange={(e) => {
                  const on = e.currentTarget.checked
                  setRows((xs) => xs.map((x) => (x.key === r.key ? { ...x, on } : x)))
                }}
              />
              <div class="ing-main">
                <b>{r.food?.name ?? r.item.name}</b>
                {r.food && r.amount ? (
                  <AmountFields food={r.food} value={r.amount} label={r.food.name} onChange={(amount) => setRows((xs) => xs.map((x) => (x.key === r.key ? { ...x, amount } : x)))} />
                ) : (
                  <span class="muted small">{amountText(r.item.grams, null)} (food no longer on this phone)</span>
                )}
              </div>
              <span class="food-kcal">{int(now.kcal)}</span>
            </div>
          )
        })}
      </div>

      <Totals t={t} grams={t.grams} />

      <MealPicker value={target.meal} onChange={(meal) => setT({ ...target, meal })} date={target.date} />
      <label class="field" for="meal-day">
        <span>Day</span>
        <input id="meal-day" type="date" value={target.date} max={localDate()} onChange={(e) => e.currentTarget.value && setT({ ...target, date: e.currentTarget.value })} />
      </label>

      <button class="btn primary green" disabled={!valid || busy}>
        {entry ? 'Save changes' : `Add to ${mealLabel(target.meal)}`}
      </button>
      {entry && (
        <button type="button" class={`btn ${confirm ? 'danger' : 'ghost'}`} onClick={onDelete}>
          {confirm ? 'Tap again to remove' : 'Remove from log'}
        </button>
      )}
      {recipeId && (
        <div class="links">
          <a href={href('recipe', recipeId)}>Recipe & steps</a>
          <a href={href('meal-edit', recipeId)}>Edit saved meal</a>
        </div>
      )}
    </form>
  )
}
