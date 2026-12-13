// Where focus goes when an agent's details (AgentDetails, AgentPresenceListener.jsx) close with Escape or a click
// outside: back to the element they opened at (the agent trigger), while it is still on the page and can take it, and
// it stays there (returnFocus: canvasKeys.js no longer hands it back by blurring the trigger, r2w3-1213 walk B). Closed
// by "Ask in chat", nothing is given back: Ask Slatebox's box takes focus (focusChatBox). No React or Meteor here, so a
// plain Node test reads it.
import { returnFocus } from '../../../api/client/focusReturn.mjs'

export function agentDetailsReturn(anchorEl) {
  return returnFocus(anchorEl)
}

// The popover's onClose: focus goes back once it has closed, not inside onClose. There the popover is still open and its
// focus trap takes focus straight back into it, so it would end on the page body once the popover went (review of
// r2w2-1213: Escape left focus on the body). `later`: how to wait (setTimeout; a test passes its own).
export function agentDetailsClosed(anchorEl, later = setTimeout) {
  later(() => agentDetailsReturn(anchorEl), 0)
}

// Menus and popovers that may still hold focus while they close (MUI's portals).
const CLOSING = '.MuiPopover-root, .MuiModal-root, .MuiPopper-root'

/**
 * "Ask in chat": focus Ask Slatebox's box now, and keep it there while the agent's details close. Their popover's
 * focus trap can take focus into it until it has closed; once it leaves the page focus would fall to the page body
 * (r2w3-1213 walk B: body from ~180 to ~600 ms, until a retry). So whenever the page changes and focus is on nothing,
 * the box takes it at once (a MutationObserver runs before the next paint), for `within` ms or until a person moves
 * focus somewhere else or presses anything. `box`: the box, or a function that returns it (it may still be mounting). `doc`: the page.
 * Returns the function that stops watching.
 */
export function focusChatBox(box, { within = 1500, doc = globalThis.document } = {}) {
  const win = doc?.defaultView
  if (!doc?.body || !win) return () => {}
  const current = () => (typeof box === 'function' ? box() : box)
  const onNothing = () => {
    const active = doc.activeElement
    return !active || active === doc.body || active === doc.documentElement
  }
  const take = () => {
    const el = current()
    if (el?.isConnected && typeof el.focus === 'function' && doc.activeElement !== el) el.focus()
  }
  let watch = null
  let timer = 0
  const stop = () => {
    watch?.disconnect()
    watch = null
    win.clearTimeout(timer)
    doc.removeEventListener('focusin', moved, true)
    doc.removeEventListener('pointerdown', stop, true)
  }
  // Focus a person put somewhere else (not the box, not a closing popover): theirs, so stop.
  function moved(event) {
    const target = event.target
    if (target === current() || target === doc.body || target?.closest?.(CLOSING)) return
    stop()
  }
  take()
  watch = new win.MutationObserver(() => { if (onNothing()) take() })
  watch.observe(doc.body, { childList: true, subtree: true })
  doc.addEventListener('focusin', moved, true)
  // A press anywhere is the person's next move, even on something that takes no focus.
  doc.addEventListener('pointerdown', stop, true)
  timer = win.setTimeout(stop, within)
  return stop
}
