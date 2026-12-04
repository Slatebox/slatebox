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
