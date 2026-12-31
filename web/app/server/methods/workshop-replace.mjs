import { cardsPutBack, refusedBut } from './board-moves.mjs'
import { applyWorkshopEdits, businessKind, checkWorkshopReplacement, rulebook, validateWorkshop, workshopFreshOverride, workshopStampOverrides } from 'slateboxjs/workshops/model'
// A launch plan's, pipeline's or budget's rules, and a rulebook's whole-save helpers (a rule change
// said as its rule edits, an earlier board put back); the edits between two business boards.
import { behaviourEditsBetween, restoreWorkshop } from 'slateboxjs/workshops/rules'
import { kitFor, workshopEditsBetween } from 'slateboxjs/boards'
// The nested boards' kit is its own chunk: loading it gives kitFor('nest') its kit.
import 'slateboxjs/boards/nest'
// And the grid sheet's (kitFor('grid')).
import 'slateboxjs/boards/grid'

// The edits between two boards of a business kind, said by its kit (a nested board's say nest_card,
// merge_cards, set_field…; the others the shared ones).
const editsBetween = (before, after) => kitFor(before.kind).editsBetween?.(before, after) ?? workshopEditsBetween(before, after)

// A whole workshop sent to replace the saved one (creativeSlates.save: a kept proposal, a card the
// author removes, an Undo). Every workshop keeps its kind and what its kind keeps
// (checkWorkshopReplacement). A launch plan, pipeline or budget has rules only its edits enforce (a
// deal moves one stage at a time, a won deal stays won, a new deal starts open), so a whole board
// for one is either the Undo the server recorded for this person's own last change, or it is made
// again here as the edits it amounts to, by the reducer every surface uses, on the board as saved.
//
// A board's rulebook (lane boards and pipelines) is written only here: a save that changes no rule
// keeps the rules as stored, audit lines included; a save that changes the rules has its rule edits
// made again by the reducer with the saver's own audit line. One request may change both ("let Doing
// hold three and move Search there"): the rules first, then everything else, held to the rules as they
// then stand, in one save. Nothing is saved when either half is refused.

export const notTheBoards = 'That change is not one the board makes. Make it on the board.'

/** JSON with every object's keys in order, so two equal boards read the same whatever their key order. */
function canonical(value) {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item)
}
// A nested board's cards keep their places by keys made between their neighbours: two boards with the
// same cards in the same order are the same board whatever keys each made, so a card's key is read as its
// place among its siblings.
const places = cards => {
  const groups = new Map()
  for (const card of cards) if (card.order !== undefined) {
    const key = card.parentId ? 'u:' + card.parentId : 'l:' + card.laneId
    groups.set(key, [...(groups.get(key) ?? []), card])
  }
  const at = new Map()
  for (const group of groups.values()) {
    group.sort((x, y) => x.order < y.order ? -1 : x.order > y.order ? 1 : x.id < y.id ? -1 : 1).forEach((card, i) => at.set(card.id, i))
  }
  return cards.map(card => at.has(card.id) ? { ...card, order: at.get(card.id) } : card)
}
const sameBoard = (a, b) => canonical({ ...a, cards: places(a.cards).sort((x, y) => x.id < y.id ? -1 : 1) }) ===
  canonical({ ...b, cards: places(b.cards).sort((x, y) => x.id < y.id ? -1 : 1) })
// What the rules say, without who set them or the revision: what a page may propose.
const said = behaviour => canonical((behaviour?.rules ?? []).map(({ set: _set, ...rule }) => rule).sort((a, b) => a.id < b.id ? -1 : 1))
const withoutRules = board => { const { behaviour: _behaviour, ...rest } = board; return rest }
// A page opened before the look was kept on boards sends its copy without it: that is no change, and the record's stays.
const withoutLook = board => { const { look: _look, ...rest } = withoutRules(board); return rest }

// A change of the rules and of the rest, refused: which half it was.
const rulesRefused = reason => `The rules could not be changed: ${reason} Nothing was saved.`
const restRefused = reason => `The rules are fine, the rest is not: ${reason} Nothing was saved.`
/** Whether a board that does not stand would, with the rules as stored, and changes more than its rules. */
function onlyTheRules(saved, next) {
  try { return !sameBoard(withoutRules(saved), withoutRules(validateWorkshop({ ...next, behaviour: saved.behaviour }))) } catch { return false }
}

/** The stored rulebook once the lanes `next` removed have taken their rules with them. */
function rulesKept(stored, next) {
  let behaviour = stored.behaviour
  if (!behaviour) return undefined
  let order = stored.lanes.map(lane => lane.id)
  for (const lane of stored.lanes) if (!next.lanes.some(item => item.id === lane.id)) {
    behaviour = rulebook().dropLane(behaviour, lane.id, order)
    order = order.filter(id => id !== lane.id)
  }
  return behaviour
}

/**
 * What a whole save of `next` over the saved workshop `stored` keeps: `{ workshop }` to store (with
 * `undone` when it is the recorded Undo), `{ stale: true }` when it was made on an older revision
 * than `current`, or `{ refused: { reason, laneId?, limits? } }`. `undo` is the slate's recorded Undo
 * ({ revision, by, workshop }) or null; `revision` is the revision the save is made on, `userId` who
 * makes it and `actor` ({ by }) the name a rule they change is stamped with. `undoing`: the page says it is an undo or a
 * redo of an older step; a card then goes back past any rule when the board's own record (undo.moves, board-moves.mjs) says
 * that this person's moves took it from there and that nobody has moved it since.
 */
export function replaceWorkshop(stored, next, { undo = null, revision, current = revision, userId, actor = null, undoing = false } = {}) {
  if (revision !== current) return { stale: true }
  // The Undo of this person's last change, while nothing has changed since: the board as it was
  // (the one the server recorded, not the page's copy: the same kind, rules and audit lines), its
  // rules under a newer revision so a drop made under the undone rules is checked again.
  if (undo && undo.by === userId && undo.revision === revision && undo.workshop) {
    const recorded = validateWorkshop(undo.workshop)
    let sent = null
    try { sent = validateWorkshop(next) } catch { /* not the Undo */ }
    if (sent && sameBoard(withoutLook(recorded), withoutLook(sent)) && said(recorded.behaviour) === said(sent.behaviour)) {
      return { workshop: validateWorkshop(restoreWorkshop(stored, recorded)), undone: true }
    }
  }
  const saved = validateWorkshop(stored)
  let board
  try { board = validateWorkshop(next) } catch {
    const kept = checkWorkshopReplacement(stored, next)
    return { refused: { reason: kept ? (onlyTheRules(saved, next) ? rulesRefused(kept) : kept) : notTheBoards } }
  }
  // The look a board was made in is its own for good (Workshop.look): a page's copy never adds it or loses it.
  if (saved.look) board = { ...board, look: saved.look }
  else if (board.look) { const { look: _look, ...rest } = board; board = rest }
  const rules = rulesKept(saved, board)
  if (said(rules) !== said(board.behaviour)) return changeRules(saved, board, actor, undoing ? { moves: undo?.moves, userId } : null)
  // No rule changed: the rules are the stored ones (a lane removed takes its own).
  if (rules) board = { ...board, behaviour: rules }
  else delete board.behaviour
  // A card moved anyway (a kept "Move anyway"): marked by the one who saves it, now, and with the rule the stored
  // board refuses it by; a mark the page wrote on anything else is not kept (the engine's workshopStampOverrides).
  const who = { by: actor?.by || 'Someone', at: new Date().toISOString() }
  board = workshopStampOverrides(saved, board, who)
  return changeBoard(saved, board, who, undoing ? cardsPutBack(undo?.moves, saved, board, userId) : undefined)
}

/**
 * A save that changes no rule: held to what the kind keeps, and on a business board made again as its edits. A card the
 * save moved anyway (marked by workshopStampOverrides with `who`) is made again by its edit with override true, by the
 * same person at the same time, so the board the edits make is the one sent. `back`: the cards an undo puts back, past any
 * rule and with no mark.
 */
function changeBoard(saved, board, who = null, back = new Set()) {
  const kept = refusedBut(back, saved, board)
  if (kept) return { refused: { reason: kept } }
  if (!businessKind(saved)) return { workshop: board }
  const anyway = new Set(board.cards.filter(card => workshopFreshOverride(saved, card)).map(card => card.id))
  const between = editsBetween(saved, board)
  const past = cards => between.map(edit => ['move_card', 'set_task', 'nest_card', 'place_tile'].includes(edit.kind) && cards.has(edit.card?.id ?? edit.card) ? { ...edit, override: true } : edit)
  const edits = past(anyway)
  if (!edits.length) return sameBoard(saved, board) ? { workshop: board } : { refused: { reason: notTheBoards } }
  const by = who ? { actor: { by: who.by, via: 'chat' }, now: who.at } : {}
  let made = applyWorkshopEdits(saved, edits, anyway.size ? by : {})
  if ('refused' in made && back.size) {
    made = applyWorkshopEdits(saved, past(new Set([...anyway, ...back])), by)
    if (made.workshop) made = { ...made, workshop: { ...made.workshop, cards: made.workshop.cards.map(card => {
      if (!back.has(card.id)) return card
      const { override: _mark, ...plain } = card
      return plain
    }) } }
  }
  if ('refused' in made) {
    const { reason, laneId, cardId, limits } = made.refused
    return { refused: { reason, laneId: laneId ?? saved.cards.find(card => card.id === cardId)?.laneId ?? null, ...(limits && { limits }) } }
  }
  // A card the reducer added has an id of its own; it takes the one the page gave it.
  const added = board.cards.filter(card => !saved.cards.some(item => item.id === card.id)).map(card => card.id)
  const named = new Map(made.report.edits.filter(edit => edit.kind === 'add_card' && edit.cardId).map((edit, at) => [edit.cardId, added[at]]))
  const rename = id => named.get(id) ?? id
  const result = { ...made.workshop, cards: made.workshop.cards.map(card => ({ ...card, id: rename(card.id),
    ...(card.dependsOn && { dependsOn: card.dependsOn.map(rename) }) })) }
  // Only what the edits made is kept: anything else in the board sent (a stage's chance, a card's
  // look, a link to a card the same save adds) is not a change the board makes.
  return sameBoard(result, board) ? { workshop: board } : { refused: { reason: notTheBoards } }
}

/** `start` with the rules of `board`, made by the reducer as rule edits with this person's audit line; or { refused }. */
function withRulesOf(start, board, actor) {
  const edits = behaviourEditsBetween(start, board)
  if (!edits?.length) return { refused: { reason: notTheBoards } }
  const made = applyWorkshopEdits(start, edits, { actor: { by: actor?.by || 'Someone', via: 'chat' } })
  if ('refused' in made) return { refused: { reason: made.refused.reason, laneId: made.refused.laneId ?? null } }
  return said(made.workshop.behaviour) === said(board.behaviour) ? { workshop: made.workshop } : { refused: { reason: notTheBoards } }
}

/**
 * A save that changes the rules: its rule edits are made again by the reducer, with this person's audit line (whatever the
 * page sent as `set`). What else it changes comes after them, held to the rules as they now stand: a pile a new depth
 * allows, a card into a column that now takes one more. A new column is there before a rule may name it. An undo or a redo
 * (`step`: { moves, userId }) may need it the other way round, the cards first and then the rules, as when a task was
 * unlocked and moved in one. Either way each half is one this person could have saved by itself. A refusal says which half
 * it is about, when there are two.
 */
function changeRules(saved, board, actor, step) {
  const both = !sameBoard(withoutRules(saved), withoutRules(board))
  const about = (half, { reason, ...more }) => ({ refused: { ...more, reason: both && reason !== notTheBoards ? half(reason) : reason } })
  const who = { by: actor?.by || 'Someone', at: new Date().toISOString() }
  const back = step ? cardsPutBack(step.moves, saved, board, step.userId) : undefined
  const rest = start => changeBoard(start, workshopStampOverrides(start, { ...board, behaviour: start.behaviour }, who), who, back)
  if (both && step) {
    const cards = rest({ ...saved, behaviour: rulesKept(saved, board) })
    const made = cards.workshop && withRulesOf(cards.workshop, board, actor)
    if (made?.workshop) return made
  }
  const added = businessKind(saved) ? [] : board.lanes.filter(lane => !saved.lanes.some(item => item.id === lane.id))
  const made = withRulesOf(added.length ? { ...saved, lanes: [...saved.lanes, ...added] } : saved, board, actor)
  if (made.refused) return about(rulesRefused, made.refused)
  if (!both) return made
  const kept = rest(made.workshop)
  return kept.refused ? about(restRefused, kept.refused) : kept
}

/**
 * The Undo a change records: the board it replaced, for the person who made it, at the revision it
 * saved. A launch plan, pipeline or budget (whose whole saves are held to its edits) and a board with
 * rules (a rule edit is one undo step) record one.
 */
export function recordedUndo(before, revision, userId) {
  return businessKind(before ?? {}) || before?.behaviour ? { revision, by: userId, workshop: before } : null
}
