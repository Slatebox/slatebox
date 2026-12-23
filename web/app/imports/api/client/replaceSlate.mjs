// The whole slate drawn again as one step of this person's own undo (a style worn or taken off, changes made offline): here,
// in the room, and in the next save. `removed` says which notes it takes away: a page keeps a note this one never had
// (an agent's, saved a moment ago) rather than lose it (the engine's solidKeep.ts).
export async function replaceInOwnStep(engine, doc, action) {
  const snapshot = JSON.stringify(doc)
  const stays = new Set((doc.nodes || []).map((note) => note?.options?.id))
  const removed = (engine.nodes?.allNodes ?? []).map((note) => note.options.id).filter((id) => !stays.has(id))
  await engine.ownStep(() => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot } }))
  engine.broadcast?.('onSlateReplaced', { action, snapshot, removed })
  return snapshot
}
