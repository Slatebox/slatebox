// The whole slate drawn again as one step of this person's own undo (a style worn or taken off, changes made offline): here,
// in the room, and in the next save. `removed` says which notes it takes away: a page keeps a note this one never had
// (an agent's, saved a moment ago) rather than lose it. `before`: notes this person took away before the page was drawn.
// `did` names all that changed, as an undo does: this person's own change, in a save too, out of all the slate holds
// (heard-changes.mjs). `more`: what else the room is told of it.
export async function replaceInOwnStep(engine, doc, action, before = [], more = {}) {
  const snapshot = JSON.stringify(doc)
  const stays = new Set((doc.nodes || []).map((note) => note?.options?.id))
  const removed = [...new Set([...(engine.nodes?.allNodes ?? []).map((note) => note.options.id), ...before])].filter((id) => !stays.has(id))
  const was = engine.undoRedo?.beforeRemote?.()
  await engine.ownStep(() => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot } }))
  const did = was && engine.undoRedo.changesSince?.(was)
  engine.broadcast?.('onSlateReplaced', { action, snapshot, removed, ...(did && { did }), ...more })
  return snapshot
}

/**
 * Whether a change from the room is an earlier version someone put back after this page asked for the slate (askedAt, 0 for
 * a slate drawn from the copy on this device). The room keeps that change for days and hands it to every page that joins:
 * one that opened later was drawn from the store as it was after it. By the two machines' clocks: one that is wrong by
 * some minutes can only say it once more, or not, around the restore itself.
 */
export const restoredSince = (pkg, askedAt) =>
  pkg?.type === 'onSlateReplaced' && pkg.data?.action === 'restored' && !(pkg.timestamp <= askedAt)

/** ...and what its person is told. `notesBack`: only notes that had been removed came back, the rest is as it was (SlateSnapshots.jsx). */
export const restoredSays = (pkg) =>
  (pkg.data?.notesBack ? 'Notes that were removed are back on this slate.' : 'An earlier version of this slate was restored.')
