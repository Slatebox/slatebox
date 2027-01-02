import React from 'react'
import { Sheet } from './parts'
import { holdPhoneText } from '../../../api/client/phone-text.mjs'
import { useBeforeLeaving } from '../../common/useLast'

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
 *
 * Only Cancel leaves the typed words out. However else the sheet goes (its Close, a tap beside it, the phone turned, Back,
 * the page itself), they are put on the note it was opened on, as a click away from a note on a computer does.
 */
export default function PhoneTextSheet({ text = '', noteId = null, onSave, onClose }) {
  const [draft, setDraft] = React.useState(text)
  // The note as the sheet opened on it (onSave writes to that note, whatever is selected by the time the sheet goes), the
  // words it has from here, what is typed, and whether that is still to be kept.
  const opened = React.useRef({ text, onSave })
  const stored = React.useRef(text)
  const typed = React.useRef(text)
  const waits = React.useRef(true)
  const take = React.useCallback(() => {
    const words = waits.current && typed.current !== stored.current ? typed.current : null
    waits.current = false
    return words
  }, [])
  const keep = React.useCallback(() => {
    const words = take()
    if (words === null) return
    // (also run while the page takes the sheet down: a refusal there must not take the page with it)
    try { opened.current.onSave(words) } catch (error) { console.error('the note was not changed', error) } // eslint-disable-line no-console
  }, [take])
  // A layout effect: its end runs before the slate is taken down with the page (Canvas.jsx).
  React.useLayoutEffect(() => {
    waits.current = true
    const letGo = holdPhoneText(() => {
      const words = take()
      return words === null ? null : { id: noteId, text: words }
    })
    return () => { letGo(); keep() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // The page goes or is hidden: the words are on the note before what waits is sent, so they are in it.
  useBeforeLeaving((why) => {
    const words = typed.current
    keep()
    if (why !== 'hidden') { onClose(); return }
    // only hidden (another app on the phone, which may then end this one without a word): the writing goes on from them
    stored.current = words
    waits.current = true
  })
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
    keep()
    onClose()
  }
  // (after the page was hidden, what was typed is on the note already: Cancel puts back what the sheet opened with)
  const cancel = () => {
    typed.current = opened.current.text
    keep()
    onClose()
  }
  return (
    <Sheet title="Edit text" onClose={onClose} style={lift ? { bottom: lift, maxHeight: `calc(100% - ${lift}px - 16px)` } : undefined}>
      <form className="sb-text-sheet" onSubmit={save}>
        <textarea ref={box} data-autofocus="" aria-label="Note text" value={draft} rows={3} maxLength={5000}
          onChange={(event) => { typed.current = event.target.value; setDraft(event.target.value) }} />
        <div className="sb-text-sheet-actions">
          <button type="button" className="sb-quiet" onClick={cancel}>Cancel</button>
          <button type="submit" className="sb-primary" data-text-save="">Save</button>
        </div>
      </form>
    </Sheet>
  )
}
