// Window events that open lazy views. They live here so the rail and the phone nav can fire them without importing the view itself (which would pull it into the first chunk).
export const SHORTCUTS_EVENT = 'barsmith:shortcuts'
export const SYNC_EVENT = 'barsmith:sync'
