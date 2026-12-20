import { useEffect } from 'preact/hooks'

/** Mixes two #rrggbb colours like CSS color-mix(in srgb, a p%, b). */
export function mixHex(a: string, b: string, p: number): string {
  const rgb = (h: string) => {
    const s = h.trim().replace('#', '')
    const full = s.length === 3 ? [...s].map((c) => c + c).join('') : s
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
  }
  const [x, y] = [rgb(a), rgb(b)]
  if ([...x, ...y].some(Number.isNaN)) return b
  return '#' + x.map((v, i) => Math.round(v * p + y[i] * (1 - p)).toString(16).padStart(2, '0')).join('')
}

/**
 * Keeps the phone's status bar the same colour as the top of the page, which is tinted
 * with the current tab's colour (.shell --wash in styles.css). Same percentages as there.
 */
export function useThemeColor(tab: string) {
  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const shell = document.querySelector('.shell')
      if (!shell) return
      const css = getComputedStyle(shell)
      const colour = mixHex(css.getPropertyValue('--wash'), css.getPropertyValue('--page'), dark.matches ? 0.2 : 0.17)
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', colour))
    }
    apply()
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [tab])
}
