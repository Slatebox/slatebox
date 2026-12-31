// A made board's cards taken off, with the engine that knows what else goes with a card (its lines, its outcomes, what
// waits on it). The rules on where cards come from are tool-boards.mjs (imports/api/common). No Meteor.
import { applyWorkshopEdits, validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { isItemCard } from '../../imports/api/common/tool-cards.mjs'
import { PLAIN_LANES, itemCards, lanesBoard, READ_CARDS, untouched } from '../../imports/api/common/tool-boards.mjs'

/** The board without some of its cards; one a rule holds on to stays. */
export function takeOff(workshop, ids) {
  let board = workshop
  for (const id of ids) board = applyWorkshopEdits(board, [{ kind: 'remove_card', card: { id } }]).workshop ?? board
  return board
}

/**
 * A drafted board without its cards, for a tool Slatebox cannot read for a board: its lanes, their limits and its rules
 * stay. A draft that does not stand without its cards keeps its lanes alone.
 */
export function withoutCards(board) {
  try {
    const bare = takeOff(board, (board.cards ?? []).map((card) => card.id))
    if (!bare.cards.length) return validateWorkshop(bare)
  } catch { /* its lanes alone */ }
  const lanes = (Array.isArray(board?.lanes) ? board.lanes : []).filter((lane) => !lane?.station)
  const plain = (from) => validateWorkshop({ version: 1, title: board?.title || 'Board', lanes: from.map(({ id, label, capacity }) => ({ id, label, ...(capacity && { capacity }) })), cards: [] })
  try { if (lanes.length >= 2) return plain(lanes) } catch { /* the plainest */ }
  return plain(PLAIN_LANES)
}

/**
 * The board without the examples nobody has worked on (tool-boards.mjs untouched). stays(id): one somebody commented or voted on.
 * → { workshop, gone: the ids of the cards that went }
 */
export function withoutExamples(workshop, source, stays = () => false) {
  const board = takeOff(workshop, untouched(source, workshop).filter((id) => !stays(id))), left = new Set(board.cards.map((card) => card.id))
  return { workshop: board, gone: workshop.cards.filter((card) => !left.has(card.id)).map((card) => card.id) }
}

// The tool decides how many are in a lane: past the lane's limit its items carry the mark a card moved anyway carries.
function pastLimits({ lanes, cards }, source, now) {
  const held = new Map()
  const count = (card) => held.set(card.laneId, (held.get(card.laneId) ?? 0) + 1).get(card.laneId)
  for (const card of cards) if (!isItemCard(card) && !card.override) count(card)
  return cards.map((card) => {
    const lane = lanes.find((item) => item.id === card.laneId)
    if (!isItemCard(card) || count(card) <= (lane.capacity ?? Infinity)) return card
    const from = lanes.find((item) => item !== lane)
    return { ...card, override: { by: source.name || 'Slatebox', at: new Date(now).toISOString(), sentence: `It already holds ${lane.capacity} of ${lane.capacity} ${lane.capacity === 1 ? 'card' : 'cards'}.`, from: from.id } }
  })
}

/**
 * The board with what a tool holds now: a card for each item in the lane its state belongs in, newest first, one
 * already here updated (its look and its lines stay), one no longer there taken off. The person's own
 * cards are left alone. A lane they removed comes back when an item needs it and there is room, else its item goes first.
 * A lane they gave a limit still shows every item in it, over its limit and marked so, as a card moved anyway is.
 * → { workshop, count, open }: the cards from the tool, and how many of them are not finished.
 */
export function withItems(workshop, source, items, { now: at = Date.now() } = {}) {
  const own = workshop.cards.filter((card) => !isItemCard(card)).length
  const { cards, open } = itemCards({ items, room: Math.max(0, READ_CARDS - own) })
  const now = new Map(cards.map((card) => [card.id, card]))
  const kept = takeOff(workshop, workshop.cards.filter((card) => isItemCard(card) && !now.has(card.id)).map((card) => card.id))
  const lanes = [...kept.lanes]
  for (const lane of lanesBoard(source).lanes) {
    if (lanes.length < 5 && !lanes.some((item) => item.id === lane.id) && cards.some((card) => card.laneId === lane.id)) lanes.push(lane)
  }
  const laneOf = (id) => (lanes.some((lane) => lane.id === id) ? id : lanes[0].id)
  // newest first on every look; the person's own cards stay where they put them
  const before = new Map(kept.cards.map((card) => [card.id, card]))
  const next = cards.map((fresh) => {
    const laneId = laneOf(fresh.laneId), card = before.get(fresh.id)
    if (!card) return { ...fresh, laneId }
    const { override: _o, allowedLaneIds: _a, ...rest } = card
    return { ...rest, label: fresh.label, laneId, asNote: { ...card.asNote, ...fresh.asNote } }
  })
  const board = {
    ...kept, lanes,
    ...(kept.presentationOrder && { presentationOrder: [...kept.presentationOrder, ...lanes.slice(kept.lanes.length).map((lane) => lane.id)] }),
    cards: [...kept.cards.map((card) => (isItemCard(card) ? next.shift() : card)), ...next],
  }
  return { workshop: validateWorkshop({ ...board, cards: pastLimits(board, source, at) }), count: cards.length, open }
}
