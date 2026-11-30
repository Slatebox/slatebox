// Opens the Do more sheet or the move panel from anywhere: the header's Do more button, or a hint
// beside signed-off versions or Live (on the reason that came up). ReasonsSheetHost listens and draws
// them; it is mounted once in Main.jsx for every signed-in page, the canvas included, so a request is
// never lost to a header that is not on screen.
const listeners = new Set()

/** Open the sheet, scrolled to and marking this reason (an id from selfhost-reasons.mjs), or null. */
export function openReasonsSheet(focus = null) {
  listeners.forEach((listener) => listener({ sheet: true, focus }))
}

/** Open the move panel itself (the header after a finished move). */
export function openMovePanel() {
  listeners.forEach((listener) => listener({ move: true }))
}

/** The host's subscription: listener(request) on every request; returns the unsubscribe. */
export function onReasonsSheetRequest(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether anything is listening (the host is mounted). */
export const reasonsSheetListening = () => listeners.size > 0
