// Undo and Redo from the keyboard right after a Keep in Ask Slatebox. The Keep puts the cursor in the message box,
// and the engine's Keyboard leaves keys in a text box alone; so the box hands these keys to the canvas while it is
// empty and nothing has been typed in it since the Keep, and no answer is being made or preview is open.
//
// MIT, no Meteor, no React (scripts/undo-after-keep.test.mjs).

/** The canvas step a key asks for, 'undo', 'redo' or null: the same keys the engine's Keyboard reads, never with Alt (AltGr arrives as Ctrl+Alt). */
export function undoKeyOf(event) {
  if (!event || event.altKey || !(event.ctrlKey || event.metaKey)) return null
  const letter = /^[a-z]$/i.test(event.key ?? '') ? event.key.toLowerCase() : event.code === 'KeyZ' ? 'z' : event.code === 'KeyY' ? 'y' : ''
  if (letter === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (letter === 'y' && !event.shiftKey) return 'redo'
  return null
}

/** Whether the message box passes Undo and Redo to the canvas now. */
export function keysGoToCanvas({ kept = false, text = '', busy = null, preview = null } = {}) {
  return Boolean(kept) && !text && !busy && !preview
}

/**
 * The canvas's step, as its Undo and Redo buttons take it: only by someone the buttons are shown to (`allowed`),
 * and only a step the engine says it can take now. Whether it was taken.
 */
export function canvasStep(slate, kind, allowed) {
  if (!allowed || !slate || (kind !== 'undo' && kind !== 'redo')) return false
  if (kind === 'undo' ? !slate.canUndo?.() : !slate.canRedo?.()) return false
  if (kind === 'undo') slate.undo()
  else slate.redo()
  return true
}
