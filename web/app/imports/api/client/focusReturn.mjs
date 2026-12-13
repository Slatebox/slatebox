// Focus a part of the page gives back on purpose as it closes (the agent details, AgentPresenceListener.jsx: Escape or a
// click outside puts it back on the agent trigger). canvasKeys.js hands the keyboard back after a press by blurring a
// button the press left it on; a control given focus back this way keeps it instead (r2w3-1213 walk B: the trigger was
// blurred ~244 ms after the details returned focus, so it ended on the page body). The next press clears it.
let returned = null

/** Put focus back on `element` and mark it as given back. Whether it took focus. */
export function returnFocus(element) {
  if (!element || element.isConnected === false || typeof element.focus !== 'function') return false
  element.focus()
  const took = element.ownerDocument?.activeElement === element
  returned = took ? element : null
  return took
}

/** Whether `element` is where focus was last given back (and nothing has been pressed since). */
export const focusWasReturnedTo = (element) => Boolean(element) && element === returned

/** A press of the mouse or a finger: what was given back is no longer special. */
export function clearReturnedFocus() {
  returned = null
}
