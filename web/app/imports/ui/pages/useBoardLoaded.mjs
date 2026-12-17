// Whether the canvas page has its slate loaded, for the chrome around it (canvas boot TBT, 2026-12-17).
//
// The slate drawn turned the whole canvas's chrome on at once (the bars, the corner dock, the cards, Undo/Redo): one
// render that was a 0.13 s task of a phone's main thread (4x CPU) right after the slate drew. Now the rising edge is a
// deferred value (React's useDeferredValue): React first renders the page as it was, then renders the chrome in the
// background, in slices that give the thread back every few ms, and commits it once done. The slate is on screen the
// whole time; the server's shell gives way (markPageDrawn) once the chrome is in, as before.
//
// Turning off is immediate: another slate's address (the id moves on) never shows the last slate's chrome.
//
// MIT, React only (scripts/canvas-boot-tbt.test.mjs).
import { useDeferredValue } from 'react'

/** The page's board (Canvas.jsx nativeBoard, null until the slate is drawn) and the slate's address → loaded. */
export default function useBoardLoaded(nativeBoard, id) {
  const ready = nativeBoard?.routeKey === id
  const shown = useDeferredValue(ready)
  return ready && shown
}
