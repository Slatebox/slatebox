// What of a slate this person does not see on the canvas now, for whoever takes notes from it as they stand there: 3D
// (components/solid/liveSlate.mjs) and Copy (components/clipboard/copyLayer.mjs). A board shows such a note once it is answered.
import { hiddenNotes, leftOut } from './hiddenNotes.mjs'

/** The engine's own, on a note that a board on the canvas shows or hides. */
export const MARK = 'data-workshop-reveal'
/**
 * The ids of the notes this person does not see on the canvas: a board shows them once it is answered. Who may edit sees
 * them there (faint), and so here. forFile: a file is handed on, so whatever still waits stays out, whoever makes it.
 * What a style wrote out of such a note goes and comes with it, as on the canvas (hiddenNotes.mjs).
 */
export function unseenOn(v2, forFile) {
  const markOf = (id) => v2.nodes?.one?.(id)?.svgGroup?.node, held = hiddenNotes(v2), out = new Set(forFile ? leftOut(v2) : [])
  for (const id of held) if (!markOf(id)?.hasAttribute(MARK)) out.add(id)
  for (const el of v2.element?.querySelectorAll?.(`[${MARK}][opacity]`) ?? []) if (Number(el.getAttribute('opacity')) === 0) out.add(el.getAttribute('data-node-id'))
  const inFull = (id) => { const el = markOf(id); return el?.hasAttribute(MARK) && Number(el.getAttribute('opacity') ?? 1) === 1 }
  if (![...held].every(inFull)) for (const id of leftOut(v2)) if (!held.has(id)) out.add(id)
  return out
}
