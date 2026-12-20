import { fold, matchesAll } from '../lib/text'

/** Offered in the editor before you've made any of your own. */
export const SUGGESTED_TAGS = ['simple', 'protein', 'breakfast', 'lunch', 'dinner', 'snack', 'christmas', 'easter']

const MAX_LEN = 24
const MAX_TAGS = 12

/** "  Christmas   dinner " → "Christmas dinner"; a leading # is dropped. */
export const tidyTag = (s: string) => s.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN).trim()

/** The same tag in any case or accents is one tag ("Uskrs", "uskrs"): the first spelling wins. */
export const sameTag = (a: string, b: string) => fold(a) === fold(b)

export function cleanTags(tags: string[]): string[] {
  const out: string[] = []
  for (const raw of tags) {
    const t = tidyTag(raw)
    if (t && !out.some((o) => sameTag(o, t))) out.push(t)
  }
  return out.slice(0, MAX_TAGS)
}

/** Every tag in use, most used first, each spelled the way it first appears. */
export function tagsInUse(lists: (string[] | null | undefined)[]): string[] {
  const seen = new Map<string, { tag: string; n: number }>()
  for (const list of lists)
    for (const t of list ?? []) {
      const k = fold(t)
      const hit = seen.get(k)
      if (hit) hit.n++
      else seen.set(k, { tag: t, n: 1 })
    }
  return [...seen.values()].sort((a, b) => b.n - a.n || fold(a.tag).localeCompare(fold(b.tag))).map((x) => x.tag)
}

export interface Searchable {
  name: string
  tags: string[]
  /** Ingredient names (and brands), so "banana" finds what's made with bananas. */
  ingredients: string[]
}

/**
 * A recipe passes when it has every picked tag and, if there's a query, every word of it
 * appears in its name, tags or ingredients (accents ignored).
 */
export function recipeMatches(r: Searchable, query: string, picked: string[]): boolean {
  if (!picked.every((p) => r.tags.some((t) => sameTag(t, p)))) return false
  if (!query.trim()) return true
  return matchesAll([r.name, ...r.tags, ...r.ingredients].join(' \u2022 '), query)
}
