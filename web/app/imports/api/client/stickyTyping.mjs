// A sticky note grows while its words are typed, so none of them ever hang over its edge or its curl. The engine opens a
// box for the words (".sb-inline-editor") the size of the note and grows the note once they are kept; until then this
// draws the note, and that box, as tall as the words need. Only what is drawn changes: the note's own height is put
// back in its options at once, so nothing is sent, saved or undone for it, and the engine fits it when the words are kept.
import { isStickyShape } from '../common/sticky-shape.mjs'

const EDITOR = 'sb-inline-editor'
const ROOM = 14 // above and below the words together, as the engine leaves it (Node.fitHeightToText)
const grown = new WeakMap() // the words' box → the note drawn taller for it, and its own height

const noteOf = (box) => {
  for (const slate of globalThis.__slateboxInstances ?? []) {
    if (!slate?.element?.contains?.(box)) continue
    return slate.nodes?.allNodes?.find((node) => node.svgGroup?.node?.contains(box)) ?? null
  }
  return null
}

const draw = (node, height, own) => {
  node.setSize(node.options.width, height)
  node.options.height = own
}

/** The note, and the box its words are typed in, as tall as the words now need: never shorter than the note is. */
export function growForWords(node, box) {
  if (!isStickyShape(node?.options) || !(node.options.height > 0)) return
  const own = node.options.height
  const before = grown.get(box)?.drawn ?? own
  // The words' lines break and sit as the note draws them afterward (its room at the sides, lines 1.3 apart).
  const [left, right] = { left: [5, 9], right: [9, 5] }[node.options.textXAlign] ?? [ROOM / 2, ROOM / 2]
  box.style.padding = `${ROOM / 2}px ${right}px ${ROOM / 2}px ${left}px`
  box.style.lineHeight = String(Number(node.options.lineHeight) || 1.3)
  box.style.height = 'auto'
  const needed = Math.max(own, Math.ceil(box.offsetHeight))
  box.style.height = `${needed}px`
  box.parentNode?.setAttribute?.('height', String(needed))
  if (needed === before) return
  draw(node, needed, own)
  grown.set(box, { node, drawn: needed })
}

/** The note at its own height again, just before its words are kept (the engine then fits it) or let go. */
export function settleWords(box) {
  const held = grown.get(box)
  if (!held) return
  grown.delete(box)
  if (held.node.svgGroup && !held.node._removed) draw(held.node, held.node.options.height, held.node.options.height)
}

if (globalThis.document?.addEventListener) {
  const on = (type, act) => document.addEventListener(type, (event) => {
    if (event.target?.classList?.contains(EDITOR)) act(event.target, event)
  }, true) // before the box's own listeners, which keep the words
  const grow = (box) => { const node = noteOf(box); if (node) growForWords(node, box) }
  on('focus', grow)
  on('input', grow)
  on('blur', settleWords)
  on('keydown', (box, event) => {
    if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey && !event.repeat)) settleWords(box)
  })
}
