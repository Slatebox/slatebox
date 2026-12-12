// Connect to… on a phone (wave-9 walk, 2026-12-12: a phone could not connect two notes). Lines stay a larger-screen
// tool on a phone (phones-simple-create: no plug dots, no line from a note's handles, no line styling: PHONE_NOTE_LIMITS),
// but one plain line between two notes is simple: tap a note, Connect in its bar, then tap the note to connect it to.
// A chip at the foot of the canvas says what to do and offers Cancel until then. The line is the slate's plain line,
// made through the note's relationships (saved, shared and undoable like any line); nothing about its look is asked.
// Pure, so node:test reads it; the canvas page (Canvas.jsx) and the note bar (NoteBar.jsx) use it.

export const PHONE_CONNECT_COPY = Object.freeze({
  button: 'Connect',
  label: 'Connect to another note',
  status: 'Tap the note to connect to.',
  title: 'Connecting.',
  cancel: 'Cancel',
  refused: 'That note cannot take a line.',
})

/**
 * Whether a note can take a plain line here, by the rules a person's line follows everywhere but the phone's own
 * limit: not locked, the note's role (the paper under others: group-edit.mjs roleNoteLimits) and a smart component's
 * rule (the engine's governanceOf). `limitsOf(node)` → the page's limits without the phone's ({ canConnect } or null).
 */
export function connectableNote(engine, node, limitsOf = () => null) {
  if (!node?.relationships || node.options?.isLocked || node.options?.isComment) return false
  if (limitsOf(node)?.canConnect === false) return false
  if (engine?.governanceOf?.(node)?.capabilities?.canConnect === false) return false
  return true
}

/**
 * What a new selection means while Connect to… waits (`pending`: { fromId } or null). A tap on another single note
 * connects to it; a tap on the note it started from, on open canvas, or a selection of several waits on (the chip's
 * Cancel ends it). → { action: 'none' | 'wait' | 'connect', toId? }
 */
export function phoneConnectStep(pending, frame) {
  if (!pending?.fromId) return { action: 'none' }
  const ids = frame?.kind === 'node' && Array.isArray(frame.ids) ? frame.ids : []
  if (ids.length !== 1 || ids[0] === pending.fromId) return { action: 'wait' }
  return { action: 'connect', toId: ids[0] }
}

/**
 * Makes the plain line from `from` to `to` (A → B), once each is checked. On a phone every note answers canConnect false
 * to the engine (PHONE_NOTE_LIMITS: no line from its handles), so the page lifts its phone limit for this one add
 * (`lift(fn)`: runs fn with the page's nodeCapabilities leaving the phone's limit out), after connectableNote said yes for
 * both by every other rule. Not the engine's withPolicyAuthority: on a slate with smart components that keeps the change
 * from being sent and saved. → { ok, associationId?, why? }
 */
export function connectNotes(engine, from, to, { limitsOf = () => null, lift = (fn) => fn() } = {}) {
  if (!from || !to || from.id === to.id) return { ok: false, why: 'same' }
  if (!connectableNote(engine, from, limitsOf) || !connectableNote(engine, to, limitsOf)) return { ok: false, why: 'refused' }
  const assoc = lift(() => from.relationships.addAssociation(to))
  const made = Boolean(assoc?.id) && (typeof from.relationships.hasAssociationId !== 'function' || from.relationships.hasAssociationId(assoc.id))
  return made ? { ok: true, associationId: assoc.id } : { ok: false, why: 'refused' }
}
