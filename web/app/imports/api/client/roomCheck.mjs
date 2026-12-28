// A live room keeps what people did on a slate for days and lays it over the slate for whoever opens it. It is never told of an
// agent's edit or a Keep, so of what those changed it still has the old, and the page's next save would store that. So once the
// room is drawn, the page asks the server about the values that differ from what it loaded (slates.open `roomSays`), and draws
// the stored ones where an agent's edit is the newer. Until it is answered its saves say so (`uncheckedRoom`, saveSlateLite.js),
// and the server leaves such values out. Nothing goes to the room, and nothing waits: typing, drawing and saves go on.
import { backsBehind, baseWith, differing, stillShown, withValues } from '../common/room-check.mjs'

const ASK_AGAIN_MS = [1000, 4000, 15000]

/**
 * Resolves once everything the room sent is drawn. What a room says while the slate still loads is queued in two steps: the
 * first waits for the load, and queues the drawing as it ends. The engine's whenApplied() is only the step that runs now, so
 * it is asked again for as long as a step runs (`applying`, private in slateboxjs src/core/Collab.ts; room-check.test.mjs
 * fails if a new engine names it otherwise).
 */
export async function roomDrawn(live, stopped = () => false) {
  while (!stopped() && live?.applying) await live.whenApplied() // eslint-disable-line no-await-in-loop
}

/** Whether the page has its room, once everything that holds is drawn. */
export async function roomJoined(live) {
  if (!live?.isCollabConnected?.() || live.synced === false) return false
  await roomDrawn(live)
  return true
}

// A note open for writing would close, and one the person is moving, sizing or turning be taken out of their hand
// (`isDragging`, `_moving`, `_frameGestures`: private in slateboxjs src/core/Node.ts and Slate.ts).
export const inHand = engine => Boolean(engine._moving) || ['resize', 'group-rotate'].some(hand => engine._frameGestures?.has(hand)) || (engine.nodes?.allNodes ?? []).some(node => node?.isDragging || node?.editor?.isInlineEditing?.())

const pause = ms => new Promise((resolve) => { setTimeout(resolve, ms) })

/**
 *   exported() the slate as a save sends it (exportForSave)
 *   ask(values) -> { stored: [{ id, path, value }] }; an answer without `stored` is a server that does not know the question
 *   typed() note id -> the words this page's person typed (own-words.mjs): theirs, never asked about nor left out
 *   onStored(values) what the page now shows instead
 *   drawn()  waited for once the room is drawn, before anything is asked
 * Resolves `done` once the page is right, or nothing can be learned; its saves go on saying what is still open.
 */
export function checkRoom(slate, { exported, ask, typed, writing = () => null, onStored = () => {}, drawn = async () => {}, again = ASK_AGAIN_MS }) {
  const engine = () => slate.v2 ?? slate
  const live = () => slate.collab ?? slate.v2?.collab
  let stopped = false
  let finished = false
  // null: the room is being drawn. Then: the values the server was asked about and has not answered for
  let open = null
  slate.uncheckedRoom = (page) => { // eslint-disable-line no-param-reassign
    // (before the room answers, the page shows nothing of it)
    if (finished || !live()?.joined) return null
    if (!open) return { typed: [...typed()].filter(([, text]) => typeof text === 'string').map(([id]) => id) }
    const only = stillShown(open, page).map(({ id, path }) => [id, path])
    return only.length ? { only } : null
  }
  const until = async (met) => { while (!stopped && !met()) await pause(100) } // eslint-disable-line no-await-in-loop
  // A note open for writing would close, and one the person is moving, sizing or turning be taken out of their hand
  // (`isDragging`, `_moving`, `_frameGestures`: private in slateboxjs src/core/Node.ts and Slate.ts).
  const busy = () => inHand(engine())

  // Draws the stored values where the page still shows what was asked about: not in the room, no step of anyone's undo.
  async function draw(stored) {
    await until(() => !busy())
    if (stopped) return
    const page = exported()
    const asked = new Map(stillShown(open, page).map(one => [`${one.id} ${one.path}`, one]))
    const values = stored.filter(({ id, path }) => asked.has(`${id} ${path}`))
    if (!values.length) return
    baseWith(slate.saveBase, values)
    onStored(values)
    const words = values.every(({ path, value }) => path === 'options.text' && value !== 'null')
    await engine().othersChange(() => (words
      ? values.forEach(({ id, value }) => live().exe({ type: 'onNodeTextChanged', data: { id, text: JSON.parse(value) } }))
      : engine().invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(withValues(page, values)) } })))
  }

  // The order is in no value asked about: an infographic's back is put where the store has it, on this page only.
  async function placeBacks() {
    if (!backsBehind(slate.saveBase, exported())) return
    await until(() => !busy())
    const order = stopped ? null : backsBehind(slate.saveBase, exported())
    if (order) await engine().othersChange(() => engine().invoker.onNodeToBack({ type: 'onNodeToBack', data: { id: order[0], order } }))
  }

  async function run() {
    await until(() => live()?.joined)
    if (stopped) return
    await roomDrawn(live(), () => stopped)
    if (stopped) return
    await drawn()
    if (stopped) return
    await placeBacks()
    if (stopped) return
    // (words go with which writing of the room they are: stored ones whose writer had read it came after it, late-words.mjs wroteAfter)
    open = differing(slate.saveBase, exported(), typed()).map((one) => { const at = one.path === 'options.text' && one.value !== 'null' ? writing(one.id, JSON.parse(one.value)) : null; return at ? { ...one, at } : one })
    for (let tries = 0; open.length && !stopped; tries += 1) {
      const answer = await ask(open).catch(() => undefined) // eslint-disable-line no-await-in-loop
      if (stopped) return
      if (answer !== undefined) {
        if (Array.isArray(answer?.stored)) await draw(answer.stored) // eslint-disable-line no-await-in-loop
        break
      }
      // (not answered: the page is as it is, and its saves go on saying so)
      if (tries >= again.length) return
      await pause(again[tries]) // eslint-disable-line no-await-in-loop
    }
    finished = true
  }
  // Only now may moves glide again: `draw` puts back the page as it reads it, and a note on its way would stay on the way.
  const done = run().catch((error) => { console.warn('The live room was not checked:', error?.message ?? error) }).finally(() => slate.roomDrawnAtOnce?.()) // eslint-disable-line no-console
  return { done, stop: () => { stopped = true; slate.roomDrawnAtOnce?.() } }
}
