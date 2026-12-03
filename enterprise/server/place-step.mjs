// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Add as step" (Agent places): a note on the slate, such as the linked note a "Make a Gamma version"
// result lands as, added as one more step at the end of the person's own latest presentation of the
// slate. The step frames that note, the way a camera step over the slate frames what it names
// (presentationBake.cameraDeck), and is appended both to the deck that plays (a kept deck, when the
// presentation wears a style) and to its saved steps, so speaker notes stay with their steps.
import { cameraDeck, isBakedDeck } from '/imports/ui/components/presentations/presentationBake.mjs'

export const STEP_LIMITS = Object.freeze({ steps: 200 })

const idOf = (node) => (node?.options?.id == null ? '' : String(node.options.id))

/**
 * The change to a presentation row that adds nodeId as its last step, or why not.
 * → { set, step, steps } (step: the new step's number, from 1), { already: step } when that note is a
 *   step of its own already, { missing: true } when the slate has no such note, { full: true } at the limit.
 */
export function withNoteStep(row, slate, nodeId) {
  const nodes = Array.isArray(slate?.nodes) ? slate.nodes : []
  if (typeof nodeId !== 'string' || !nodes.some((node) => idOf(node) === nodeId)) return { missing: true }
  const points = Array.isArray(row?.viewpoints) ? row.viewpoints : []
  const own = points.findIndex((point) => Array.isArray(point?.nodeIds) && point.nodeIds.length === 1 && String(point.nodeIds[0]) === nodeId)
  if (own >= 0) return { already: own + 1 }
  if (points.length >= STEP_LIMITS.steps) return { full: true }
  const point = { nodeIds: [nodeId], narrative: '', duration: 3200 }
  const set = { viewpoints: [...points, point] }
  if (isBakedDeck(row?.deck)) {
    const [step] = cameraDeck(slate, [point]).steps
    if (step) set.deck = { ...row.deck, steps: [...row.deck.steps, step] }
  }
  return { set, step: points.length + 1, steps: points.length + 1 }
}
