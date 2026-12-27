// A note's own address (/canvas/<shareId>?note=<noteId>, learn/slate-source.mjs noteLink): a course built from a slate
// links each exhibit and cited fact to it. Opening it selects that note and flies the camera to it once the slate is
// drawn (posture 2026-12-11, edges B9: the link used to open the slate at its usual view). Pure: no React, no Meteor.

const NOTE_ID = /^[A-Za-z0-9_.:-]{1,128}$/

/** The note an address asks for (?note=), or null. params: URLSearchParams or a search string. */
export function noteFromSearch(params) {
  let found = null
  try {
    found = (typeof params === 'string' ? new URLSearchParams(params) : params)?.get?.('note') ?? null
  } catch {
    return null
  }
  return typeof found === 'string' && NOTE_ID.test(found) ? found : null
}

// how much of the view the note takes: enough to read it with its neighbors around it
export const NOTE_FOCUS_FILL = 0.45

/** Whether this person's device asks for less motion. */
export const calmMotion = () => Boolean(globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)

/**
 * Select the note and fly to it. v2: the engine slate (getNode, selectNodes, camera). reduced: cut, no flight.
 * pulse(noteId): lights it once after landing. → true when the note is on this slate.
 */
export function focusNote(v2, noteId, { reduced = false, pulse = null } = {}) {
  if (!v2 || !noteId) return false
  const node = v2.getNode?.(noteId)
  if (!node) return false
  try { v2.selectNodes?.([node]) } catch { /* a slate that cannot select: the flight still shows it */ }
  const { camera } = v2
  const landed = () => { try { pulse?.(noteId) } catch { /* the note went */ } }
  if (!camera?.flyTo) { landed(); return true }
  Promise.resolve(camera.flyTo({ nodeIds: [noteId], fill: NOTE_FOCUS_FILL }, { arc: reduced ? 'cut' : 'direct', reduced })).then(landed, () => {})
  return true
}

/**
 * The comment thread a note's address opens (canvas lazy panels, 2026-12-15): ?note=<id> of a comment note opens its
 * thread in the comments drawer, at every width, as a tap on it does on a phone. The note (as the page holds it), or
 * null for any other note. slate: the page's slate (nodes.allNodes, each with options.id and options.isComment).
 */
export function threadOfNote(slate, noteId) {
  if (!noteId) return null
  const note = (slate?.nodes?.allNodes ?? []).find((node) => node?.options?.id === noteId)
  return note?.options?.isComment ? note : null
}
