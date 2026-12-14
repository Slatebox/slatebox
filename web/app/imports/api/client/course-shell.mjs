// The course player's side of the course shell (server/first-load/course-shell.mjs: a course's first stop in the HTML of
// /library/<slug>/play). Loaded with the player's own chunks, never with the app's start (page-drawn.mjs keeps only what
// the start needs: hasCourseShell, for the hand-off's safety net and the enterprise chunk's wait).
//
// MIT, no Meteor, no React (scripts/course-cold.test.mjs).
import { hasCourseShell, pageDrawn } from './page-drawn.mjs'

/** Whether the course shell is still up: served, and the player has not drawn its own first stop yet. */
export const courseShellUp = (doc = globalThis.document) => hasCourseShell(doc) && !pageDrawn(doc)

/**
 * Resolves once the page is drawn (at once when it already is, or the page has no class list to watch). The course
 * player's reads no first stop needs (the item's summary for its poster and library demand) wait for it on a course
 * served with its shell, so they never queue on the live link ahead of the enrollment and the course slate.
 */
export function whenPageDrawn(doc = globalThis.document) {
  const root = doc?.documentElement ?? null
  const Watch = doc?.defaultView?.MutationObserver
  if (!root?.classList || pageDrawn(doc) || typeof Watch !== 'function') return Promise.resolve()
  return new Promise((resolve) => {
    const watch = new Watch(() => { if (pageDrawn(doc)) { watch.disconnect(); resolve() } })
    watch.observe(root, { attributes: true, attributeFilter: ['class'] })
  })
}

// The course slate, read ahead and in pieces (course TBT pass, 2026-12-14).
//
// Ahead: a course served with its first stop (the course shell) names the course slate it opens on (main#sb-course
// data-slate): /play asks for it as soon as the route runs, while the course player's chunk loads and the visitor becomes
// a guest and enrolls, instead of after the enrollment. The player takes that read for the same slate (once); any other
// slate, or a read that failed, is read then.
//
// In pieces: one answer of a whole course slate (973 KB on the live link, its JSON a string inside the message) was
// received and parsed in one task of the page, 43 ms on a fast laptop, four times that on a phone. The slate is asked for
// in COURSE_SLATE_PARTS pieces at once (presentations.stepSlate part/parts: its notes cut in order), each its own message,
// parsed in a task of its own, the notes joined in order. A server that answers whole is read as one piece.

const SLATE_ADDRESS = /^[A-Za-z0-9_-]{1,64}$/
/** How many pieces a course slate is read in (the server takes 2 to 8). */
export const COURSE_SLATE_PARTS = 4
const reads = new Map()

/** The course slate the server's first stop is drawn from (main#sb-course data-slate), or null. */
export function courseShellSlate(doc = globalThis.document) {
  const id = doc?.getElementById?.('sb-course')?.getAttribute?.('data-slate') || ''
  return SLATE_ADDRESS.test(id) ? id : null
}

/** Starts reading slate `shareId` with `call(shareId)` (presentations.stepSlate), once. → whether a read started. */
export function readCourseSlateAhead(shareId, call) {
  if (typeof shareId !== 'string' || !SLATE_ADDRESS.test(shareId) || typeof call !== 'function' || reads.has(shareId)) return false
  const read = Promise.resolve().then(() => call(shareId))
  // a failed read is the player's to make again: never an unhandled rejection here
  read.catch(() => {})
  reads.set(shareId, read)
  return true
}

/** The read started ahead for `shareId` (handed over once), or null. */
export function takeCourseSlateRead(shareId) {
  const read = reads.get(shareId) || null
  reads.delete(shareId)
  return read
}

/**
 * Asks for course slate `shareId` in `parts` pieces at once: `call(input)` is presentations.stepSlate's call with
 * { shareId, part, parts }. → a promise of the answers, in order.
 */
export function readCourseSlatePieces(call, shareId, parts = COURSE_SLATE_PARTS) {
  return Promise.all(Array.from({ length: parts }, (_, part) => call({ shareId, part, parts })))
}

/**
 * The slate the answers make: each piece's JSON parsed in a task of its own (`pause` before each, and after the last),
 * its notes joined in order, the options and boards of the first. Answers from a server that answers whole (no part and
 * parts, or not one answer a piece) are read as the first answer alone. → { json, boards }
 */
export async function joinCourseSlate(answers, pause = null) {
  const list = (Array.isArray(answers) ? answers : [answers]).filter(Boolean)
  const first = list[0]
  if (typeof first?.slateJSON !== 'string') throw new Error('The course slate did not come.')
  const pieced = Number.isInteger(first.parts) && first.parts > 1 && list.length === first.parts && list.every((answer, i) => answer?.part === i && typeof answer.slateJSON === 'string')
  let json = null
  for (const answer of pieced ? list : [first]) {
    if (pause) await pause()
    const piece = JSON.parse(answer.slateJSON)
    if (!json) json = { ...piece, nodes: Array.isArray(piece.nodes) ? [...piece.nodes] : [] }
    else if (Array.isArray(piece.nodes)) json.nodes = json.nodes.concat(piece.nodes)
  }
  if (pause) await pause()
  return { json, boards: first.boards }
}
