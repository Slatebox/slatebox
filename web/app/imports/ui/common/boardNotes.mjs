// What the slate's boards draw on the canvas (lanes, cards, their rows), as places nothing new may stand on. The saved notes
// leave these out (the engine's isDerivedNode: a board draws them from its own model). Their places only: nothing to change.
// (The engine keeps the notes of a preview out of what is saved too: those are no board's.)
/** engine: the open slate's v2. → [{ options: { id, xPos, yPos, width, height } }] */
export const boardNotes = (engine) => (typeof engine?.isDerivedNode !== 'function' ? [] : (engine.nodes?.allNodes ?? []).filter((node) => engine.isDerivedNode(node) && !String(node.options?.id).startsWith('preview-')).map(({ options: o }) => ({
  options: { id: `board-${o.id}`, xPos: o.x ?? o.xPos, yPos: o.y ?? o.yPos, width: o.width, height: o.height }, relationships: { associations: [] },
})))
