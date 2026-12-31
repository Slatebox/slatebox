// The keys of the buttons that keep or discard what an agent suggests (KeepBar.jsx). They stand on the canvas, which hears every key on
// the page: with a note selected, Enter opened its words instead of pressing the button, and Delete took the note away.
import { useEffect } from 'react'

/** For onKeyDown of what holds the buttons. Enter held down presses once: after the first press another change stands there. */
export function ownKeys(event) {
  if (event.key === 'Enter' && event.repeat) event.preventDefault()
  // (Escape, Tab and what goes with Ctrl or Cmd stay the page's: away from here, the next control, Undo)
  if (event.key !== 'Escape' && event.key !== 'Tab' && !event.ctrlKey && !event.metaKey) event.stopPropagation()
}

/** A press on the canvas leaves the keyboard where it is. After one outside of `box` it is no longer on a button in it: what is typed then is for the note that was pressed. */
export function useKeysBack(box) {
  useEffect(() => {
    if (!box) return undefined
    const pressed = ({ target }) => { if (box.contains(document.activeElement) && !box.contains(target)) document.activeElement.blur() }
    document.addEventListener('pointerdown', pressed, true)
    return () => document.removeEventListener('pointerdown', pressed, true)
  }, [box])
}
