// A comment bubble the server stored (comments.start, common/comment-bubble.mjs), drawn on an open page: as someone else's
// step, so no undo here takes it away, and sent to nobody, as every page draws it itself.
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
