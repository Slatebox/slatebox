// How a published design plays to a visitor, pure so node tests read it. A flyer, a poster or an invitation of one page is
// looked at: no steps, no counter, no presenter's words. A design of several pages goes page by page and counts pages. What
// somebody made of it by hand (steps they changed, a step they have in 3D, a stop on another slate) plays as they made it.
import { notePos } from 'slateboxjs/operations'
import { liftedStep } from '../../../api/common/presentation-lift.mjs'
import { isDecoration, playableDeck } from './presentationBake.mjs'
import { changedByHand } from './presentationPlan.mjs'
import { roomDrawingKey, shortKey } from '../../../api/common/rooms/layout.mjs'
import { designHere } from '../../../api/common/design/flag.mjs'
import { piecesIn } from '../../../api/common/design/piece.mjs'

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

/** A note of the card people join a room with: the room's, not something beside the pages. */
export const isJoinCard = (options) => Boolean(roomDrawingKey(options?.id)?.startsWith('join:'))
/**
 * What somebody presents of the design on their canvas: what a visitor of its link gets, by the same rule, from the slate as it is now,
 * but for a room's join card on it (a link published with one on its slate plays its steps).
 * viewpoints, deck: the presentation's own steps; changed: which of them somebody changed. Null as pageSteps: those steps play.
 * room: the id of the room people can join right now, or null. Its join card is shown first, by itself, and is no page (before: 1); the
 * card of a room that has ended, whose code opens nothing, is not shown.
 */
export function ownPageDeck({ viewpoints, deck, changed, slateJSON, room = null }, screen) {
  if (!slateJSON) return null
  const slate = typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON
  if (!slate.nodes?.some(({ options }) => pageOf(options))) return null
  const card = slate.nodes.filter(({ options }) => isJoinCard(options)).map(({ options }) => String(options.id)), nodes = slate.nodes.filter(({ options }) => !isJoinCard(options))
  const pieces = designHere() ? piecesIn(nodes) : []
  const pages = pageDeck({ viewpoints, deck, viewpointsManuallyChanged: changed, slateJSON: JSON.stringify({ ...slate, nodes, options: { ...slate.options, pieces } }) }, screen)
  if (!pages || !card.length) return pages
  const joins = room ? card.filter((id) => roomDrawingKey(id) === `join:${shortKey(room)}`) : [], steps = pages.steps.map((step) => ({ ...step, hide: [...step.hide, ...card] }))
  if (!joins.length) return { ...pages, steps }
  // (played by itself it stays long enough to take out a phone and scan it)
  const [first] = playableDeck({ viewpoints: [{ nodeIds: joins, narrative: '', duration: 15000, camera: { fitFrame: true } }], slateJSON: slate }).steps
  const others = [...new Set(pages.steps.flatMap(({ lit, hide }) => [...lit, ...hide]))]
  return { ...pages, before: 1, steps: [{ ...first, hide: [...others, ...card.filter((id) => !joins.includes(id))] }, ...steps] }
}

const notesOf = (step) => (step?.nodeIds ?? step?.lit ?? []).map(String)
/**
 * Which of these steps shows most nearly the notes of this one, or -1: the kept step a page stands for, and the page a step is on. One
 * that shows nothing else comes first: an overview has all of a page too.
 */
export function nearestStep(step, steps) {
  const mine = new Set(notesOf(step))
  const near = (steps ?? []).map((one) => { const its = notesOf(one), both = its.filter((id) => mine.has(id)).length; return both && (both === its.length ? 1 : 0) + (2 * both) / (mine.size + its.length) })
  const most = Math.max(0, ...near)
  return most ? near.indexOf(most) : -1
}
