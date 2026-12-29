// The slate's name, when the server gave it (a board that named an untitled slate, or one that was renamed): held by what is drawn
// here and by every step Undo and Redo can go back to. A step is a whole slate, its name included, and going back to one from
// before the name would put the old name on the slate, and save it. MIT, no Meteor, no React.
export function nameSlate(slate, name) {
  const engine = slate.v2 ?? slate, { undoRedo } = engine
  const before = undoRedo?.beforeRemote?.()
  slate.options.name = name
  if (slate.v2?.options) slate.v2.options.name = name
  if (before) undoRedo.absorbRemote?.(before)
}
