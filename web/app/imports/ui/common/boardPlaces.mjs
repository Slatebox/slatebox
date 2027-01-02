// The smart components (boards) drawn on the page's canvas, for 3D (components/solid/liveSlate.mjs) and the outline
// (seenReading.mjs): a board is no note, so the notes say nothing of it, and only the canvas knows how large it is drawn.
const engineOf = (slate) => slate?.v2 ?? slate
const boards = new WeakMap(), watching = new WeakMap() // engine → board id → read(); engine → who hears of a change

/** What there is to say of a board now: its title, and the box it fills with its title row, in the slate's units. */
const said = (read) => { try { const { value, frame } = read() ?? {}; return frame?.width > 0 && frame.height > 0 ? { title: String(value?.title ?? ''), box: { x: frame.x, y: frame.y, width: frame.width, height: frame.height } } : null } catch { return null } }

/** The boards on this slate, the first one first: [{ id, title, box }] */
export const boardsOn = (slate) => [...(boards.get(engineOf(slate)) ?? [])].map(([id, read]) => ({ id, ...said(read) })).filter(({ box }) => box)

/** The cards of a board, as it is drawn here now. */
export const cardsOn = (slate, id) => { try { return boards.get(engineOf(slate))?.get(id)?.()?.value?.cards ?? [] } catch { return [] } }

/**
 * A board is still on its way: one has its place here but is not drawn yet, or none has come where the page expects one.
 * Once the last board is taken off the slate, none is on its way.
 */
export function boardsComing(slate, expected = false) {
  const here = boards.get(engineOf(slate))
  return here ? here.size > 0 && !boardsOn(slate).length : Boolean(expected)
}

/** A board may stand elsewhere, be another size or have another name. */
export const boardsSettled = (slate) => { for (const tell of [...(watching.get(engineOf(slate)) ?? [])]) tell() }

/** read() → the board (attachWorkshop's), until the returned function is called. */
export function boardStands(slate, id, read) {
  const engine = engineOf(slate), all = boards.get(engine) ?? new Map()
  boards.set(engine, all.set(id, read))
  boardsSettled(engine)
  return () => { if (all.get(id) !== read) return; all.delete(id); boardsSettled(engine) }
}

/** changed() is called when a board came, went, or is not as it was. Until the returned function is called. */
export function onBoardsChange(slate, changed) {
  const engine = engineOf(slate), all = watching.get(engine) ?? new Set()
  let last = JSON.stringify(boardsOn(engine))
  const tell = () => { const now = JSON.stringify(boardsOn(engine)); if (now !== last) { last = now; changed() } }
  watching.set(engine, all.add(tell))
  return () => { all.delete(tell) }
}
