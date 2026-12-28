// A picture added from the conversation is seen where the person looks: the only thing on the slate stands in the middle at its own
// size, and one beside the notes brings the view to it only when it is out of sight. What the conversation covers is not in sight.
import { inClear, showPage } from './showPage.mjs'

const WAIT = 4000, LOOK = 60, AIR = 24, LEAST = 0.05
const notesOf = (slate) => slate?.v2?.nodes?.allNodes ?? slate?.nodes?.allNodes
const boxOf = (o) => ({ x: Number(o?.x ?? o?.xPos), y: Number(o?.y ?? o?.yPos), width: Number(o?.width), height: Number(o?.height) })

/** Whether nothing is on the slate this page has open; false where that is not known. */
export const nothingOn = (slate) => notesOf(slate)?.length === 0

// what lies over the canvas's right side and foot, on the screen (Canvas.jsx writes both)
function coveredBy(engine) {
  const at = engine.element?.getBoundingClientRect?.(), css = getComputedStyle(document.documentElement)
  const edge = (name) => parseFloat(css.getPropertyValue(name)) || 0
  return at ? { right: Math.max(0, at.right - (window.innerWidth - edge('--sb-canvas-right'))), foot: Math.max(0, at.bottom - (window.innerHeight - edge('--sb-canvas-bottom'))) } : { right: 0, foot: 0 }
}

/** Brings the note `id` into sight once this page has drawn it. alone: nothing else was on the slate. → whether the view moved. */
export async function showAdded(slate, id, { alone = false, wait = WAIT } = {}) {
  const engine = slate?.v2
  if (!engine?.element || !id) return false
  const find = () => notesOf(slate)?.find((node) => (node.id ?? node.options?.id) === id)
  for (const until = Date.now() + wait; !find() && Date.now() < until;) await new Promise((next) => { setTimeout(next, LOOK) })
  const box = boxOf(find()?.options)
  if (!Object.values(box).every(Number.isFinite) || !(box.width > 0)) return false
  const { right, foot } = coveredBy(engine), zoom = engine.getZoom?.() || 1
  // (what is covered is added to the note's box: then it must be clear of it)
  if (!alone && inClear(engine, { ...box, width: box.width + right / zoom, height: box.height + foot / zoom })) return false
  // as wide as the part left of what is covered, so it stands in the middle of that part
  const { clientWidth: wide, clientHeight: high } = engine.element, most = Math.min(alone ? 1 : Math.min(1, zoom), Math.max(LEAST, (wide - right - 2 * AIR) / box.width), Math.max(LEAST, (high - foot - 2 * AIR) / box.height))
  showPage(engine, { ...box, width: box.width + right / most }, { max: most, foot })
  return true
}
