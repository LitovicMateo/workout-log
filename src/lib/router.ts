import { useEffect, useState } from 'preact/hooks'

// Hash routes (#/train, #/cardio/bike, #/cardio/<id>) work on GitHub Pages
// without any 404 redirect tricks.
export const ROUTES = ['today', 'train', 'food', 'history', 'settings', 'cardio', 'workout', 'exercises', 'exercise', 'routine', 'scan', 'food-add', 'food-item', 'food-entry', 'food-edit', 'meals', 'meal-edit', 'meal-log', 'favorites', 'recipes', 'recipe'] as const
export type Route = (typeof ROUTES)[number]
export interface Location {
  route: Route
  param: string | null
}

function parse(): Location {
  const [name, param] = location.hash.replace(/^#\/?/, '').split('/')
  const route = (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'today'
  return { route, param: param ? decodeURIComponent(param) : null }
}

export const href = (r: Route, param?: string) => (param ? `#/${r}/${encodeURIComponent(param)}` : `#/${r}`)

/** Navigates; with replace, the current screen is dropped from history (e.g. a picker). */
export const go = (r: Route, param?: string, replace = false) => {
  if (replace) location.replace(href(r, param))
  else location.hash = href(r, param)
}

export function useRoute(): Location {
  const [loc, setLoc] = useState<Location>(parse)
  useEffect(() => {
    const onChange = () => {
      setLoc(parse())
      window.scrollTo(0, 0)
    }
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  }, [])
  return loc
}
