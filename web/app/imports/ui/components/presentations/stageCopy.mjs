import { hiddenNotes, withoutHidden } from '../../common/hiddenNotes.mjs'
import { waitsForPhoto } from '../../../api/common/design/empty-place.mjs'
import { playableDeck } from './presentationBake.mjs'
import { forgetting } from './untold.mjs'

// The copy of a slate the live stage plays (never saved back): every note on the canvas, the notes
// a board draws (its lanes and cards) included. The saved document leaves those out (the engine's
// isDerivedNode: a board redraws them from its own model), so a copy made for saving would show a
// kept deck's board steps as empty space. → JSON string, or null.
export function stageCopy(slate) {
  return cleanCopy(copyOf(slate), slate)
}
/**
 * The last gate before the stage (BasePresent stageJSON): the copy it is given (JSON string, or null), whoever made it and
 * whenever, without the notes a board on this slate hides now, and without the words of a design's places that still wait for
 * a photo. A copy that has none of them comes back as it is.
 */
export function cleanCopy(copy, slate) {
  return withoutHiddenNotes(withoutPlaceWords(copy), slate)
}
function withoutPlaceWords(copy) {
  if (typeof copy === 'string' && !copy.includes('"slot":"picture"')) return copy
  const json = typeof copy === 'string' ? JSON.parse(copy) : copy, says = ({ options } = {}) => Boolean(options?.text) && waitsForPhoto(options)
  if (!json?.nodes?.some(says)) return copy
  const nodes = json.nodes.map((node) => (says(node) ? { ...node, options: { ...node.options, text: '', textSet: undefined } } : node))
  return typeof copy === 'string' ? JSON.stringify({ ...json, nodes }) : { ...json, nodes }
}
function withoutHiddenNotes(copy, slate) {
  if (!copy || !hiddenNotes(slate).size) return copy ?? null
  // A note a board still hides (common/hiddenNotes.mjs) is an empty place here, with no line to it: nothing on the stage
  // would hide it, and the steps are framed with its place, so nothing moves when it is answered during the talk.
  const json = typeof copy === 'string' ? JSON.parse(copy) : copy, kept = new Map(withoutHidden(json, slate).nodes.map((node) => [node.options.id, node]))
  return JSON.stringify({ ...json, nodes: json.nodes.map((node) => kept.get(node.options.id) ?? placeOf(node.options)) })
}
const placeOf = ({ id, xPos, yPos, width, height }) => ({ options: { id, xPos, yPos, width, height, text: '', backgroundColor: 'transparent', borderWidth: 0, opacity: 0 }, relationships: { associations: [] } })
/** A followed deck's steps (they carry no look of their own) on the live canvas, over this page's own copy of the slate. → { slateJSON, deck }, or null */
export function stageOf(slate, viewpoints) {
  const slateJSON = stageCopy(slate)
  const deck = slateJSON && playableDeck({ viewpoints, slateJSON })
  return deck ? { slateJSON, deck } : null
}
/** What the player is told of a talk that has steps and no direction (deckLook): those steps, on the live canvas. → { slateJSON, look }, or null */
export function stageLook(slate, viewpoints) {
  const staged = stageOf(slate, viewpoints)
  return staged && { slateJSON: staged.slateJSON, look: { deck: staged.deck, direction: null, style: staged.deck.style } }
}
/** The look of the slate's automatic sequence, for steps kept without one: what the stage plays is made anew, from those steps. */
export function lookOn(slate, look, steps) {
  return look && steps.length ? { ...look, ...(look.deck && { deck: stageOf(slate, steps)?.deck ?? null }) } : look
}
/**
 * A live talk's deck on a page that opens it now, its presenter's back from a reload or a follower's: the steps it was
 * started with. A note a board hides by now is in none of its lines, as on a page open since then (prepareSlateSurface.js retakeStage).
 */
export function ledAgain(slate, deck) {
  const hidden = hiddenNotes(slate)
  return hidden.size ? forgetting((slate?.v2 ?? slate).nodes.allNodes, hidden)(deck) : deck
}
function copyOf(slate) {
  const engine = slate?.v2 ?? slate
  try {
    if (typeof engine?.exportJSON === 'function' && typeof engine.isDerivedNode === 'function' && Array.isArray(engine.nodes?.allNodes)) {
      // The engine's own export, asked to keep every note: the board's notes as they are drawn now.
      const everyNote = Object.create(engine, { isDerivedNode: { value: () => false } })
      return engine.exportJSON.call(everyNote, engine.nodes.allNodes)
    }
    return slate?.exportJSON?.() ?? null
  } catch {
    try { return slate?.exportJSON?.() ?? null } catch { return null }
  }
}

/**
 * Waits until the engine draws every note of `ids` (a reveal's bars arriving over the relay), checking every `delay`
 * ms at most `tries` times while `alive()`. → true once it does, false when it gave up.
 */
export async function whenDrawn(engine, ids, { tries = 40, delay = 150, alive = () => true } = {}) {
  const want = [...new Set((ids || []).map(String))]
  if (!want.length) return false
  for (let i = 0; i <= tries && alive(); i += 1) {
    if (want.every((id) => engine?.nodes?.one?.(id))) return true
    // eslint-disable-next-line no-await-in-loop -- one look at a time, a short wait between
    if (i < tries) await new Promise((resolve) => { setTimeout(resolve, delay) })
  }
  return false
}

/** Whether two snapshot origins ({ left, top, width, height }) are the same, to the pixel. */
export function sameOrient(a, b) {
  if (!a || !b) return false
  return ['left', 'top', 'width', 'height'].every((k) => Math.abs((Number(a[k]) || 0) - (Number(b[k]) || 0)) < 1)
}

/** Whether a stage copy (JSON string) lacks any of these notes (a board's lanes drawn since). */
export function missingNotes(copy, ids) {
  try {
    const have = new Set((JSON.parse(copy).nodes || []).map((node) => String(node?.options?.id)))
    return ids.some((id) => !have.has(String(id)))
  } catch {
    return false
  }
}
