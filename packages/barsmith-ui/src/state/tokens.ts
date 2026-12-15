// Semantic colour constants for data that must be stored as a literal (drawings, indicator defaults, canvas defaults).
// Values mirror the :root palette in styles.css; UI chrome must use var(--c-*) instead.
export const COLOR = {
  accent: '#2962ff',
  up: '#089981',
  down: '#f23645',
  warn: '#f5c542',
  orange: '#ff9800',
  muted: '#787b86',
  raised: '#1c1c1c',
  white: '#ffffff',
  green: '#4caf50',
  cyan: '#00bcd4',
  purple: '#9c27b0'
} as const
