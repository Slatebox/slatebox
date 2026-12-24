// A slate of one or two notes, presented where 3D is on (docs/3d.md). It keeps the simple steps it always had (the whole
// slate, each note, the whole slate again: presentationPlan.mjs localPlan), made with no agent and at no cost. It wears no
// style, so what it plays on the live stage is the camera over its own notes, and its steps' words stand over the stage
// as they stand over the drawing. That stage is what its 3D needs. Where 3D is off, it plays its drawing as before.
import { isTrivialLayout } from './presentationPlan.mjs'
import { layoutNotes } from './presentationFraming.mjs'
import { isBakedDeck, ownNotesOf } from './presentationBake.mjs'

/** The look of such a talk (currentPresentation.deckLook): the live stage, and nothing worn. */
export const SMALL_LOOK = Object.freeze({ stage: true, direction: null, style: null })

/** Whether a slate, as the page measured it, is that small: one note or two. An empty one has nothing to present. */
export const smallLayout = (layout) => isTrivialLayout(layout) && layoutNotes(layout).size > 0

const parsed = (json) => { if (typeof json !== 'string') return json; try { return JSON.parse(json) } catch { return null } }
/** The same of a slate ({ options, nodes }, or its JSON): its own notes, a worn style's aside. */
export function smallSlate(slate) {
  const doc = parsed(slate)
  const nodes = Array.isArray(doc?.nodes) ? ownNotesOf(doc).filter((node) => node.options.id != null).map((node) => ({ nodeId: String(node.options.id) })) : []
  return smallLayout({ nodes })
}

/** Whether a kept presentation has a look of its own: a worn style's deck, or an art direction. */
export const hasOwnLook = (row) => isBakedDeck(row?.deck) || Array.isArray(row?.direction?.steps)

/** Steps for the stage: a phone shows each one whole, as over the drawing. */
export const wholeSteps = (viewpoints) => (viewpoints || []).map((step) => ({ ...step, camera: { ...step.camera, fitFrame: true } }))
