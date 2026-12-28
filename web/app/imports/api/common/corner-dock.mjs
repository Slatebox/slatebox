// The canvas's bottom-left dock (CanvasCornerDock.jsx), as plain data: its items' order, how much of
// the canvas's foot it covers, and what the agents' pointers must keep clear of. Shared by the page
// and its tests (scripts/corner-dock.test.mjs).

/** Where each item sits in the stack, nearest Undo/Redo first (it grows upward). */
export const DOCK_ORDER = Object.freeze({
  joinerKeep: 9, // "Keep what you made here" for someone who took part on someone else's slate (JoinerKeepCard): never beside the save card
  guestSave: 10, // the guest's "save your work" card
  viewerCopy: 11, // a guest's "Make this slate your own" on someone else's slate (ViewerCopyCard): never beside the save card
  together: 12, // the owner's worked-together card, or a guest's "Join <owner>'s team" (TogetherCardDock)
  ownSlate: 13, // "Make your own slate" on a ready-made board its owner left untouched (OwnSlateCard)
  teammate: 15, // "Bring a teammate" (TeammateNudge): never beside the guest's card, so it takes the same place
  live: 20, // Listen to a call, its Listening bar or badge, Action items, a failure, Carry on listening
  facts: 25, // an infographic's Facts and sources (LazyFactsPanel)
  recipes: 30, // the recipe row (CanvasRecipes): the Synced chip and "Kept up to date by N recipes", side by side
  source: 35, // where a made board's cards come from (BoardSourceCard): a tool's items, or examples to clear
  starters: 36, // "Try it with an example" while Ask Slatebox is closed under the canvas (AgentStarters)
  whole: 37, // "See the whole slate" while an agent's slate is shown at its beginning (SeeWholeSlate)
  board: 40, // a board's status (WorkshopStatus): saving, a refusal, a rule changed, Join to edit. It comes and goes: on top, so nothing under it moves
  newer: 45, // "A teammate updated this slate" with Reload (NewerSlate): said once, above whatever stands there
})

// The growth cards (fun P2-7, posture 2026-12-11): on a phone two of them covered most of a 390px canvas. At most one
// shows, in this order; the rest wait (mounted, kept as they are) until it goes. On every screen since 2026-12-24: at 1440
// "Make one of your own" stood on top of "Keep weekly board" (one card at the foot at a time, owner 2026-12-17).
// (viewerCopy, viewer-to-signup 2026-12-13: a guest's Make this slate your own, last: it waits for any other.)
// (joinerKeep, shared-link sign-up 2026-12-13: the joiner's keep card, right after the save card: they took part here.)
// (ownSlate, activation P5 2026-12-14: Make your own slate on an untouched ready-made board, last: it waits for any other.)
// (foundUs, 2026-12-28: a new account's one question stood on top of Bring a teammate; before it, so the question, once up,
// is never pushed away by the next card while they answer.)
export const GROWTH_CARDS = Object.freeze(['guestSave', 'joinerKeep', 'together', 'foundUs', 'teammate', 'viewerCopy', 'ownSlate'])

/** The dock items that show: every item, but only the first growth card of GROWTH_CARDS that is up. */
export function visibleCards({ cards = [] } = {}) {
  const up = [...new Set(Array.isArray(cards) ? cards : [])]
  const first = GROWTH_CARDS.find((card) => up.includes(card))
  return up.filter((card) => !GROWTH_CARDS.includes(card) || card === first)
}

/** The room a growth card takes, at most: the widest is 320 px, a phone's the width of the screen less its edges. */
const GROWTH_ROOM = Object.freeze({ width: 336, height: 200, edge: 16 })
/**
 * Whether a growth card in the dock would lie over a design somebody is working on (its words, or a picture of it). It waits
 * then, and shows once that part of the canvas is free. pages: the designs on the screen as { left, top, right, bottom };
 * dockBottom: the dock's lower edge.
 */
export function overDesign({ pages = [], dockBottom, innerWidth }) {
  if (!Number.isFinite(dockBottom) || !Number.isFinite(innerWidth)) return false
  const right = Math.min(GROWTH_ROOM.edge + GROWTH_ROOM.width, innerWidth), top = dockBottom - GROWTH_ROOM.height
  return pages.some((page) => page.left < right && page.right > GROWTH_ROOM.edge && page.top < dockBottom && page.bottom > top)
}

/**
 * A huddle's row of call tiles spans the canvas's foot just above Undo/Redo: while it shows, it keeps
 * its top (px from the window's bottom) in this variable and the dock sits above it, never over it.
 * Fired on window when that changes, so the dock measures itself again.
 */
export const HUDDLE_TOP_VAR = '--sb-huddle-top'
export const DOCK_MOVE = 'sb-corner-dock-move'
/** Undo and who's here were raised over a note's bar, or stand at the foot again (StyleBar.jsx raise). */
export const CORNER_RAISED = 'sb-corner-raised'

/**
 * How far the Undo/Redo pill's top rises above the canvas's foot, in px (UndoRedoControls.jsx keeps it):
 * a row 59px tall from a tablet up, but on a phone a column of two 40px buttons (about 102px), which a
 * dock resting on the 67px line would cover.
 */
export const UNDO_RISE_VAR = '--sb-undo-redo-rise'

/**
 * What the dock stands on, measured (CanvasCornerDock.jsx place()): px from the window's bottom to 8px above the highest of
 * the corner's foot that lies under the dock's width: Undo/Redo, who's here, the "Made with Slatebox" mark. A visitor by
 * link has no Undo/Redo, and their stack stands 8px over the mark instead of over a row that isn't there.
 */
export const DOCK_FOOT_VAR = '--sb-dock-foot'
/** The dock's left edge, measured: Undo/Redo's, or the mark's where there is no Undo/Redo (one left edge for the corner). */
export const DOCK_LEFT_VAR = '--sb-dock-left'

/**
 * The dock's bottom: on what lies under it (DOCK_FOOT_VAR; until measured, above the Undo/Redo and who's-here row), and
 * always above Undo/Redo (a phone's column too) and above a huddle's tiles.
 */
export const DOCK_BOTTOM = `max(var(${DOCK_FOOT_VAR}, calc(var(--sb-canvas-bottom, 0px) + var(--sb-board-footer, 0px) + 67px)), calc(var(--sb-canvas-bottom, 0px) + var(--sb-board-footer, 0px) + var(${UNDO_RISE_VAR}, 0px) + 8px), calc(var(${HUDDLE_TOP_VAR}, 0px) + 8px))`

/**
 * dock: the dock's box; below: the boxes of the corner's foot, in viewport px; floor: the px from the window's bottom the
 * dock never goes under (the canvas's foot and a board's footer, + gap). → px from the window's bottom: gap above the
 * highest box that lies under the dock's width, never under floor.
 */
export function dockFoot({ dock, below = [], innerHeight, floor = 0, gap = 8 }) {
  const height = Number(innerHeight)
  const least = Math.max(0, Math.round(Number(floor) || 0))
  if (!dock || !(dock.right > dock.left) || !Number.isFinite(height)) return least
  let top = Infinity
  for (const box of below) {
    if (!box || !(box.right > box.left) || !(box.bottom > box.top)) continue
    // beside the dock, not under it (who's here, right of the mark, under a narrow line)
    if (box.right <= dock.left || box.left >= dock.right) continue
    top = Math.min(top, box.top)
  }
  return Number.isFinite(top) ? Math.max(least, Math.round(height - top + gap)) : least
}

/** undo, mark: their boxes, or null. → the left edge the dock keeps, px, or null (its own default). */
export function dockLeft({ undo = null, mark = null } = {}) {
  const edge = [undo, mark].find((box) => box && box.right > box.left && box.bottom > box.top)
  return edge ? Math.round(edge.left) : null
}

/**
 * The board's status where the dock is away (a narrow window's chat, an embed): the same place, measured inside the
 * canvas, 8px above Undo/Redo and above a huddle's tiles.
 */
export const BOARD_STATUS_PLACE = Object.freeze({
  position: 'absolute', left: 16, zIndex: 5, maxWidth: 'min(420px, calc(100% - 32px))',
  bottom: `max(67px, calc(var(${UNDO_RISE_VAR}, 0px) + 8px), calc(var(${HUDDLE_TOP_VAR}, 0px) - var(--sb-canvas-bottom, 0px) + 8px))`,
})

/**
 * How much of the window's right side the dock keeps clear, in px from the right edge (the canvas page writes it here
 * while the dock is up). The dock's widest items (the save card, the viewer card: calc(100vw - 32px) on a phone) used
 * to run under a phone's zoom control, the engine's slim column at the canvas's right edge (growth-1213 walk A: the
 * viewer card covered the column's top at 390px).
 */
export const DOCK_RIGHT_VAR = '--sb-dock-right-room'

/**
 * How much of the canvas's foot the dock covers ('NNpx'; null with no dock), for the few that rest above it: the Pen, a
 * room's badge, the architecture bar. Each carries it as --sb-corner-reserve on its own element (useCornerReserve), not
 * <html>: a custom property written there restyles every element of the slate (14 s on a 2,500-note slate).
 */
export const CORNER_RESERVE_VAR = '--sb-corner-reserve'
let cornerReserveNow = null
const cornerReserveListeners = new Set()
export const cornerReserve = () => cornerReserveNow
export function setCornerReserve(value) {
  if (value === cornerReserveNow) return
  cornerReserveNow = value
  for (const listener of cornerReserveListeners) listener()
}
export function onCornerReserve(listener) {
  cornerReserveListeners.add(listener)
  return () => cornerReserveListeners.delete(listener)
}
/** The style that gives an element the reserve: {} with no dock, so its own fallback holds. */
export const cornerReserveStyle = (value) => (value ? { [CORNER_RESERVE_VAR]: value } : {})
/** The dock's maxWidth: from its 16px left to the room DOCK_RIGHT_VAR keeps (without it, the canvas's right + 16px). */
export const DOCK_MAX_WIDTH = `calc(100vw - 16px - var(${DOCK_RIGHT_VAR}, calc(var(--sb-canvas-right, 0px) + 16px)))`

/**
 * The room dockRightRoom keeps, in px from the window's right edge: the canvas's right (Ask Slatebox beside it) + 16px,
 * or, while the zoom control (zoom: its box in viewport px, 0 wide when hidden) reaches up beside the dock (its top above
 * the dock's bottom, dockBottom in viewport px), everything from the control's left edge, plus gap.
 */
export function dockRightRoom({ innerWidth, canvasRight = 0, zoom = null, dockBottom = null, gap = 8 } = {}) {
  const base = Math.max(0, Math.round(Number(canvasRight) || 0)) + 16
  const width = Number(innerWidth)
  if (!zoom || !(zoom.right > zoom.left) || !(zoom.bottom > zoom.top) || !Number.isFinite(width)) return base
  // a control wholly below the dock (a wide screen's pill beside the add button) is not beside it
  if (Number.isFinite(Number(dockBottom)) && zoom.top >= Number(dockBottom)) return base
  return Math.max(base, Math.round(width - zoom.left + gap))
}

/**
 * From the canvas's bottom edge up to the dock's top, in px (never under the Undo/Redo row's 67px):
 * what the Pen and the agents' resting pointers keep clear of.
 */
export function dockReserve({ dockTop, innerHeight, canvasBottom = 0 }) {
  if (dockTop === null || dockTop === undefined) return 67
  const top = Number(dockTop)
  const height = Number(innerHeight)
  if (!Number.isFinite(top) || !Number.isFinite(height) || top <= 0) return 67
  return Math.max(67, Math.round(height - (Number(canvasBottom) || 0) - top))
}

/**
 * How much of the canvas's foot the bottom chrome covers, in px from the canvas element's bottom:
 * the highest top among the chrome boxes that reach into the canvas's lower half (Undo/Redo, who's
 * here, the dock), plus a margin, and never more than half the canvas. Boxes: [{ top, bottom, left,
 * right }] in viewport px; canvas: the canvas element's box. 0 when none sits there.
 */
export function chromeFootInset(boxes, canvas, margin = 8) {
  if (!canvas || !Number.isFinite(canvas.bottom) || !Number.isFinite(canvas.top)) return 0
  const middle = (canvas.top + canvas.bottom) / 2
  let top = Infinity
  for (const box of boxes || []) {
    if (!box || !(box.bottom > box.top) || !(box.right > box.left)) continue
    // Only what reaches into the canvas's lower half (a tall dock counts up to the middle).
    if (box.bottom <= middle || box.top >= canvas.bottom) continue
    top = Math.min(top, Math.max(box.top, middle))
  }
  return Number.isFinite(top) ? Math.max(0, Math.round(canvas.bottom - top + margin)) : 0
}

/** The start card with only its button: 60px, and the 12px it keeps from what is above and under it. */
const CARD_GAP = 12
const CARD_LEAST = 60 + 2 * CARD_GAP
const CARD_WIDE = 440
const CARD_TALL = 392
const BUTTON_WIDE = 184

/**
 * Where an empty slate's start card ("Your slate is ready", SlateWelcome.jsx) stands while a call is on, so that no part
 * of the call lies over its buttons. Boxes are { top, bottom, left, right } in viewport px. box: what the card is centered
 * in; call: the call's line, circles and buttons; tools: the canvas's own (Undo and Redo, who's here, zoom); foot: what
 * the card keeps clear at its foot without a call.
 * → null: nothing is in its way, it stays where it is. { top, bottom }: the room to leave over and under it, in px: over
 * the call, or, where little canvas is left there (a phone with Ask Slatebox open), under it, between the tools.
 * { hidden: true }: no room for even its button; + Add and Ask Slatebox begin the slate then.
 */
export function startRoom({ box, call = [], tools = [], foot = 16 } = {}) {
  if (!box || !(box.bottom > box.top)) return null
  const middle = (box.left + box.right) / 2
  const across = (half) => (one) => one.right > middle - half - CARD_GAP && one.left < middle + half + CARD_GAP && one.bottom > box.top && one.top < box.bottom
  const under = call.filter(across(Math.min(CARD_WIDE, box.right - box.left - 32) / 2))
  if (!under.length) return null
  const top = Math.min(...under.map((one) => one.top))
  // a tall canvas: the whole card, in its middle, can end above the call
  const room = box.bottom - box.top - 16 - foot
  if (room > CARD_TALL && box.top + 16 + (room + CARD_TALL) / 2 + CARD_GAP <= top) return null
  if (top - box.top >= CARD_LEAST) return { top: CARD_GAP, bottom: Math.round(box.bottom - top + CARD_GAP) }
  const bottom = Math.max(...under.map((one) => one.bottom))
  if (box.bottom - bottom >= CARD_LEAST && !tools.some((one) => across(BUTTON_WIDE / 2)(one) && one.bottom > bottom)) return { top: Math.round(bottom - box.top + CARD_GAP), bottom: CARD_GAP }
  return { hidden: true }
}
