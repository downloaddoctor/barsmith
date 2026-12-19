// Resolved theme values kept in one place: canvas painters read colours and the font from here instead of asking
// getComputedStyle on every repaint. Values of the document root are cached per variable and reset by themselves:
// a MutationObserver watches the root's style and data-theme attributes (every theme, accent, surface, editor
// colour and font change is one of those), and each read drains its pending records synchronously with
// takeRecords(), so a write is never served stale and no writer has to remember to invalidate anything.

const DEFAULT_FONT = 'Inter, system-ui, -apple-system, sans-serif'

const vals = new Map<string, string>()
let obs: MutationObserver | null = null

function watchRoot(): MutationObserver {
  const o = new MutationObserver(() => vals.clear())
  o.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'data-theme', 'class']
  })
  return o
}

/**
 * Value of a CSS variable ('--color-up'). On the document root (default) it is resolved once and kept until the
 * root's theme attributes change. For any other element it is read directly, because its value can also come from
 * ancestors that are not watched (layout variables such as --price-w change on every pan).
 */
export function themeVar(name: string, el?: Element): string {
  const root = document.documentElement
  if (el && el !== root) return getComputedStyle(el).getPropertyValue(name).trim()
  obs ??= watchRoot()
  if (obs.takeRecords().length) vals.clear()
  let v = vals.get(name)
  if (v === undefined) {
    v = getComputedStyle(root).getPropertyValue(name).trim()
    vals.set(name, v)
  }
  return v
}

/** App font stack in effect (the --font-app variable applyFont sets). */
export const currentFontStack = (): string => themeVar('--font-app') || DEFAULT_FONT
