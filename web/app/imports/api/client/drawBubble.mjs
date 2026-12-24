// A comment bubble the server stored (comments.start, common/comment-bubble.mjs), drawn on an open page: as someone else's
// step, so no undo here takes it away, and sent to nobody, as every page draws it itself.
import { startedIn } from '../common/comment-bubble.mjs'
import { foldIntoBase } from '../common/slate-save-patch.mjs'

export async function drawBubble(slate, note) {
  const engine = slate.v2 ?? slate
  const here = () => engine.nodes?.allNodes?.find((node) => node?.options?.id === note.id)
  if (here()) return
  const draw = async () => {
    slate.collab.invoke([{ type: 'onNodeAdded', data: { nodeOptions: { ...note } } }])
    await here()?.ready
  }
  await (typeof engine.othersChange === 'function' ? engine.othersChange(draw) : draw())
}

// A started bubble is the server's: it stores it with its first comment, and takes it away with the last. The live room may
// hold a whole slate from in between (someone's Undo), and hands it to every page that joins; the page's next save would store
// the bubble again, with no comment on it.
const roomOf = (slate) => slate?.collab ?? slate?.v2?.collab
const inRoom = (slate) => startedIn(roomOf(slate)?.newestReplacement?.()?.pkg.data?.snapshot)
const gone = (slate, ids) => ids.forEach((id) => roomOf(slate).writeToRoom({ type: 'onNodeDeleted', data: { id } }, `gone:${id}`))

/** The server took these notes away: a room that still has a bubble among them is told. (Who may only read writes nothing there.) */
export function bubblesGone(slate, ids) {
  if (ids.length && roomOf(slate)?.synced) gone(slate, inRoom(slate).filter((id) => ids.includes(id)))
}

/**
 * The room has just been drawn: a started bubble it brought, and the server did not have when it handed over the slate or
 * since (the page's save base), leaves this page. Then the server is asked (`reopen`, slates.open): what it has after all is
 * drawn again, and of the rest the room is told. `stored(slate)`: the page's notes as a save sends them.
 * Resolves once the page is without them; `settled` once the server was asked.
 */
export async function dropStrayBubbles(slate, reopen, stored) {
  const engine = slate.v2 ?? slate
  const here = new Set((engine.nodes?.allNodes ?? []).map((node) => node?.options?.id))
  const stray = slate.saveBase ? inRoom(slate).filter((id) => here.has(id) && !slate.saveBase.notes.has(id)) : []
  if (!stray.length) return { settled: Promise.resolve() }
  await engine.othersChange(() => roomOf(slate).invoke(stray.map((id) => ({ type: 'onNodeDeleted', data: { id } }))))
  const settle = async () => {
    const notes = (await reopen())?.slateBase?.nodes
    if (!Array.isArray(notes)) return
    const has = new Map(notes.map((note) => [note?.options?.id, note.options]))
    for (const id of stray.filter((one) => has.has(one) && !slate.saveBase.notes.has(one))) {
      await drawBubble(slate, has.get(id)) // eslint-disable-line no-await-in-loop
      foldIntoBase(slate.saveBase, stored(slate).filter((note) => note?.options?.id === id))
    }
    gone(slate, stray.filter((id) => !has.has(id)))
  }
  // (not answered: the page is right, and the next page that opens asks again)
  return { settled: settle().catch(() => {}) }
}
