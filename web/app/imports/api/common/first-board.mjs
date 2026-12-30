// Which board is a slate's first one, from what the slate stores alone (slate-boards.mjs says how). It imports nothing, so
// that a file made from sources which only ask this (a diagram's text, /draw's worker) takes in no part of the engine.
export const MAIN_BOARD = 'main'
export const boardIdPattern = /^[a-z0-9]{1,12}$/

export const isBoard = record => record?.model?.kind === 'workshop' && Boolean(record.model.workshop)
/** A further board's number (b2, b3, …). */
export const boardNumber = id => Number(/^b(\d+)$/.exec(id)?.[1] ?? Infinity)

/** The further boards a slate stores (boards.<id>), in the order they were added: [id, record]. */
export function furtherBoards(slate) {
  const stored = slate?.boards && typeof slate.boards === 'object' && !Array.isArray(slate.boards) ? slate.boards : {}
  return Object.entries(stored).filter(([id, record]) => boardIdPattern.test(id) && id !== MAIN_BOARD && isBoard(record))
    .sort(([a], [b]) => boardNumber(a) - boardNumber(b) || (a < b ? -1 : a > b ? 1 : 0))
}

/** The smart component of the first board still on the slate, or null. */
export const firstWorkshop = slate => (isBoard(slate?.creative) ? slate.creative : furtherBoards(slate)[0]?.[1])?.model.workshop ?? null
