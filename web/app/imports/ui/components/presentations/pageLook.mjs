// What the presenter's page makes of a talk before it goes anywhere (PresentSlate.jsx), without what a board hides now.
import { layoutOfNodes, wordless } from '../../../api/common/slate-layout-core.mjs'
import { withoutMarks } from '../../../api/common/hidden-lines.mjs'
import { asKept, fromBefore, stepGivenOut } from '../../../api/common/presentation-lift.mjs'
import { isBakedDeck, ownNotesOf } from './presentationBake.mjs'
import { composeDeck } from './presentationCompose.mjs'
import { playedSteps, withAddedSince } from './presentationPlan.mjs'

/** The slate's own notes as a style reads them to write its titles and captions: a note a board hides (`hidden`: ids) has no words. */
export const layoutToWear = (slate, hidden) => wordless(layoutOfNodes(ownNotesOf(slate)).layout, hidden)

/** The ids of a layout's notes. */
export function layoutIds(layout) {
  const ids = new Set(), walk = (nodes) => (nodes || []).forEach((node) => { ids.add(String(node.nodeId)); walk(node.childrenNodes) })
  walk(layout?.nodes)
  return ids
}

const followed = (direction) => (Array.isArray(direction?.steps) ? { ...direction, steps: direction.steps.map(stepGivenOut) } : direction)
/** The look of a deck as people who follow it are sent it: the marks of hidden lines, and the names of steps, are the server's and the owner's page's own. */
export const lookToFollow = (look, stage = false) => (look ? { style: look.style, direction: withoutMarks(followed(look.direction)), ...(stage && { stage: true }) } : {})

/**
 * A deck with its look (an art direction and a style) over the slate as it is now: the steps played are its own, as they
 * were kept (asKept), its look what the live canvas draws. → { viewpoints, look } or null for a deck without a look.
 */
export function styledDeck(saved, layout) {
  // A style the slate wears: its deck is the camera over the slate's own notes and art.
  if (isBakedDeck(saved?.deck)) return { viewpoints: saved.deck.steps, look: { deck: saved.deck, direction: saved.direction, style: saved.style || saved.deck.style } }
  if (!saved?.direction?.steps || !layout) return null
  try {
    const deck = composeDeck(layout, saved.direction, { style: saved.style || saved.direction.style })
    return { viewpoints: fromBefore(saved) ? playedSteps(saved, deck.steps, layout) : withAddedSince(saved, asKept(saved.viewpoints, deck.steps, layoutIds(layout), saved.viewpointsManuallyChanged), layout), look: { direction: saved.direction, style: deck.style } }
  } catch (error) {
    console.error('The styled deck could not be composed:', error)
    return null
  }
}
