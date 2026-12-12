// Where focus goes when an agent's details (AgentDetails, AgentPresenceListener.jsx) close with Escape or a click
// outside: back to the element they opened at (the agent trigger), while it is still on the page and can take it. Closed
// by "Ask in chat", nothing is given back: Ask Slatebox's box takes focus at once (r2w2-1213: the popover's own restore
// left focus on the page body for ~350 ms). No React or Meteor here, so a plain Node test reads it.
export function agentDetailsReturn(anchorEl) {
  if (!anchorEl || anchorEl.isConnected === false || typeof anchorEl.focus !== 'function') return false
  anchorEl.focus()
  return true
}

// The popover's onClose: focus goes back once it has closed, not inside onClose. There the popover is still open and its
// focus trap takes focus straight back into it, so it would end on the page body once the popover went (review of
// r2w2-1213: Escape left focus on the body). `later`: how to wait (setTimeout; a test passes its own).
export function agentDetailsClosed(anchorEl, later = setTimeout) {
  later(() => agentDetailsReturn(anchorEl), 0)
}
