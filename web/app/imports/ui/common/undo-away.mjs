// An undo or redo of a board's step while the page is offline (2026-12-27): it is always said, and the step stays.
//
// - What undoes such a step in the engine is a file of its own (undoRedo.hostSteps()). It is fetched early, once the page
//   is idle, and again when the line is back (undoPartEarly). Where it is not here all the same, the engine keeps the step
//   and says reason: 'not-loaded'; UndoRedoControls.jsx says it in words.
// - Where it is here, the board asks the server. Without a line that waited, in silence, until the line was back, and every
//   later undo waited behind it (useWorkshopOnCanvas): now it is refused for the moment (lineGone).
//
// MIT, no Meteor, no React (scripts/undo-away.test.mjs).
import { whenIdle } from './later-parts.mjs'

/** What a board step that can't be undone (or made again) right now says. */
export const undoAway = (back, offline) => {
  const what = `This move can't be ${back ? 'undone' : 'made again'}`
  return offline ? `${what} while you're offline. Try again when you're back.` : `${what} right now. Try again in a moment, or reload the page.`
}

/** How long an undo waits for a line that only blinked (a server that restarts). */
export const LINE_WAIT_MS = 4000

/** Whether the server can't be reached: at once where the browser says it is offline, else once the line stayed away. */
export async function lineGone({ connected, onLine = () => globalThis.navigator?.onLine !== false, wait = LINE_WAIT_MS, every = 100 }) {
  for (let waited = 0; !connected(); waited += every) {
    if (!onLine() || waited >= wait) return true
    await new Promise((resolve) => { setTimeout(resolve, every) })
  }
  return false
}

/** Have what an undo needs before anybody can need it: `get` answers what it fetched, or nothing. Returns a function that stops it. */
export function undoPartEarly(win, get) {
  let stop = () => {}
  const ask = async () => { if (await get()) stop() }
  const cancel = whenIdle(win, ask)
  win.addEventListener('online', ask)
  stop = () => { cancel(); win.removeEventListener('online', ask) }
  return stop
}
