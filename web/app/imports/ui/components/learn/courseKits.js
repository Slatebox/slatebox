// The board kits a course slate's boards draw with (slateboxjs/boards and its own chunks), loaded with the slate that
// holds one, never with the page: a timeline, an estimate or a spectrum is an axis board, a tree a nested board. The
// course player and the course builder's preview both read it.

/** The kit chunks by board kind (model.kind). */
export const KIT_CHUNKS = Object.freeze({ axis: () => import('slateboxjs/boards/axis'), nest: () => import('slateboxjs/boards/nest') })

/** The loaded kitFor once `boards` need a kit (their chunks loaded first), else what was loaded before (`had`). */
export async function kitsFor(boards, had = null) {
  const kinds = new Set((boards || []).map((b) => b?.model?.kind).filter((kind) => kind && KIT_CHUNKS[kind]))
  if (!kinds.size) return had
  const [loaded] = await Promise.all([import('slateboxjs/boards'), ...[...kinds].map((kind) => KIT_CHUNKS[kind]())])
  return loaded.kitFor
}

/** Whether a course's tour has boards on it (a stop gated on a board, or a stop carrying boards). */
export const tourHasBoards = (tour) => (tour?.steps || []).some((step) => step?.gate?.component || step?.boards?.length)

/**
 * The kit chunks fetched ahead, while the course's first slate is read (a course with boards only; the board kinds are
 * known once the slate is in, so every kit is asked for): kitsFor then finds them loaded. A failed fetch is left for
 * kitsFor to try again. → whether anything was fetched.
 */
export function warmCourseKits(tour, chunks = { boards: () => import('slateboxjs/boards'), ...KIT_CHUNKS }) {
  if (!tourHasBoards(tour)) return false
  for (const load of Object.values(chunks)) Promise.resolve().then(load).catch(() => {})
  return true
}
