import { describe, expect, it } from 'vitest'
import { cleanTags, recipeMatches, tagsInUse, tidyTag } from './tags'

describe('tags', () => {
  it('tidies and dedupes, ignoring case and accents', () => {
    expect(tidyTag('  #Christmas   dinner ')).toBe('Christmas dinner')
    expect(cleanTags(['Uskrs', 'uskrs', ' ', 'protein', 'Protein', 'Božić', 'bozic'])).toEqual(['Uskrs', 'protein', 'Božić'])
  })

  it('lists tags in use, most used first', () => {
    expect(tagsInUse([['simple', 'breakfast'], ['Simple', 'protein'], null, ['protein', 'simple']])).toEqual(['simple', 'protein', 'breakfast'])
  })
})

describe('recipeMatches', () => {
  const oats = { name: 'Zapečena zob', tags: ['breakfast', 'simple'], ingredients: ['Zobene pahuljice Žito', 'Banana'] }

  it('needs every picked tag', () => {
    expect(recipeMatches(oats, '', ['Breakfast'])).toBe(true)
    expect(recipeMatches(oats, '', ['breakfast', 'easter'])).toBe(false)
  })

  it('searches name, tags and ingredients without accents', () => {
    expect(recipeMatches(oats, 'zapecena', [])).toBe(true)
    expect(recipeMatches(oats, 'banana simple', [])).toBe(true)
    expect(recipeMatches(oats, 'zito', [])).toBe(true)
    expect(recipeMatches(oats, 'chicken', [])).toBe(false)
    expect(recipeMatches(oats, 'zob', ['easter'])).toBe(false)
  })
})
