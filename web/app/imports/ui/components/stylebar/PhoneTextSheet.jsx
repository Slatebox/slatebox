import React from 'react'
import { Sheet } from './parts'

/**
 * A phone's text editor for one note (NoteBar's Text, simple mode): a sheet from the bottom with the note's
 * words in a box sized for a thumb and the phone's keyboard. Save sends one onNodeTextChanged through the bar's
 * `send` (packageUp, collab.invoke, collab.send): saved, shared and undoable like every edit. Its own chunk,
 * loaded the first time Text is tapped.
 */
export default function PhoneTextSheet({ text = '', onSave, onClose }) {
  const [draft, setDraft] = React.useState(text)
  const box = React.useRef(null)
  // The box takes the keyboard with the words selected, so typing replaces them and a tap places the caret.
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => { box.current?.focus({ preventScroll: true }); box.current?.select() })
    return () => cancelAnimationFrame(frame)
  }, [])
  const save = (event) => {
    event?.preventDefault()
    if (draft !== text) onSave(draft)
    onClose()
  }
  return (
    <Sheet title="Edit text" onClose={onClose}>
      <form className="sb-text-sheet" onSubmit={save}>
        <textarea ref={box} aria-label="Note text" value={draft} rows={4} maxLength={5000}
          onChange={(event) => setDraft(event.target.value)} />
        <div className="sb-text-sheet-actions">
          <button type="button" className="sb-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="sb-primary" data-text-save="">Save</button>
        </div>
      </form>
    </Sheet>
  )
}
