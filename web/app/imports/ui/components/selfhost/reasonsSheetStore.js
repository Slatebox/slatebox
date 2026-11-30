// Opens the header's Do more sheet from anywhere (a hint beside signed-off versions, Live or recipes),
// on the reason that came up. The header button (MoveToCloudButton) listens and opens it, so the sheet
// exists once and only where the header shows it: for this server's administrator.
const listeners = new Set()

/** Ask the header to open the sheet, scrolled to and marking this reason (an id from selfhost-reasons.mjs). */
export function openReasonsSheet(focus = null) {
  listeners.forEach((listener) => listener(focus))
}

/** The header's subscription: listener(focus) on every request; returns the unsubscribe. */
export function onReasonsSheetRequest(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
