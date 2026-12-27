import { businessKind, checkWorkshopReplacement } from 'slateboxjs/workshops/model'

// Where each card of a board was moved from, and by whom, so an undo can put it back. A board's rules are for work going
// forward ("Cards move one column at a time"): a person taking back a move of their own is never asked them. That a save IS
// such an undo is never taken from the page: the board keeps, with its recorded Undo (creative.undo), each card's last moves
// by one person, for a day, and an undo takes them back one at a time. Until 2026-12-27 only the very last change was known
// as an undo, so a move could not be taken back once another card had been renamed.

const KEPT_CARDS = 200
const KEPT_STEPS = 8
const KEPT_MS = 24 * 60 * 60 * 1000

/** Where a card is: its lane, and on the boards that have them its parent and its days. */
const placeOf = (card) => JSON.stringify([card.laneId, card.parentId ?? null, card.lag ?? 0, card.duration ?? null])
const placesOf = (board) => new Map((board?.cards ?? []).map((card) => [card.id, placeOf(card)]))
const listed = (kept) => (Array.isArray(kept) ? kept : [])
const fresh = (steps, now) => (steps ?? []).filter((step) => now - step.on < KEPT_MS).slice(0, KEPT_STEPS)

/**
 * The moves a board keeps once `userId` made `after` of `before`, one entry per card: { id, by, at, was, next }: who moved it,
 * the place they left it in, and as steps ({ to, on }: a place, and when the move was made) the way back to where they took it
 * from and, after an undo, the way forward again. A card somebody else moved starts anew with them; a card that is gone, or
 * stands elsewhere, is forgotten. `undoing`: this change took one of those steps, so it is no new move.
 */
export function movesAfter(kept, before, after, userId, { undoing = false, now = Date.now() } = {}) {
  const was = placesOf(before), places = placesOf(after)
  const moved = [], rest = []
  for (const move of listed(kept)) {
    const back = fresh(move.was, now), next = fresh(move.next, now)
    if (places.get(move.id) === move.at && (back.length || next.length)) rest.push({ ...move, was: back, next })
  }
  for (const [id, at] of places) {
    const from = was.get(id)
    if (from === undefined || from === at) continue
    const old = listed(kept).find((move) => move.id === id && move.by === userId && move.at === from)
    const back = fresh(old?.was, now), next = fresh(old?.next, now)
    if (undoing && back[0]?.to === at) moved.push({ id, by: userId, at, was: back.slice(1), next: fresh([{ to: from, on: back[0].on }, ...next], now) })
    else if (undoing && next[0]?.to === at) moved.push({ id, by: userId, at, was: fresh([{ to: from, on: next[0].on }, ...back], now), next: next.slice(1) })
    else moved.push({ id, by: userId, at, was: fresh([{ to: from, on: now }, ...back], now), next: [] })
  }
  const ids = new Set(moved.map((move) => move.id))
  return [...rest.filter((move) => !ids.has(move.id)), ...moved].slice(-KEPT_CARDS)
}

// What no undo goes past: a knowledge check's, a poll's or a class's board (its rules say what is open), a task that is locked
// (nor one that moves a locked task along). A card that stands for an issue elsewhere goes back like any other, only ever to a
// column its issue may be in (the board does not hold it anywhere else); the sync sends that move as it sent the first.
const LESSON = new Set(['answer', 'tally', 'reveal', 'write'])
function mayPass(cards, stored, next) {
  if (!cards.size) return cards
  const rules = [...(stored.behaviour?.rules ?? []), ...(next.behaviour?.rules ?? [])].filter((rule) => rule.on)
  if (stored.experience || rules.some((rule) => LESSON.has(rule.kind))) return new Set()
  const was = placesOf(stored), places = placesOf(next)
  if (rules.some((rule) => rule.kind === 'locked' && rule.cards.some((id) => places.has(id) && places.get(id) !== was.get(id)))) return new Set()
  return cards
}

/**
 * The cards an undo (or its redo) by `userId` puts back: on `stored` where that same person's last move left them, on `next`
 * one step back from there (or, after an undo, one step forward again), and never past what no undo goes past. A card moved
 * anyway carries its mark and is not one of these: the server makes that mark itself.
 */
export function cardsPutBack(kept, stored, next, userId, now = Date.now()) {
  const was = placesOf(stored)
  const moves = new Map(listed(kept).filter((move) => move.by === userId).map((move) => [move.id, move]))
  return mayPass(new Set(next.cards.filter((card) => {
    const move = moves.get(card.id), to = placeOf(card)
    return move && !card.override && move.at === was.get(card.id) && to !== move.at &&
      (fresh(move.was, now)[0]?.to === to || fresh(move.next, now)[0]?.to === to)
  }).map((card) => card.id)), stored, next)
}

/** Every card in another place on `next` than on `stored`: what a named, recorded change that is taken back as a whole moved. */
export const cardsMoved = (stored, next) => {
  const was = placesOf(stored)
  return new Set(next.cards.filter((card) => was.has(card.id) && was.get(card.id) !== placeOf(card)).map((card) => card.id))
}

/** The mark of a card moved anyway (model.ts WorkshopOverride), for a card that goes from `from` to `to`. */
function mark(from, to) {
  const was = {}
  if ((from.lag ?? 0) !== (to.lag ?? 0)) was.lag = from.lag ?? 0
  if (from.duration !== to.duration && from.duration !== undefined) was.duration = from.duration
  if ((from.parentId ?? null) !== (to.parentId ?? null)) was.parentId = from.parentId ?? null
  return { by: 'Undo', at: new Date().toISOString(), sentence: 'Undo', from: from.laneId, ...(Object.keys(was).length && { was }) }
}

/**
 * checkWorkshopReplacement, with no rule asked about the cards in `asked` (but what no undo goes past): for the check, and
 * only there, they are read as moved anyway, which every kind of board knows. Every other card and all a board keeps are
 * checked as ever.
 */
export function refusedBut(asked, stored, next) {
  const back = stored.kind === 'release-plan' ? new Set() : mayPass(asked, stored, next)
  if (!back.size) return checkWorkshopReplacement(stored, next)
  const from = new Map(stored.cards.map((card) => [card.id, card]))
  return checkWorkshopReplacement(stored, { ...next, cards: next.cards.map((card) => (back.has(card.id) && !card.override ? { ...card, override: mark(from.get(card.id), card) } : card)) })
}

/** The Undo a change records (workshop-replace.mjs recordedUndo, or null) with the board's moves; null when there is neither. */
export function undoWithMoves(undo, kept, before, after, userId, undoing = false) {
  if (!businessKind(before ?? {}) && !before?.behaviour) return undo
  const moves = movesAfter(kept, before, after, userId, { undoing })
  return moves.length ? { ...undo, moves } : undo
}
