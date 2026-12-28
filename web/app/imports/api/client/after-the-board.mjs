// What nobody needs before a slate's notes are drawn comes after them (2026-12-28). On a slow phone the line is the whole wait: the
// page that says "did not load" (2 KB) came before the board, in a request of its own that every later one had to wait for.
// `boardLoaded` (Canvas.jsx) is no sign of the board: the chrome is drawn about a second before the notes are.
import { whenIdle } from '../../ui/common/later-parts.mjs'

/** Whether the slate stands: a note of it is drawn. null: it is known, and no note is drawn. A slate that holds none yet is no sign of an
 * empty one: every slate is so for a moment while its notes come (TEST 2026-12-28: this file's part came 0.4 to 1.2 s before the first note). */
function stands(win) {
  if (win.document?.querySelector?.('#slateCanvas [data-node-id]')) return true
  const nodes = win.document?.querySelector?.('#slateCanvas svg') ? win.slate?.v2?.nodes?.allNodes ?? win.slate?.nodes?.allNodes : null
  return Array.isArray(nodes) ? null : false
}

/**
 * Runs `run` once, when the browser is next idle after the slate stands; at once on a page that shows no slate. An empty slate, and one none
 * of whose notes is in sight, counts as standing `unseen` ms after it is known, and nothing waits longer than `limit` ms.
 * @returns {() => void} calls it off
 */
export function afterTheBoard(win, run, { every = 100, unseen = 3000, limit = 15000, idle = whenIdle } = {}) {
  if (!/^\/canvas\/./.test(win.location?.pathname ?? '')) { run(); return () => {} }
  const from = Date.now()
  let timer = null, off = null, known = null
  const look = () => {
    timer = null
    const now = Date.now(), is = stands(win)
    if (is === null) known ??= now
    if (is || (known !== null && now - known >= unseen) || now - from >= limit) off = idle(win, run)
    else timer = win.setTimeout(look, every)
  }
  look()
  return () => { if (timer !== null) win.clearTimeout(timer); off?.() }
}
