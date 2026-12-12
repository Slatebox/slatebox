// A person's first board lands with a cheer (posture 2026-12-13, fun P2-1). delight.mjs has said what it plays since
// 12-11 ('first-board' 'landed': a glow sweeping across the board, a small burst and a chime), but nothing played it,
// so the conversion moment (a guest's first board, from a job card, their words or a launch-day welcome) landed with
// nothing. Canvas.jsx plays it once the board is drawn; with reduced motion the kit plays the still form (a glow on
// the board's last part and "Your board is ready"), never motion.
//
// Once per slate in this tab (sessionStorage), and only on a first-run slate nobody has changed yet: a reload, a
// second visit after an edit, or a teammate opening the slate later is not a first board. Pure: no DOM, no Meteor.

/** The sessionStorage key that remembers a slate's first board was cheered in this tab. */
export const FIRST_BOARD_KEY = 'slatebox.firstBoard:'
/** The wait after the board is drawn, so the canvas's own fit lands before the sweep. */
export const FIRST_BOARD_DELAY_MS = 600
/** The most parts the sweep runs across (a board's lanes, or a drawing's first notes). */
export const FIRST_BOARD_PATH_MAX = 8
/** The "How this board works" note beside a first board (server/first-slate-board.mjs HOW_NOTE_ID): never in the sweep. */
export const HOW_NOTE = 'first-run-how'

const notesOf = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : [])
  .filter((node) => node?.options?.id && node.options.id !== HOW_NOTE && !node.options.isComment)

/**
 * Whether this slate is a first board to cheer: a first-run slate (options.firstRun) that holds a board nobody has
 * changed yet. A workshop board: its creative revision is still 0. A drawing (typed steps, a welcome's page): the slate
 * has never been saved again (revision 0) and holds at least two notes besides the how-it-works note. A slate that is
 * only the person's words as one note is not a board.
 */
export function firstBoardDue(slate) {
  if (!slate?.options?.firstRun) return false
  if (slate.creative) return !(Number(slate.creative.revision) > 0)
  if (Number(slate.revision) > 0) return false
  return notesOf(slate).length >= 2
}

/**
 * The parts the sweep runs across, in order: a workshop board's lanes (`model.lanes`, named by `laneName`, the engine's
 * workshopNodeIds.lane), else the drawing's notes as the slate holds them. → [note id], at most FIRST_BOARD_PATH_MAX.
 */
export function firstBoardPath(slate, { model = null, laneName = (id) => `lane-${id}` } = {}) {
  const lanes = Array.isArray(model?.lanes) ? model.lanes : null
  const ids = lanes ? lanes.map((lane) => (lane?.id ? laneName(lane.id) : null)) : notesOf(slate).map((node) => node.options.id)
  return ids.filter((id) => typeof id === 'string' && id).slice(0, FIRST_BOARD_PATH_MAX)
}

/**
 * Takes this tab's one cheer for the slate: true the first time, false after (or when storage is blocked: no cheer
 * rather than one on every reload).
 */
export function claimFirstBoard(storage, shareId) {
  if (!storage || typeof shareId !== 'string' || !shareId) return false
  try {
    if (storage.getItem(FIRST_BOARD_KEY + shareId)) return false
    storage.setItem(FIRST_BOARD_KEY + shareId, '1')
    return true
  } catch {
    return false
  }
}
