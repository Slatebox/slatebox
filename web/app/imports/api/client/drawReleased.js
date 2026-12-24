// The notes a course's knowledge check kept back (server/learn/check-copy.mjs), once this learner has answered it: drawn on
// the open page as someone else's step, as a started comment bubble is (drawBubble.mjs), and sent to nobody. The page they
// come to is only looked at: nothing of it is saved.
/** `stored`: the slate as the server hands it over now. `had`: the ids of the notes this page was given when it opened. → the notes drawn */
export async function drawReleased(slate, stored, had) {
  const engine = slate?.v2 ?? slate
  const one = (id) => engine?.nodes?.allNodes?.find((node) => node?.options?.id === id)
  const nodes = Array.isArray(stored?.nodes) ? stored.nodes : []
  const come = nodes.filter((node) => node?.options?.id && !had.has(node.options.id) && !one(node.options.id))
  if (!come.length || !slate?.collab) return []
  const ids = new Set(come.map((node) => node.options.id))
  const draw = async () => {
    slate.collab.invoke(come.map((node) => ({ type: 'onNodeAdded', data: { nodeOptions: { ...node.options } } })))
    await Promise.all(come.map((node) => one(node.options.id)?.ready))
    // the lines that start or end on one of them were left out with it
    for (const node of nodes) {
      for (const line of node.relationships?.associations ?? []) {
        if (!ids.has(line?.childId) && !ids.has(line?.parentId ?? node.options.id)) continue
        const from = one(line.parentId ?? node.options.id), to = one(line.childId)
        if (from?.relationships && to && !from.relationships.hasAssociationId?.(line.id)) from.relationships.addAssociation(to, { ...line })
      }
    }
  }
  await (typeof engine.othersChange === 'function' ? engine.othersChange(draw) : draw())
  return come.map((node) => node.options.id)
}
