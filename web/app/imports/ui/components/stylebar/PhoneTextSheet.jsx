import React from 'react'
import { Sheet } from './parts'

// How far the phone's keyboard reaches up the screen: the part of the page the visual viewport no longer shows at
// the bottom. iOS Safari, and Android Chrome by default, lay the keyboard over the page, so a sheet fixed to the
// bottom would sit under it with Save out of reach.
function keyboardHeight(win) {
  const view = win?.visualViewport
  if (!view) return 0
  return Math.max(0, Math.round(win.innerHeight - (view.height + view.offsetTop)))
}

/**
 * A phone's text editor for one note (NoteBar's Text, simple mode): a sheet with the note's words in a box sized for
 * a thumb, kept above the phone's keyboard. Save sends one onNodeTextChanged through the bar's `send` (packageUp,
 * collab.invoke, collab.send): saved, shared and undoable like every edit. Loaded with the bar, not as its own chunk:
 * the box takes focus in the same tap that opens it (iOS opens the keyboard only then), and works offline.
 */
export default function PhoneTextSheet({ text = '', onSave, onClose }) {
  const [draft, setDraft] = React.useState(text)
  const [lift, setLift] = React.useState(0)
  const box = React.useRef(null)
  // Before paint, in the tap's own turn: the keyboard opens, with the words selected so typing replaces them.
  React.useLayoutEffect(() => {
    box.current?.focus()
    box.current?.select()
  }, [])
  React.useEffect(() => {
    const view = window.visualViewport
    if (!view) return undefined
    const follow = () => setLift(keyboardHeight(window))
    follow()
    view.addEventListener('resize', follow)
    view.addEventListener('scroll', follow)
    return () => { view.removeEventListener('resize', follow); view.removeEventListener('scroll', follow) }
  }, [])
  const save = (event) => {
    event?.preventDefault()
    if (draft !== text) onSave(draft)
    onClose()
  }
  return (
    <Sheet title="Edit text" onClose={onClose} style={lift ? { bottom: lift, maxHeight: `calc(100% - ${lift}px - 16px)` } : undefined}>
      <form className="sb-text-sheet" onSubmit={save}>
        <textarea ref={box} data-autofocus="" aria-label="Note text" value={draft} rows={3} maxLength={5000}
          onChange={(event) => setDraft(event.target.value)} />
        <div className="sb-text-sheet-actions">
          <button type="button" className="sb-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="sb-primary" data-text-save="">Save</button>
        </div>
      </form>
    </Sheet>
  )
}
