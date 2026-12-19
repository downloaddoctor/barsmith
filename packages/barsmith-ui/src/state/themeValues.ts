// Resolved theme values kept in one place: canvas painters read colours and the font from here instead of asking
// getComputedStyle on every repaint. Root values are cached per variable. Every write to the root's theme state goes
// through setRootVar / removeRootVar / setRootTheme, which clear the cache, so no caller invalidates by hand
// (check-arch bans direct writes elsewhere). Variables can derive from each other, so a write clears the whole cache.

const DEFAULT_FONT = 'Inter, system-ui, -apple-system, sans-serif'

const vals = new Map<string, string>()

/**
 * Value of a CSS variable ('--color-up'). On the document root (default) it is resolved once and kept until the next
 * root write. Other elements are read directly, because their value can also come from ancestors
 * (layout variables such as --price-w change on every pan).
 */
export function themeVar(name: string, el?: Element): string {
  const root = document.documentElement
  if (el && el !== root) return getComputedStyle(el).getPropertyValue(name).trim()
  let v = vals.get(name)
  if (v === undefined) {
    v = getComputedStyle(root).getPropertyValue(name).trim()
    vals.set(name, v)
  }
  return v
}

/** Sets a CSS variable on the document root and resets the cached theme values. */
export function setRootVar(name: string, value: string): void {
  document.documentElement.style.setProperty(name, value)
  vals.clear()
}

/** Removes a CSS variable override from the document root and resets the cached theme values. */
export function removeRootVar(name: string): void {
  document.documentElement.style.removeProperty(name)
  vals.clear()
}

/** Sets the colour mode (data-theme) on the document root and resets the cached theme values. */
export function setRootTheme(mode: string): void {
  document.documentElement.dataset.theme = mode
  vals.clear()
}

/** App font stack in effect (the --font-app variable applyFont sets). */
export const currentFontStack = (): string => themeVar('--font-app') || DEFAULT_FONT
