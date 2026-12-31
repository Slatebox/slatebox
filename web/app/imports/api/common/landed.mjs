// What Slatebox's own agent made on an empty slate is on the slate at once (server/exec/landing.mjs). What the page knows of the last
// one: whether it is as it landed, so that Undo and Make it again stand under what was said of it. MIT, no Meteor, no React
// (scripts/first-drawing-page.test.mjs).

export const LANDED_WORDS = Object.freeze({
  undo: 'Undo',
  again: 'Make it again',
  gone: 'I took it off. The slate is empty again.',
  goneBeside: 'I took it off. The board is as it was.',
  back: 'The one before is back.',
  notHere: 'The drawing was made, but it isn’t on your slate yet. Try again: it costs nothing more.',
})

/** The same in a board's panel, which has no Try again. how: standsHere.mjs. What is stored is seen by loading the page; another request asks the agent anew. */
export const notHereBeside = (how) => LANDED_WORDS.notHere.replace(/ Try again:.*$/, how === 'missing' ? ' Ask for it once more.' : ' Load the page again to see it.')

/** Whether a page's notes (its readNodes) are none: what is asked for then may land by itself, if the server finds so too. */
export const noNotes = (nodes) => { try { return JSON.parse(nodes).length === 0 } catch { return false } }

/**
 * A board that landed, as one step of the canvas's undo history (recordHostStep). one: { id, seal } as it landed; call(method, ...args):
 * a method of nativeCanvas on this slate; off(answer): it is off the slate; on(landed): it is there again, as Keep would have put it.
 */
export function boardStep({ id, seal = null }, { call, off, on }) {
  const step = (work) => async () => {
    try { await work(); return { ok: true } } catch (error) { return { ok: false, keep: true, message: error?.reason || 'That could not be undone. Try again.' } }
  }
  return {
    label: 'Add the board',
    undo: step(async () => off(await call('nativeCanvas.takeBack', id))),
    redo: step(async () => {
      const { landed } = await call('nativeCanvas.land', id, seal)
      if (!landed) throw Object.assign(new Error('not empty'), { reason: 'Something else is on this slate now, so the board stays off. Ask for it again.' })
      seal = landed.seal ?? seal
      on(landed)
    }),
  }
}

/**
 * The mark of the board that landed on this slate by itself ({ id, uid, boardId, landed }), whatever was kept after it, or null.
 * last: the slate's lastNativeCanvasProposal, which names what was kept last and carries that board's mark along (boardMark).
 */
export const landedBoard = (last) => {
  const { id, uid, boardId, landed, board = null } = last ?? {}
  return landed && boardId ? { id, uid, boardId, landed } : board
}
/** What the mark of the next thing kept there carries of it: { board } or {}. */
export const boardMark = (last) => { const board = landedBoard(last); return board ? { board } : {} }

const landed = new Map() // by share id, for as long as the page is open: the undo history it goes with ends with the page too
export const landedOn = (shareId) => landed.get(shareId) ?? null
/** one: { turn, id, via, kind ('drawing' | 'design' | 'board'), reply: what was said of it } */
export const nowLanded = (shareId, one) => { landed.set(shareId, { ...one, phase: 'coming', as: null, seen: null, again: false }) }
/** They have asked for something else: its time is over. */
export const landedOver = (shareId) => landed.delete(shareId)

/** Whether nothing of it is there. (A drawing beside the boards the start page built leaves them where they are.) */
export const offAgain = ({ kind }, { nodes, board = null }) => noNotes(nodes) && (kind !== 'board' || !board)

/**
 * 'coming' (not drawn here yet), 'here' (as it landed), 'gone' (taken off again: the slate is empty) or 'changed'. nodes: the slate's
 * notes now; board: the slate's board now ({ revision }) or null.
 */
export function phaseNow(one, { nodes, board = null }) {
  const isBoard = one.kind === 'board', empty = offAgain(one, { nodes, board })
  if (one.as === null) {
    if (isBoard ? !board : empty) return 'coming'
    // (a note's size settles a moment after it is drawn: as it landed is how it stands still)
    if (one.seen !== nodes) { one.seen = nodes; return 'coming' }
    one.as = nodes
    return 'here'
  }
  if (empty) return 'gone'
  return one.as === nodes && (!isBoard || board?.revision === 0) ? 'here' : 'changed'
}

/** Looks once more. → whether what is offered changed */
export function lookAgain(shareId, now) {
  const one = landed.get(shareId)
  if (!one) return false
  const phase = phaseNow(one, now)
  if (phase === one.phase) return false
  one.phase = phase
  return true
}
