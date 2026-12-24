// Ctrl or Cmd+V when both a photo and notes could be pasted. Notes copied on the canvas live in the engine, not on the
// clipboard, and while it holds some the engine takes the key before the browser says what is on the clipboard: a photo
// copied after them could never be pasted. So the key is held for the moment it takes the browser's paste to arrive, and
// the later of the two wins:
//   - notes copied here since this window was last left: the notes, as always (the key is not even held);
//   - else a photo on the clipboard, unless it is the one pasted before the notes were copied;
//   - else the notes, through the same key again.
// No Meteor and no engine beyond its element, so it is tested as it is (scripts/photo-paste.test.mjs).
const signature = (files) => files.map((file) => `${file.type}:${file.size}`).join('|')

export function createPasteOrder({ target, slate, view = target.defaultView }) {
  let copiedHere = false
  let copied = false
  let before = ''
  let last = ''
  let passing = false
  let held = null
  let taken = false

  const typing = () => slate?.nodes?.allNodes?.some((node) => node?.editor?.isInlineEditing?.())
  /** Whether a paste belongs to the canvas: nobody is typing, and the focus is the page's or the canvas's. */
  const ours = (el) => {
    if (!slate?.element) return false
    if (el?.closest?.('input, textarea, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [aria-modal="true"]')) return false
    if (typing()) return false
    return !el || el === target.body || el === target.documentElement || el === target || slate.element.contains(el)
  }
  const key = (event) => {
    if (passing || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
    const letter = String(event.key).toLowerCase()
    if (letter === 'c' && ours(event.target) && slate.getSelectedNodes?.().length) { copiedHere = true; copied = true; before = last }
    if (letter !== 'v' || copiedHere || !copied || !ours(event.target)) return
    event.stopImmediatePropagation()
    held = event
    taken = false
    // Some browsers send no paste event for an empty clipboard: the notes are then pasted a moment later.
    view.setTimeout(() => { if (held === event && !taken) replay() }, 120)
  }
  // The held key again, for the engine alone. → whether it pasted notes.
  function replay() {
    const event = held
    held = null
    if (!event) return false
    passing = true
    const again = new view.KeyboardEvent('keydown', { key: event.key, code: event.code, ctrlKey: event.ctrlKey, metaKey: event.metaKey, bubbles: true, cancelable: true })
    ;(event.target?.isConnected ? event.target : target).dispatchEvent(again)
    passing = false
    return again.defaultPrevented
  }
  const left = () => { copiedHere = false }
  target.addEventListener('keydown', key, true)
  view.addEventListener('blur', left)
  return {
    ours,
    /** Whether the photo on the clipboard is the later of the two; remembers it as pasted. */
    photoWins(files) {
      const mark = signature(files)
      if (copied && mark === before) return false
      taken = true
      held = null
      last = mark
      return true
    },
    /** No photo to paste: the notes copied here are, when the key was held for them. */
    pasteNotes(event) {
      if (held && replay()) { event.preventDefault(); event.stopImmediatePropagation() }
    },
    stop() {
      target.removeEventListener('keydown', key, true)
      view.removeEventListener('blur', left)
    },
  }
}
