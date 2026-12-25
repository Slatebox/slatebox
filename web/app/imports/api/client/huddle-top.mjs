// Where the call's row of tiles begins, kept on the page for the bottom-left corner dock, which stacks above it.
import { DOCK_MOVE, HUDDLE_TOP_VAR } from '../common/corner-dock.mjs'
import { shownBox } from './shown-box.mjs'

/**
 * → place(): measures the row and tells the dock, only when something changed. Hidden (0 by 0 at the window's top), the
 * row takes no room: the dock would go off the top of the screen.
 */
export function huddleTop(tiles, win = globalThis.window) {
  const root = win.document.documentElement
  let last = ''
  return () => {
    const box = shownBox(tiles, { win })
    const at = box ? `${Math.round(box.top)}/${Math.round(box.right)}/${win.innerHeight}` : 'hidden'
    if (at === last) return
    last = at
    if (box) root.style.setProperty(HUDDLE_TOP_VAR, `${Math.max(0, Math.round(win.innerHeight - box.top))}px`)
    else root.style.removeProperty(HUDDLE_TOP_VAR)
    win.dispatchEvent(new win.Event(DOCK_MOVE))
  }
}
