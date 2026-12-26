// Whether presentations have sound here, what this browser remembers of it, and how a page fetches what it takes
// (docs/presentation-sound.md). All a silent presentation loads of sound is this file and its button: the music, the effects and
// the player come once somebody turns the sound on.
import { soundHere } from '../../../api/common/talk-sound-flag.mjs'

export { soundHere }
export const loadTalkSound = () => import('./sound/talk.mjs')

const KEY = 'slatebox:talk-sound', MOST = 200
const all = (store) => { try { const kept = JSON.parse(store?.getItem(KEY) || '{}'); return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {} } catch { return {} } }
const here = () => { try { return globalThis.window?.localStorage ?? null } catch { return null } }
/** What this browser knows of a slate's sound: { heard: somebody here turned it on or unmuted it, muted: they muted it }, or null. */
export function soundMemory(shareId, store = here()) { const mine = all(store)[shareId]; return mine && typeof mine === 'object' ? { heard: mine.heard === true, muted: mine.muted === true } : null }
export function rememberSound(shareId, change, store = here()) {
  try {
    const { [shareId]: mine = {}, ...others } = all(store)
    // the last slates only
    store?.setItem(KEY, JSON.stringify(Object.fromEntries([...Object.entries(others), [shareId, { ...mine, ...change }]].slice(-MOST))))
  } catch { /* for this visit, then */ }
}
