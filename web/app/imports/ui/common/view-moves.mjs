// Whether a person moved the view while the agent draws (wheel, drag, pinch, keys, the zoom bar): then the finished
// drawing leaves it where they put it. A view that changed because the canvas changed its size (a panel closed), or
// because the page itself showed the drawing, is not a person's move.
import { sameView } from '../../api/common/fit-clear.mjs'

const EVENTS = ['pointerdown', 'pointerup', 'wheel', 'keydown']
/** Notes that come this long after the last one belong to a new drawing. */
export const NEW_DRAWING_MS = 30000

export function watchView({ view, size, target, now = Date.now, later = (check) => setTimeout(check, 250) }) {
  let moved = false, shown = 0, last = -Infinity, down = null
  const at = () => ({ view: view(), size: size(), shown })
  const compare = (before) => {
    if (!before?.view || before.shown !== shown) return
    const after = at()
    if (after.view && before.size?.width === after.size?.width && before.size?.height === after.size?.height && !sameView(before.view, after.view)) moved = true
  }
  const heard = ({ type }) => {
    const before = type === 'pointerup' && down ? down : at()
    down = type === 'pointerdown' ? before : null
    if (type !== 'pointerdown') later(() => compare(before))
  }
  for (const name of EVENTS) target.addEventListener(name, heard, { capture: true, passive: true })
  return {
    /** A note has arrived. */
    note() { if (now() - last > NEW_DRAWING_MS) moved = false; last = now() },
    moved: () => moved,
    /** The page sets the view itself. */
    show(set) { shown += 1; set() },
    stop() { for (const name of EVENTS) target.removeEventListener(name, heard, { capture: true }) },
  }
}
