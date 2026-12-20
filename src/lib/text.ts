/** Letters that don't split into a base letter and an accent, so normalize() can't fold them. */
const SPECIAL: Record<string, string> = { đ: 'd', ð: 'd', ł: 'l', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', þ: 'th', ħ: 'h', ŧ: 't' }

/**
 * Lowercase without accents, for matching: "Čokolada Đurđica" → "cokolada durdica".
 * Typing plain letters finds names with special ones, and the other way round.
 */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đðłøßæœıþħŧ]/g, (c) => SPECIAL[c])
}

/** True when every word of the query appears somewhere in the text, accents ignored. */
export function matchesAll(text: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return false
  const hay = fold(text)
  return words.every((w) => hay.includes(w))
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

/** Alphabetical order that puts "Čokolada" with the C's and "Item 2" before "Item 10". */
export const byName = (a: { name: string }, b: { name: string }) => collator.compare(a.name, b.name)
