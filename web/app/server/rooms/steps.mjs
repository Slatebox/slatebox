// Join by phone, which presentation step a room's notes belong to. A step frames its own notes (its viewpoint's
// nodeIds) and dims the rest, so the join card, an Ask the room card and the results it reveals join that step's
// notes: in the deck the presenter plays (presentations.mjs playedDeckOf: their latest, else the published one) and,
// while they present live, in the session's deck followers play (slate.livePresentation.deck). A slate with no
// presentation yet takes the notes beside its others, and they join the deck the presenter makes later as any
// note does. No Meteor here.
import { playedDeckOf } from '../actions/presentations.mjs'
import { boxOf } from '../../imports/api/common/rooms/layout.mjs'

const idsOf = (point) => [point?.nodeIds ?? []].flat().filter((id) => typeof id === 'string' && id)

/** The presenter's deck of the slate, or null when it has none. */
export async function deckFor(deps, principal, slate) {
  try {
    const row = await playedDeckOf(deps, slate.shareId, principal, slate)
    return row && Array.isArray(row.viewpoints) ? row : null
  } catch (error) {
    if (error?.status === 404) return null
    throw error
  }
}

/** The box around a step's notes as they are on the slate now (less `without`), or null (no deck, no such step, no notes placed). */
export function stepBox(slate, deck, stepIndex, { without = [] } = {}) {
  const point = deck?.viewpoints?.[stepIndex]
  const skip = new Set(without.map(String))
  const ids = idsOf(point).filter((id) => !skip.has(id))
  return ids.length ? boxOf(slate.nodes || [], ids) : null
}

/**
 * The step that shows any of `ids` closest: of the steps holding one, the one framing the fewest notes (a segment,
 * not an overview of the whole slate), `preferred` on a tie. `preferred` when no step does (or there is no deck).
 */
export function stepHolding(deck, ids, preferred = 0) {
  const want = new Set(ids.map(String))
  const points = deck?.viewpoints || []
  let best = null
  points.forEach((point, i) => {
    const held = idsOf(point)
    if (!held.some((id) => want.has(id))) return
    const most = best === null ? Infinity : idsOf(points[best]).length
    if (held.length < most || (held.length === most && i === preferred)) best = i
  })
  return best ?? preferred
}

const joined = (ids, add, remove) => {
  const gone = new Set(remove.map(String))
  return [...new Set([...ids.filter((id) => !gone.has(id)), ...add.map(String)])]
}

/**
 * Adds notes to a step (and takes others off it): the presenter's deck, and the live session's deck when the slate
 * is presented live. → { stepIndex, deck: boolean, live: boolean } (what changed).
 */
export async function addToStep(deps, { slate, deck, stepIndex, add = [], remove = [] }) {
  const changed = { stepIndex, deck: false, live: false }
  if (deck && deps.savePresentation && Number.isInteger(stepIndex) && deck.viewpoints[stepIndex]) {
    const viewpoints = deck.viewpoints.map((point, i) => (i === stepIndex ? { ...point, nodeIds: joined(idsOf(point), add, remove) } : point))
    await deps.savePresentation(deck._id, { viewpoints })
    changed.deck = true
  }
  const live = slate.livePresentation
  const boards = deps.liveSessions?.boards
  if (typeof boards?.updateOne === 'function' && live?.sessionId && Array.isArray(live.deck?.viewpoints) && live.deck.viewpoints[stepIndex]) {
    const ids = joined(idsOf(live.deck.viewpoints[stepIndex]), add, remove)
    const result = await boards.updateOne(
      { _id: slate._id, 'livePresentation.sessionId': live.sessionId },
      { $set: { [`livePresentation.deck.viewpoints.${stepIndex}.nodeIds`]: ids } },
    )
    changed.live = Boolean(result?.matchedCount)
  }
  return changed
}
