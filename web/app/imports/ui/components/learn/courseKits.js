// The board kits a course slate's boards draw with (slateboxjs/boards and its own chunks), loaded with the slate that
// holds one, never with the page: a timeline, an estimate or a spectrum is an axis board, a tree a nested board. The
// course player and the course builder's preview both read it.

import { slicedImport } from '../../../api/client/sliced-import-meteor'

// The engine chunks a course's player draws with (its boards' model and behaviour, the course layout's note ids, the
// board kits), each evaluated in slices (sliced-import-meteor.js): an import() ran a chunk's every module in the task its
// answer arrived in (slateboxjs/boards with its rules and kits: 80 ms of a phone's main thread at 4x, one task; the
// course TBT pass of 2026-12-14). One load per chunk, shared by every caller (a failed one is tried again). Each loader
// keeps its literal import() beside it: the bundler learns from it which chunk this file may load.
const loads = new Map()
// (`module` is Meteor's, per file; outside Meteor each loader just imports)
const mod = typeof module === 'undefined' ? null : module
/** import(id) through `load`, its chunk evaluated in slices, once per id. */
function slicedOnce(id, load) {
  if (!loads.has(id)) loads.set(id, slicedImport(mod, id, load).catch((error) => { loads.delete(id); throw error }))
  return loads.get(id)
}
/** The course player's engine chunks (with its first slate's read: CourseSlatePlayer). */
export const COURSE_CHUNKS = Object.freeze({
  model: () => slicedOnce('slateboxjs/workshops/model', () => import('slateboxjs/workshops/model')),
  behaviour: () => slicedOnce('slateboxjs/workshops/behaviour', () => import('slateboxjs/workshops/behaviour')),
  layout: () => slicedOnce('../../../api/common/learn/course-layout.mjs', () => import('../../../api/common/learn/course-layout.mjs')),
})
/** The board kits' own chunk, evaluated in slices. */
const loadBoards = () => slicedOnce('slateboxjs/boards', () => import('slateboxjs/boards'))
/** The kit chunks by board kind (model.kind), each evaluated in slices. */
export const KIT_CHUNKS = Object.freeze({
  axis: () => slicedOnce('slateboxjs/boards/axis', () => import('slateboxjs/boards/axis')),
  nest: () => slicedOnce('slateboxjs/boards/nest', () => import('slateboxjs/boards/nest')),
})

/** The loaded kitFor once `boards` need a kit (their chunks loaded first), else what was loaded before (`had`). */
export async function kitsFor(boards, had = null) {
  const kinds = new Set((boards || []).map((b) => b?.model?.kind).filter((kind) => kind && KIT_CHUNKS[kind]))
  if (!kinds.size) return had
  const [loaded] = await Promise.all([loadBoards(), ...[...kinds].map((kind) => KIT_CHUNKS[kind]())])
  return loaded.kitFor
}

/** Whether a course's tour has boards on it (a stop gated on a board, or a stop carrying boards). */
export const tourHasBoards = (tour) => (tour?.steps || []).some((step) => step?.gate?.component || step?.boards?.length)

/**
 * The kit chunks fetched ahead, while the course's first slate is read (a course with boards only; the board kinds are
 * known once the slate is in, so every kit is asked for): kitsFor then finds them loaded. A failed fetch is left for
 * kitsFor to try again. → whether anything was fetched.
 */
export function warmCourseKits(tour, chunks = { boards: loadBoards, ...KIT_CHUNKS }) {
  if (!tourHasBoards(tour)) return false
  for (const load of Object.values(chunks)) Promise.resolve().then(load).catch(() => {})
  return true
}
