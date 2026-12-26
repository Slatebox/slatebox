// How a published design plays to a visitor, pure so node tests read it. A flyer, a poster or an invitation of one page is
// looked at: no steps, no counter, no presenter's words. A design of several pages goes page by page and counts pages. What
// somebody made of it by hand (steps they changed, a step they put in 3D, a stop on another slate) plays as they made it.
import { notePos } from 'slateboxjs/operations'
import { isDecoration, playableDeck } from './presentationBake.mjs'
import { changedByHand } from './presentationPlan.mjs'
import { liftedStep } from '../../../api/common/presentation-lift.mjs'

const pageOf = (options) => Boolean(options?.page && typeof options.page === 'object')

/** The pages of a slate's published copy with the notes on each, as they are read; none when something stands beside them. */
export function pagesInCopy(slateJSON) {
  let doc = null
  try { doc = typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON } catch { return [] }
  const nodes = (Array.isArray(doc?.nodes) ? doc.nodes : []).filter((node) => node?.options?.id != null)
  const pages = nodes.filter((node) => pageOf(node.options)).map(({ options }) => ({ id: String(options.id), ...notePos(options, 0), nodeIds: [String(options.id)] }))
  const byId = new Map(pages.map((page) => [page.id, page]))
  for (const node of nodes) if (!pageOf(node.options)) {
    const page = byId.get(String(node.options.pageId))
    if (page) page.nodeIds.push(String(node.options.id))
    else if (!isDecoration(node)) return []
  }
  return pages.sort((a, b) => Math.round((a.y - b.y) / 400) || a.x - b.x) // (as design/pages.mjs readPages)
}

/** The pieces of a published design that are there in several sizes, as Publish wrote them into the copy (design/piece.mjs piecesIn); none in a copy made before that. */
function piecesOf(slateJSON) {
  try { const { pieces } = (typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON)?.options ?? {}; return Array.isArray(pieces) ? pieces.filter((piece) => piece?.page && Array.isArray(piece.sizes)) : [] } catch { return [] }
}
/** The pages one visitor goes through: each piece once, in the size for this screen. upright: a phone held upright. */
function pagesShown(slateJSON, upright) {
  const pages = pagesInCopy(slateJSON), by = new Map(pages.map((page) => [page.id, page])), pieces = piecesOf(slateJSON).filter(({ page }) => by.has(page))
  const other = new Set(pieces.flatMap(({ sizes }) => sizes)), best = new Map(pieces.map(({ page, upright: tall }) => [page, (upright && by.get(tall)) || by.get(page)]))
  return pages.filter(({ id }) => !other.has(id)).map((page) => best.get(page.id) ?? page)
}

/** One step for each page of a published design, whole and without words over it; null for any other presentation. */
export function pageSteps(row, { upright = false } = {}) {
  if (!row?.slateJSON || changedByHand(row)) return null
  // Only the steps that play count. The direction may still name 3D the agent that planned them asked for and did not get, which
  // nobody sees; a step that is in 3D somebody put there (a design's plan is kept without the agent's: presentations.js).
  const played = [row.viewpoints, row.deck?.steps].flatMap((list) => (Array.isArray(list) ? list : []))
  if (played.some((step) => step?.slate || liftedStep(step))) return null
  const pages = pagesShown(row.slateJSON, upright)
  return pages.length ? pages.map(({ nodeIds }) => ({ nodeIds, narrative: '', duration: 3500, camera: { fitFrame: true } })) : null
}

/** What a visitor plays of a published design: a step for each page, the other pages out of sight; null as pageSteps. */
export function pageDeck(row, screen) {
  const viewpoints = pageSteps(row, screen)
  if (!viewpoints) return null
  const deck = playableDeck({ viewpoints, slateJSON: row.slateJSON })
  // (the sizes nobody sees here are out of sight too, or one would look in at the edge of the screen)
  const all = [...new Set([...deck.steps.flatMap(({ lit }) => lit), ...pagesInCopy(row.slateJSON).flatMap(({ nodeIds }) => nodeIds)])]
  return { ...deck, pages: true, steps: deck.steps.map((step) => ({ ...step, hide: all.filter((id) => !step.lit.includes(id)) })) }
}
