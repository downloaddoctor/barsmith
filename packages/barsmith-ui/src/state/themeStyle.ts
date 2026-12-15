import { local } from '../data'
import { DEFAULT_CANVAS_SETTINGS } from './types'
import type { CanvasSettings } from './types'

export const SYN_KEYS = ['fn', 'kw', 'num', 'str', 'com', 'lit', 'const'] as const
export type SynKey = (typeof SYN_KEYS)[number]

export const SYN_LABELS: Record<SynKey, string> = {
  fn: 'Functions',
  kw: 'Keywords',
  num: 'Numbers',
  str: 'Strings',
  com: 'Comments',
  lit: 'Literals',
  const: 'Constants'
}

export type ThemeMode = 'dark' | 'light'
export type ThemeName = ThemeMode

// The built-in palette (null template = styles.css). Kept here so no component carries its own copy; keep in sync with styles.css :root.
export const BUILT_IN: Record<
  ThemeMode,
  { bg: string; accent: string; syn: Record<string, string> }
> = {
  dark: {
    bg: '#000000',
    accent: '#2962ff',
    syn: {
      fn: '#dcdcaa',
      kw: '#c586c0',
      num: '#b5cea8',
      str: '#ce9178',
      com: '#6a9955',
      lit: '#569cd6',
      const: '#4fc1ff'
    }
  },
  light: {
    bg: '#ffffff',
    accent: '#2962ff',
    syn: {
      fn: '#795e26',
      kw: '#af00db',
      num: '#098658',
      str: '#a31515',
      com: '#008000',
      lit: '#0000ff',
      const: '#0070c1'
    }
  }
}

// Editor (syntax) colours: independent of the accent / surface theme.
export type EditorStyle = Record<SynKey, string>

export interface EditorTemplate {
  id: string
  name: string
  style: EditorStyle | null
}

const ed = (v: string[]): EditorStyle => ({
  fn: v[0],
  kw: v[1],
  num: v[2],
  str: v[3],
  com: v[4],
  lit: v[5],
  const: v[6]
})

// null style = the built-in dark/light syntax palette.
export const EDITOR_TEMPLATES: EditorTemplate[] = [
  { id: 'default', name: 'Default', style: null },
  {
    id: 'monokai',
    name: 'Monokai',
    style: ed(['#a6e22e', '#f92672', '#ae81ff', '#e6db74', '#75715e', '#66d9ef', '#fd971f'])
  },
  {
    id: 'dracula',
    name: 'Dracula',
    style: ed(['#50fa7b', '#ff79c6', '#bd93f9', '#f1fa8c', '#6272a4', '#8be9fd', '#ffb86c'])
  },
  {
    id: 'nord',
    name: 'Nord',
    style: ed(['#88c0d0', '#81a1c1', '#b48ead', '#a3be8c', '#616e88', '#5e81ac', '#8fbcbb'])
  },
  {
    id: 'solarized',
    name: 'Solarized',
    style: ed(['#268bd2', '#859900', '#d33682', '#2aa198', '#657b83', '#6c71c4', '#cb4b16'])
  },
  {
    id: 'github',
    name: 'GitHub',
    style: ed(['#d2a8ff', '#ff7b72', '#79c0ff', '#a5d6ff', '#8b949e', '#ffa657', '#7ee787'])
  },
  {
    id: 'onedark',
    name: 'One Dark',
    style: ed(['#61afef', '#c678dd', '#d19a66', '#98c379', '#5c6370', '#56b6c2', '#e5c07b'])
  },
  {
    id: 'tokyonight',
    name: 'Tokyo Night',
    style: ed(['#7aa2f7', '#bb9af7', '#ff9e64', '#9ece6a', '#565f89', '#7dcfff', '#e0af68'])
  },
  {
    id: 'gruvbox',
    name: 'Gruvbox',
    style: ed(['#fabd2f', '#fb4934', '#d3869b', '#b8bb26', '#928374', '#83a598', '#fe8019'])
  },
  {
    id: 'catppuccin',
    name: 'Catppuccin',
    style: ed(['#89b4fa', '#cba6f7', '#fab387', '#a6e3a1', '#6c7086', '#94e2d5', '#f9e2af'])
  },
  {
    id: 'ayu',
    name: 'Ayu',
    style: ed(['#ffb454', '#ff8f40', '#d2a6ff', '#aad94c', '#626a73', '#59c2ff', '#e6b673'])
  },
  {
    id: 'nightowl',
    name: 'Night Owl',
    style: ed(['#82aaff', '#c792ea', '#f78c6c', '#ecc48d', '#637777', '#7fdbca', '#addb67'])
  }
]

// Accent + app surface colours (what VS Code calls the colour theme). Surfaces are per mode.
export interface Surface {
  bg: string
  raised: string
  border: string
  line: string
  hover: string
}

export interface AccentStyle {
  accent: string
  dark?: Surface
  light?: Surface
}

export interface AccentTemplate {
  id: string
  name: string
  style: AccentStyle | null
}

const sf = (bg: string, raised: string, border: string, line: string, hover: string): Surface => ({
  bg,
  raised,
  border,
  line,
  hover
})

export const ACCENT_TEMPLATES: AccentTemplate[] = [
  { id: 'default', name: 'Default', style: null },
  {
    id: 'midnight',
    name: 'Midnight',
    style: {
      accent: '#3b82f6',
      dark: sf('#0b1020', '#161d33', '#232c47', '#1a2238', '#1d2640'),
      light: sf('#f5f8ff', '#e8eefc', '#d3ddf3', '#e2e9f8', '#e8eefc')
    }
  },
  {
    id: 'forest',
    name: 'Forest',
    style: {
      accent: '#22a559',
      dark: sf('#08120d', '#13201a', '#1f3328', '#16261e', '#1a2c22'),
      light: sf('#f5fbf7', '#e5f3ea', '#cfe5d7', '#dcede3', '#e5f3ea')
    }
  },
  {
    id: 'sunset',
    name: 'Sunset',
    style: {
      accent: '#f97316',
      dark: sf('#140c08', '#241710', '#3a2418', '#2a1b12', '#2f1e14'),
      light: sf('#fffaf5', '#fdeedf', '#f3d9c2', '#f8e5d3', '#fdeedf')
    }
  },
  {
    id: 'violet',
    name: 'Violet',
    style: {
      accent: '#8b5cf6',
      dark: sf('#0d0a18', '#1a1530', '#2a2248', '#1f1a38', '#241e40'),
      light: sf('#faf8ff', '#efe9fd', '#ddd2f6', '#e7dffa', '#efe9fd')
    }
  },
  {
    id: 'rose',
    name: 'Rose',
    style: {
      accent: '#e11d6a',
      dark: sf('#150a10', '#261320', '#3d1f33', '#2c1624', '#321a29'),
      light: sf('#fff7fa', '#fde8f0', '#f4cfdd', '#f9dde8', '#fde8f0')
    }
  },
  {
    id: 'ocean',
    name: 'Ocean',
    style: {
      accent: '#06b6d4',
      dark: sf('#07141a', '#112630', '#1b3a47', '#14242d', '#183039'),
      light: sf('#f4fcfe', '#e0f4f8', '#c5e6ee', '#d6eef4', '#e0f4f8')
    }
  },
  {
    id: 'slate',
    name: 'Slate',
    style: {
      accent: '#6366f1',
      dark: sf('#0f1115', '#1a1d24', '#2a2f3a', '#1e222a', '#232832'),
      light: sf('#f8fafc', '#eef1f5', '#dbe0e8', '#e5e9ef', '#eef1f5')
    }
  },
  {
    id: 'crimson',
    name: 'Crimson',
    style: {
      accent: '#ef4444',
      dark: sf('#140808', '#241212', '#3b1c1c', '#2a1515', '#301818'),
      light: sf('#fff6f6', '#fde6e6', '#f4cccc', '#f9dada', '#fde6e6')
    }
  },
  {
    id: 'amber',
    name: 'Amber',
    style: {
      accent: '#f59e0b',
      dark: sf('#131008', '#221d10', '#392f18', '#2a2413', '#302917'),
      light: sf('#fffcf2', '#fcf3d9', '#f1e2b3', '#f6ebc7', '#fcf3d9')
    }
  },
  {
    id: 'graphite',
    name: 'Graphite',
    style: {
      accent: '#a1a1aa',
      dark: sf('#111111', '#1c1c1c', '#2e2e2e', '#222222', '#262626'),
      light: sf('#fafafa', '#f0f0f0', '#dcdcdc', '#e8e8e8', '#f0f0f0')
    }
  },
  {
    id: 'mint',
    name: 'Mint',
    style: {
      accent: '#14b8a6',
      dark: sf('#08130f', '#12221c', '#1d352c', '#16271f', '#1a2d25'),
      light: sf('#f4fdfa', '#dff6f0', '#c3e8de', '#d3f0e8', '#dff6f0')
    }
  }
]

// App font. css = Google Fonts family spec loaded on demand (the service worker caches it for offline);
// null = already available (Inter is imported in styles.css, system needs no download).
export interface FontTemplate {
  id: string
  name: string
  family: string
  css: string | null
  note: string
}

export const FONT_TEMPLATES: FontTemplate[] = [
  { id: 'inter', name: 'Inter', family: 'Inter', css: null, note: 'Neutral UI sans (default)' },
  {
    id: 'roboto',
    name: 'Roboto',
    family: 'Roboto',
    css: 'Roboto:wght@400;500;700',
    note: 'Compact, familiar'
  },
  {
    id: 'plex',
    name: 'IBM Plex Sans',
    family: 'IBM Plex Sans',
    css: 'IBM+Plex+Sans:wght@400;500;600;700',
    note: 'Technical, clear numerals'
  },
  {
    id: 'manrope',
    name: 'Manrope',
    family: 'Manrope',
    css: 'Manrope:wght@400;500;600;700',
    note: 'Modern geometric'
  },
  {
    id: 'dmsans',
    name: 'DM Sans',
    family: 'DM Sans',
    css: 'DM+Sans:wght@400;500;600;700',
    note: 'Clean minimal'
  },
  {
    id: 'jetbrains',
    name: 'JetBrains Mono',
    family: 'JetBrains Mono',
    css: 'JetBrains+Mono:wght@400;500;700',
    note: 'Monospace, aligned digits'
  },
  { id: 'system', name: 'System UI', family: '', css: null, note: 'Native OS font, no download' }
]

const FONT_KEY = 'themeFont'

// Shared by the app font and the editor font: one stylesheet link and one stored id per slot.
function syncFontLink(linkId: string, css: string | null): void {
  let link = document.getElementById(linkId) as HTMLLinkElement | null
  if (css) {
    const href = 'https://fonts.googleapis.com/css2?family=' + css + '&display=swap'
    if (!link) {
      link = document.createElement('link')
      link.id = linkId
      link.rel = 'stylesheet'
      document.head.appendChild(link)
    }
    if (link.href !== href) link.href = href
  } else if (link) {
    link.remove()
  }
}

function pickFontId(key: string, list: { id: string }[], fallback: string): string {
  const v = local.getString(key, '')
  return list.some((f) => f.id === v) ? v : fallback
}

function saveFontId(key: string, id: string, def: string): void {
  if (id === def) local.remove(key)
  else local.setString(key, id)
}

export const loadFontId = (): string => pickFontId(FONT_KEY, FONT_TEMPLATES, 'inter')

/** Applies the app font (--font-app on the root), loads its stylesheet if needed and persists the choice. */
export function applyFont(id: string): void {
  const t = FONT_TEMPLATES.find((f) => f.id === id) ?? FONT_TEMPLATES[0]
  const stack = (t.family ? "'" + t.family + "', " : '') + 'system-ui, -apple-system, sans-serif'
  document.documentElement.style.setProperty('--font-app', stack)
  syncFontLink('barsmith-font', t.css)
  // Canvas text reads the computed font, so repaint once the face is ready.
  if (t.family && document.fonts) {
    document.fonts
      .load('400 12px "' + t.family + '"')
      .then(() => window.dispatchEvent(new Event('resize')))
      .catch(() => {})
  } else {
    window.dispatchEvent(new Event('resize'))
  }
  saveFontId(FONT_KEY, id, 'inter')
}

// Code editor font (script editor only). Ligature fonts work because textarea and highlight layer share the face.
export type EditorFont = FontTemplate

export const EDITOR_FONTS: EditorFont[] = [
  {
    id: 'default',
    name: 'System mono',
    family: '',
    css: null,
    note: 'Native monospace, no download'
  },
  {
    id: 'fira',
    name: 'Fira Code',
    family: 'Fira Code',
    css: 'Fira+Code:wght@400;500;700',
    note: 'Ligatures: => != >='
  },
  {
    id: 'jetbrains',
    name: 'JetBrains Mono',
    family: 'JetBrains Mono',
    css: 'JetBrains+Mono:wght@400;500;700',
    note: 'Tall x-height, ligatures'
  },
  {
    id: 'cascadia',
    name: 'Cascadia Code',
    family: 'Cascadia Code',
    css: 'Cascadia+Code:wght@400;500;700',
    note: 'Windows Terminal look'
  },
  {
    id: 'sourcecode',
    name: 'Source Code Pro',
    family: 'Source Code Pro',
    css: 'Source+Code+Pro:wght@400;500;700',
    note: 'Adobe, very readable'
  },
  {
    id: 'plexmono',
    name: 'IBM Plex Mono',
    family: 'IBM Plex Mono',
    css: 'IBM+Plex+Mono:wght@400;500;700',
    note: 'Technical, sharp'
  },
  {
    id: 'robotomono',
    name: 'Roboto Mono',
    family: 'Roboto Mono',
    css: 'Roboto+Mono:wght@400;500;700',
    note: 'Neutral, compact'
  },
  {
    id: 'inconsolata',
    name: 'Inconsolata',
    family: 'Inconsolata',
    css: 'Inconsolata:wght@400;500;700',
    note: 'Narrow, classic'
  },
  {
    id: 'ubuntumono',
    name: 'Ubuntu Mono',
    family: 'Ubuntu Mono',
    css: 'Ubuntu+Mono:wght@400;700',
    note: 'Narrow, friendly'
  }
]

const EDITOR_FONT_KEY = 'themeEditorFont'

export const loadEditorFontId = (): string => pickFontId(EDITOR_FONT_KEY, EDITOR_FONTS, 'default')

/** Applies the editor font (--font-editor on the root), loads its stylesheet if needed and persists the choice. */
export function applyEditorFont(id: string): void {
  const t = EDITOR_FONTS.find((f) => f.id === id) ?? EDITOR_FONTS[0]
  const stack = (t.family ? "'" + t.family + "', " : '') + 'ui-monospace, Consolas, monospace'
  document.documentElement.style.setProperty('--font-editor', stack)
  syncFontLink('barsmith-editor-font', t.css)
  saveFontId(EDITOR_FONT_KEY, id, 'default')
}

const ACCENT_KEY = 'themeAccent'
const EDITOR_KEY = 'themeEditor'

export function loadAccentStyle(): AccentStyle | null {
  const v = local.getObject<AccentStyle, null>(ACCENT_KEY, null)
  return v && typeof v.accent === 'string' ? v : null
}

export function loadEditorStyle(): EditorStyle | null {
  const v = local.getObject<EditorStyle, null>(EDITOR_KEY, null)
  return v && SYN_KEYS.every((k) => typeof v[k] === 'string') ? v : null
}

const SURF_VARS: Record<keyof Surface, string[]> = {
  bg: ['--c-bg'],
  raised: ['--c-raised'],
  border: ['--c-border'],
  line: ['--c-line'],
  hover: ['--c-hover2', '--c-line2']
}
const ALL_SURF_VARS = Object.values(SURF_VARS).flat()

/** Applies (or clears) accent + surface overrides for the active mode on the document root. */
export function applyAccentStyle(s: AccentStyle | null, mode: ThemeMode): void {
  const st = document.documentElement.style
  for (const n of ['--c-accent', ...ALL_SURF_VARS]) st.removeProperty(n)
  if (s) {
    st.setProperty('--c-accent', s.accent)
    const surf = s[mode]
    if (surf) {
      for (const k of Object.keys(SURF_VARS) as (keyof Surface)[]) {
        for (const n of SURF_VARS[k]) st.setProperty(n, surf[k])
      }
    }
  }
  if (s) local.setObject(ACCENT_KEY, s, 150)
  else local.remove(ACCENT_KEY)
}

/** Applies (or clears) the editor syntax colour overrides. */
export function applyEditorStyle(s: EditorStyle | null): void {
  const st = document.documentElement.style
  for (const k of SYN_KEYS) st.removeProperty('--c-syn-' + k)
  if (s) for (const k of SYN_KEYS) st.setProperty('--c-syn-' + k, s[k])
  if (s) local.setObject(EDITOR_KEY, s, 150)
  else local.remove(EDITOR_KEY)
}

const cssVar = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()

/** Colours currently in effect: the starting point when the user begins a custom theme. */
export function currentSurface(): Surface {
  return {
    bg: cssVar('--c-bg'),
    raised: cssVar('--c-raised'),
    border: cssVar('--c-border'),
    line: cssVar('--c-line'),
    hover: cssVar('--c-hover2')
  }
}

export function currentAccent(mode: ThemeMode): AccentStyle {
  return { accent: cssVar('--c-accent'), [mode]: currentSurface() }
}

export function currentEditor(): EditorStyle {
  const out = {} as EditorStyle
  for (const k of SYN_KEYS) out[k] = cssVar('--c-syn-' + k)
  return out
}

// Canvas settings are stored per theme, so light and dark each keep their own background, grid, alert line colours...
export const THEME_DEFAULTS: Record<ThemeName, CanvasSettings> = {
  dark: { ...DEFAULT_CANVAS_SETTINGS },
  light: {
    ...DEFAULT_CANVAS_SETTINGS,
    background: '#ffffff',
    gridColor: '#e6e8ee',
    textColor: '#131722',
    crosshairColor: '#434651',
    alertLinesColor: '#131722'
  }
}

// Colours that only belong to the other mode (or to an old default): a saved value equal to one of them is replaced by this mode's default on load.
const LEAKED: Record<ThemeName, Partial<Record<keyof CanvasSettings, string[]>>> = {
  light: {
    background: ['#000000'],
    gridColor: ['#1a1a1a', '#b2b5be'],
    textColor: ['#d1d4dc'],
    crosshairColor: ['#787b86'],
    alertLinesColor: ['#ffffff']
  },
  dark: {
    background: ['#ffffff'],
    gridColor: ['#b2b5be'],
    textColor: ['#131722'],
    crosshairColor: ['#434651'],
    alertLinesColor: ['#131722']
  }
}
export function dropLeaked(cs: CanvasSettings, t: ThemeName): CanvasSettings {
  const out: Record<string, unknown> = { ...cs }
  const defaults = THEME_DEFAULTS[t] as unknown as Record<string, unknown>
  for (const [key, bad] of Object.entries(LEAKED[t])) {
    if (bad && bad.includes(String(out[key]).toLowerCase())) {
      out[key] = defaults[key]
    }
  }
  return out as unknown as CanvasSettings
}
