import { useEffect, useState } from 'preact/hooks'
import { useLive } from '../db/queries'
import { mealTotals, savedMeal, savedMeals, type Ingredient, type SavedMeal } from '../db/meals'
import { amountText } from '../food/nutrition'
import { isBake } from '../food/recipe'
import { recipeMatches, sameTag, tagsInUse } from '../food/tags'
import { lineFor, mergeItems, type ShoppingItem } from '../food/shopping'
import { getTodoist, sendToTodoist, TodoistError } from '../lib/todoist'
import { useOnline } from '../lib/device'
import { int } from '../calc/format'
import { href } from '../lib/router'
import { IconFlame } from '../icons'
import { Favorites } from './Favorites'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/* ---------- #/recipes: the Recipes tab ---------- */

/** What you keep to cook and log: your recipes, then your favorite ingredients. */
export function Library() {
  const meals = useLive(savedMeals, [], null as SavedMeal[] | null)
  const [filter, setFilter] = useState<Filter>(readFilter)
  useEffect(() => sessionStorage.setItem(FILTER_KEY, JSON.stringify(filter)), [filter])

  const all = meals ?? []
  const tags = tagsInUse(all.map((m) => m.recipe.tags))
  // A picked tag that no recipe has any more (renamed, deleted) stops filtering.
  const picked = filter.tags.filter((p) => tags.some((t) => sameTag(t, p)))
  const shown = all.filter((m) =>
    recipeMatches({ name: m.recipe.name, tags: m.recipe.tags ?? [], ingredients: m.items.map((i) => `${i.food.name} ${i.food.brand ?? ''}`) }, filter.q, picked),
  )
  const filtering = !!filter.q.trim() || picked.length > 0
  const toggleTag = (t: string) =>
    setFilter((f) => ({ ...f, tags: f.tags.some((p) => sameTag(p, t)) ? f.tags.filter((p) => !sameTag(p, t)) : [...f.tags, t] }))

  return (
    <div class="stack">
      <section class="stack tight">
        <div class="section-head">
          <h2 class="section-title">My recipes</h2>
          <a class="btn small" href={href('meal-edit', 'new~recipe')}>
            + New
          </a>
        </div>
        {all.length > 0 && (
          <div class="recipe-filters">
            <input
              type="search"
              placeholder={`Search ${plural(all.length, 'recipe')}`}
              aria-label="Search recipes"
              value={filter.q}
              onInput={(e) => {
                const q = e.currentTarget.value
                setFilter((f) => ({ ...f, q }))
              }}
            />
            {tags.length > 0 && (
              <div class="chips tag-filter" role="group" aria-label="Filter by tag">
                {tags.map((t) => {
                  const on = picked.some((p) => sameTag(p, t))
                  return (
                    <button key={t} type="button" class={`chip tag${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleTag(t)}>
                      {t}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}
        {meals === null ? null : meals.length === 0 ? (
          <p class="muted">A recipe is a meal you make: its ingredients with amounts, and the steps. Log the whole thing with one tap.</p>
        ) : shown.length === 0 ? (
          <div class="card empty-filter">
            <p class="muted">No recipes match{picked.length ? ` ${picked.join(' + ')}` : ''}{filter.q.trim() ? ` “${filter.q.trim()}”` : ''}.</p>
            <button type="button" class="btn small" onClick={() => setFilter({ q: '', tags: [] })}>
              Clear search
            </button>
          </div>
        ) : (
          <div class="list">
            {filtering && shown.length < all.length && <p class="muted small list-note">{shown.length} of {all.length}</p>}
            {shown.map((m) => {
              const steps = m.recipe.steps?.length ?? 0
              return (
                <a key={m.recipe.id} class="food-row" href={href('recipe', m.recipe.id)}>
                  <span class="food-text">
                    <b>{m.recipe.name}</b>
                    <span class="muted">
                      {int(mealTotals(m).kcal)} kcal · {plural(m.items.length, 'ingredient')}
                      {steps ? ` · ${plural(steps, 'step')}` : ''}
                    </span>
                    {!!m.recipe.tags?.length && (
                      <span class="row-tags">
                        {m.recipe.tags.map((t) => (
                          <span key={t} class={`tag-mini${picked.some((p) => sameTag(p, t)) ? ' on' : ''}`}>
                            {t}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  {m.recipe.steps?.some(isBake) && (
                    <span class="oven-mark" aria-label="Uses the oven">
                      <IconFlame width="18" height="18" />
                    </span>
                  )}
                  <span class="chev" aria-hidden="true">
                    ›
                  </span>
                </a>
              )
            })}
          </div>
        )}
      </section>

      <section class="stack tight library-ingredients">
        <h2 class="section-title">Favorite ingredients</h2>
        <Favorites />
      </section>
    </div>
  )
}

const FILTER_KEY = 'recipes:filter'
type Filter = { q: string; tags: string[] }

/** The search and picked tags survive opening a recipe and coming back. */
function readFilter(): Filter {
  try {
    const f = JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? 'null') as Filter | null
    return { q: typeof f?.q === 'string' ? f.q : '', tags: Array.isArray(f?.tags) ? f.tags.filter((t) => typeof t === 'string') : [] }
  } catch {
    return { q: '', tags: [] }
  }
}

/* ---------- #/recipe/<id> ---------- */

export function RecipeView({ id }: { id: string }) {
  const meal = useLive(() => savedMeal(id), [id], undefined as SavedMeal | null | undefined)
  const [tab, setTab] = useState<'ingredients' | 'steps'>('ingredients')
  if (meal === undefined) return <div class="empty">Loading…</div>
  if (meal === null)
    return (
      <div class="empty">
        <h2>Recipe not found</h2>
        <p class="muted">It was deleted, or hasn't synced to this phone yet.</p>
      </div>
    )

  const t = mealTotals(meal)
  const steps = meal.recipe.steps ?? []
  return (
    <div class="stack">
      <div>
        <h2 class="recipe-title">{meal.recipe.name}</h2>
        <p class="muted">
          {int(t.kcal)} kcal · {int(t.protein_g ?? 0)} g protein · {int(t.carbs_g ?? 0)} g carbs · {int(t.fat_g ?? 0)} g fat
        </p>
        {!!meal.recipe.tags?.length && (
          <div class="row-tags recipe-tags">
            {meal.recipe.tags.map((tag) => (
              <span key={tag} class="tag-mini">
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div class="segmented" role="tablist" aria-label="Recipe">
        <button type="button" role="tab" class={tab === 'ingredients' ? 'on' : ''} aria-selected={tab === 'ingredients'} onClick={() => setTab('ingredients')}>
          Ingredients ({meal.items.length})
        </button>
        <button type="button" role="tab" class={tab === 'steps' ? 'on' : ''} aria-selected={tab === 'steps'} onClick={() => setTab('steps')}>
          Steps ({steps.length})
        </button>
      </div>

      {tab === 'ingredients' ? <IngredientsTab name={meal.recipe.name} items={meal.items} /> : <StepsTab id={id} steps={steps} />}

      <div class="grid2">
        <a class="btn" href={href('meal-edit', `${id}~recipe`)}>
          Edit recipe
        </a>
        <a class="btn primary green" href={href('meal-log', id)}>
          Log this meal
        </a>
      </div>
    </div>
  )
}

const portionG = (i: Ingredient) => i.food.portions.find((p) => p.label === i.portion_label)?.g
const amountOf = (i: Ingredient) => amountText(i.grams, i.portion_label, portionG(i))
const nameOf = (i: Ingredient) => (i.food.brand ? `${i.food.name} (${i.food.brand})` : i.food.name)
const toShopping = (i: Ingredient): ShoppingItem => ({ food_id: i.food_id, name: nameOf(i), grams: i.grams, portion_label: i.portion_label ?? null, portion_g: portionG(i) ?? null })

type Note = { kind: 'ok' | 'error' | 'manual'; text: string }

function IngredientsTab({ name, items }: { name: string; items: Ingredient[] }) {
  const [got, setGot] = useState<Set<string>>(new Set())
  const [note, setNote] = useState<Note | null>(null)
  const [sending, setSending] = useState(false)
  const todoist = getTodoist()
  const online = useOnline()
  // What you still need: ticked ones are left out, and the same food twice is one line.
  const need = mergeItems(items.filter((i) => !got.has(i.id)).map(toShopping))
  const list = need.map(lineFor).join('\n')
  const canShare = typeof navigator.share === 'function'

  function toggle(id: string) {
    const next = new Set(got)
    if (!next.delete(id)) next.add(id)
    setGot(next)
    setNote(null)
  }

  async function send() {
    if (!todoist || !need.length || sending) return
    setSending(true)
    setNote(null)
    try {
      const { added, updated } = await sendToTodoist(todoist, need)
      const parts = [added && `${added} added`, updated && `${updated} already there, amount raised`].filter(Boolean)
      setNote({ kind: 'ok', text: `Sent to ${todoist.projectName}: ${parts.join(', ')}.` })
    } catch (e) {
      setNote({ kind: 'error', text: e instanceof TodoistError ? e.message : 'Sending to Todoist failed.' })
    } finally {
      setSending(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(list)
      setNote({ kind: 'ok', text: `Copied ${plural(need.length, 'ingredient')}. In Todoist, paste into Add task and choose “Add ${need.length} tasks”.` })
    } catch {
      // No clipboard access: show the list to copy by hand.
      setNote({ kind: 'manual', text: list })
    }
  }

  async function share() {
    try {
      await navigator.share({ title: name, text: list })
    } catch {
      /* cancelled */
    }
  }

  return (
    <section class="stack tight">
      <div class="list">
        {items.map((i) => {
          const have = got.has(i.id)
          return (
            <button key={i.id} type="button" class={`food-row ing-tick${have ? ' got' : ''}`} aria-pressed={have} onClick={() => toggle(i.id)}>
              <span class={`tick${have ? ' on' : ''}`} aria-hidden="true">
                {have ? '✓' : ''}
              </span>
              <span class="food-text">
                <b>{i.food.name}</b>
                {i.food.brand && <span class="muted">{i.food.brand}</span>}
              </span>
              <span class="ing-amt">{amountOf(i)}</span>
            </button>
          )
        })}
      </div>
      <p class="muted small">Tick what you already have or have added. Sending and copying leave those out.</p>

      {todoist ? (
        <button type="button" class="btn primary todoist" onClick={send} disabled={sending || !need.length || !online}>
          {sending ? 'Sending…' : !online ? 'Offline' : need.length ? `Send ${plural(need.length, 'ingredient')} to Todoist` : 'Nothing left to send'}
        </button>
      ) : (
        <p class="muted small">
          <a href={href('settings')}>Connect Todoist</a> in Settings to send these straight to your shopping list.
        </p>
      )}
      <div class={canShare ? 'grid2' : 'stack'}>
        <button type="button" class="btn" onClick={copy} disabled={!need.length}>
          {todoist ? 'Copy list' : 'Copy for Todoist'}
        </button>
        {canShare && (
          <button type="button" class="btn" onClick={share} disabled={!need.length}>
            Share list
          </button>
        )}
      </div>
      {note && note.kind !== 'manual' && (
        <p class={note.kind === 'error' ? 'error' : 'muted small'} role="status">
          {note.text}
        </p>
      )}
      {note?.kind === 'manual' && (
        <label class="field">
          <span>Copying isn't allowed here. Select this text and copy it:</span>
          <textarea rows={Math.min(10, need.length + 1)} readOnly value={note.text} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </section>
  )
}

/** Keeps the screen on while the steps are open, so the phone doesn't lock mid-recipe. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let gone = false
    const get = async () => {
      try {
        if (document.visibilityState === 'visible' && 'wakeLock' in navigator) lock = await navigator.wakeLock.request('screen')
        if (gone) void lock?.release()
      } catch {
        /* not allowed (battery saver, old browser): the screen just dims as usual */
      }
    }
    void get()
    // The lock drops when you switch apps; take it again on return.
    document.addEventListener('visibilitychange', get)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', get)
      void lock?.release()
    }
  }, [])
}

function StepsTab({ id, steps }: { id: string; steps: { text: string; bake?: boolean }[] }) {
  const [done, setDone] = useState<Set<number>>(new Set())
  useWakeLock()
  if (!steps.length)
    return (
      <div class="empty">
        <h2>No steps yet</h2>
        <p class="muted">
          Add how to make it in <a href={href('meal-edit', `${id}~recipe`)}>Edit recipe</a>. Oven steps get highlighted.
        </p>
      </div>
    )

  const current = steps.findIndex((_, i) => !done.has(i))
  function toggle(i: number) {
    const next = new Set(done)
    if (!next.delete(i)) next.add(i)
    setDone(next)
  }

  return (
    <section class="stack tight">
      <ol class="steps">
        {steps.map((s, i) => {
          const bake = isBake(s)
          const cls = ['card', 'step-card', bake && 'bake', done.has(i) && 'done', i === current && 'current'].filter(Boolean).join(' ')
          return (
            <li key={i}>
              <button type="button" class={cls} aria-pressed={done.has(i)} onClick={() => toggle(i)}>
                <span class="step-num" aria-hidden="true">
                  {done.has(i) ? '✓' : i + 1}
                </span>
                <span class="step-text">
                  {bake && (
                    <span class="oven-badge">
                      <IconFlame width="16" height="16" /> Oven
                    </span>
                  )}
                  {s.text}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      <p class="muted small">
        {current === -1 ? 'All done. Enjoy!' : 'Tap a step when it’s done. The screen stays on while this tab is open.'}
        {done.size > 0 && (
          <>
            {' '}
            <button type="button" class="link" onClick={() => setDone(new Set())}>
              Start over
            </button>
          </>
        )}
      </p>
    </section>
  )
}
