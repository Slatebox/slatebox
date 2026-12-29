import { withMine } from '../common/restored-notes.mjs'

// Whatever reads the whole slate off the page and draws it again (a version put back, the slate read again for a right that came
// back) goes one after another on one page: read while another is being drawn, it would send out what that one replaces.
const turns = new WeakMap()
export function inTurn(slate, work) {
  const engine = slate.v2 ?? slate
  const mine = (turns.get(engine) ?? Promise.resolve()).then(async () => {
    // (and what the room is drawing on it is let finish)
    while (engine.whenBuilt?.()) await engine.whenBuilt() // eslint-disable-line no-await-in-loop
    return work()
  })
  turns.set(engine, mine.catch(() => {}))
  return mine
}

// Steps of this person's own that are still being drawn, and are said to the room only after that.
const steps = new WeakMap()
/** One such step: `work` draws and says it. */
export async function asOwnStep(engine, work) {
  steps.set(engine, (steps.get(engine) ?? 0) + 1)
  try { return await work() } finally { steps.set(engine, steps.get(engine) - 1) }
}
/** Whether one is, or an undo or redo of theirs (`isRestoring`: private in slateboxjs src/core/UndoRedo.ts). */
export const ownStepsWait = (engine) => Boolean(engine.undoRedo?.isRestoring || steps.get(engine))

// The whole slate drawn again as one step of this person's own undo (a style worn or taken off, changes made offline): here,
// in the room, and in the next save. `removed` says which notes it takes away: a page keeps a note this one never had
// (an agent's, saved a moment ago) rather than lose it. `before`: notes this person took away before the page was drawn.
// `did` names all that changed, as an undo does: this person's own change, in a save too, out of all the slate holds
// (heard-changes.mjs).
export const replaceInOwnStep = (engine, doc, action, before = []) => asOwnStep(engine, async () => {
  const snapshot = JSON.stringify(doc)
  const stays = new Set((doc.nodes || []).map((note) => note?.options?.id))
  const removed = [...new Set([...(engine.nodes?.allNodes ?? []).map((note) => note.options.id), ...before])].filter((id) => !stays.has(id))
  const was = engine.undoRedo?.beforeRemote?.()
  await engine.ownStep(() => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot } }))
  const did = was && engine.undoRedo.changesSince?.(was)
  engine.broadcast?.('onSlateReplaced', { action, snapshot, removed, ...(did && { did }) })
  return snapshot
})

/**
 * Whether a change from the room is an earlier version someone put back after this page asked for the slate (askedAt, 0 for
 * a slate drawn from the copy on this device). The room keeps that change for days and hands it to every page that joins:
 * one that opened later was drawn from the store as it was after it. By the two machines' clocks: one that is wrong by
 * some minutes can only say it once more, or not, around the restore itself.
 */
export const restoredSince = (pkg, askedAt) =>
  pkg?.type === 'onSlateReplaced' && pkg.data?.action === 'restored' && !(pkg.timestamp <= askedAt)

/** What of this page's person a version replaced (`patches`), on the slate as it is now, as one step of theirs. */
export async function putMineBack(slate, patches) {
  const engine = slate.v2 ?? slate
  await replaceInOwnStep(engine, patches.reduce(withMine, JSON.parse(engine.exportJSON())), 'put-back')
}

/**
 * What everyone who has the slate open is told of a restored version. `notKept`: what this page's person had changed in it a
 * moment before, as a patch or a list of them (drawRestored.mjs): it is not in the version, and they can put it back, as a step of their own.
 * `of`: their account, null for a guest (ui/jotai/notices.mjs). `notesBack`: only notes that had been removed came back, the rest is as it was.
 */
export function restoredNotice(notKept = null, slate = null, of = null, notesBack = false) {
  const text = notesBack ? 'Notes that were removed are back on this slate.' : 'An earlier version of this slate was restored.'
  const patches = [notKept ?? []].flat()
  if (!patches.length) return { visible: true, severity: 'info', autoHide: 8000, text }
  const notes = new Set(patches.flatMap((one) => [...one.changed.map(({ id }) => id), ...one.added.map((note) => note.options.id), ...one.removed])).size
  const where = notes > 1 ? ` to ${notes} notes` : notes ? ' to a note' : '' // eslint-disable-line no-nested-ternary
  return {
    visible: true, severity: 'warning', stay: true, holds: true, of, text, line2: `What you changed${where} isn't in it.`,
    action: { label: 'Put mine back', run: () => putMineBack(slate, patches) },
  }
}
