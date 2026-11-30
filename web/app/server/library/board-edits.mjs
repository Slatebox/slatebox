// The workshop_edits that turn a board into the one its conversation proposed (smartComponents.refine). A person
// keeps a proposal whole (creativeSlates.save); an agent's change is made as edits instead, so it meets every rule an
// edit meets: the board's rules refuse what they refuse, and a removal waits for a person to agree.
// A lane board (a smart component): its name, lanes, limits, cards, rules (the engine's behaviourEditsBetween) and
// look (appearanceEditsBetween). A launch plan, pipeline, budget, hiring plan, nest board or grid sheet: its kit's own
// edits (kitFor(kind).editsBetween, else workshopEditsBetween), as workshop-replace.mjs makes them.
import { kitFor, workshopEditsBetween } from 'slateboxjs/boards'
// the nested boards' and grid sheets' kits are their own chunks: loading them gives kitFor their edits
import 'slateboxjs/boards/nest'
import 'slateboxjs/boards/grid'
import { behaviourEditsBetween } from 'slateboxjs/workshops/rules'
import { appearanceEditsBetween } from 'slateboxjs/workshops/model'

const ref = (id) => ({ id })

// A lane the edits add has no id until it is saved: anything that names it (a card added to it, a rule about it)
// names it by its label, as people do.
function renamed(value, added) {
  if (Array.isArray(value)) return value.map((item) => renamed(item, added))
  if (value && typeof value === 'object') {
    const keys = Object.keys(value)
    if (keys.length === 1 && keys[0] === 'id' && added.has(value.id)) return added.get(value.id)
    return Object.fromEntries(keys.map((key) => [key, renamed(value[key], added)]))
  }
  return value
}

export function laneBoardEdits(before, after) {
  const edits = []
  if (typeof after.title === 'string' && after.title.trim() && after.title !== before.title) edits.push({ kind: 'rename_workshop', title: after.title.slice(0, 120) })
  const lanesBefore = new Map((before.lanes || []).map((lane) => [lane.id, lane]))
  const lanesAfter = new Set((after.lanes || []).map((lane) => lane.id))
  const added = new Map()
  for (const lane of after.lanes || []) {
    const was = lanesBefore.get(lane.id)
    if (!was) {
      edits.push({ kind: 'add_lane', label: lane.label, ...(Number.isInteger(lane.capacity) && { capacity: lane.capacity }) })
      added.set(lane.id, lane.label)
      continue
    }
    if (lane.label !== was.label) edits.push({ kind: 'rename_lane', lane: ref(lane.id), label: lane.label })
    if ((lane.capacity ?? null) !== (was.capacity ?? null)) edits.push({ kind: 'set_lane_capacity', lane: ref(lane.id), capacity: lane.capacity ?? null })
  }
  const laneOf = (id) => (added.has(id) ? added.get(id) : ref(id))
  const cardsBefore = new Map((before.cards || []).map((card) => [card.id, card]))
  const cardsAfter = new Set((after.cards || []).map((card) => card.id))
  for (const card of after.cards || []) {
    const was = cardsBefore.get(card.id)
    if (!was) {
      edits.push({ kind: 'add_card', lane: laneOf(card.laneId), ...(card.label && { label: card.label }) })
      continue
    }
    if ((card.label ?? '') !== (was.label ?? '')) edits.push({ kind: 'rename_card', card: ref(card.id), label: card.label ?? '' })
    if (card.laneId !== was.laneId) edits.push({ kind: 'move_card', card: ref(card.id), lane: laneOf(card.laneId) })
  }
  // cards go before the lanes they were in
  for (const card of before.cards || []) if (!cardsAfter.has(card.id)) edits.push({ kind: 'remove_card', card: ref(card.id) })
  for (const lane of before.lanes || []) if (!lanesAfter.has(lane.id)) edits.push({ kind: 'remove_lane', lane: ref(lane.id) })
  edits.push(...renamed(behaviourEditsBetween(before, after), added))
  edits.push(...appearanceEditsBetween(before, after))
  return edits
}

/** The edits between a board and the one proposed for it, by its kind. */
export function boardEditsBetween(before, after) {
  if (!before.kind) return laneBoardEdits(before, after)
  return kitFor(before.kind).editsBetween?.(before, after) ?? workshopEditsBetween(before, after)
}
