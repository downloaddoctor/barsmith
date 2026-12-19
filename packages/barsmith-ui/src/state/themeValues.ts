// Resolved theme values kept in one place: canvas painters read colours and the font from here instead of asking
// getComputedStyle on every repaint. Every theme change (mode, accent, surfaces, editor colours, font) calls
// invalidateThemeValues(), so the next read resolves the variable once and keeps it until the next change.

const vals = new Map<string, string>()

// App font stack in effect (same string as --font-app); set by applyFont
let fontStack = 'Inter, system-ui, -apple-system, sans-serif'

export const currentFontStack = (): string => fontStack

export function setFontStack(stack: string): void {
  fontStack = stack
  vals.clear()
}

/** Call after any change to the theme variables on the document root. */
export function invalidateThemeValues(): void {
  vals.clear()
}

/** Value of a CSS variable ('--color-up'); resolved against `el` on the first read after a theme change. */
export function themeVar(name: string, el: Element = document.documentElement): string {
  let v = vals.get(name)
  if (v === undefined) {
    v = getComputedStyle(el).getPropertyValue(name).trim()
    vals.set(name, v)
  }
  return v
}
