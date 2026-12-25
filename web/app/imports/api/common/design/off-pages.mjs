// An agent's pointer and name on a phone, where a page of a design fills the canvas: the name would lie over the words just
// made. It is left off there while the agent's work is on a page; who works here is in the corner's list as ever. Pure.

/** A canvas this narrow has no room beside a page for a name (the engine shows its short tag under the same width). */
export const NARROW = 600
/** The records whose pointers are drawn on a canvas `width` pixels wide. notes: the slate's own, as the engine has them. */
export function offPages(records, notes, width) {
  const all = records.length && width > 0 && width < NARROW ? (notes ?? []).map((note) => note?.options).filter(Boolean) : []
  if (!all.some((o) => o.page)) return records
  return records.filter(({ targets }) => {
    // (before its first change an agent waits in a corner of the view, over the page as well)
    if (!targets?.length) return false
    const known = all.filter((o) => targets.includes(o.id))
    // (its record can come a moment before the notes it names)
    return known.length > 0 && !known.some((o) => o.page || o.pageId)
  })
}
/** The same on the canvas an engine draws. Handed to the presence by ui/studioParts.js, so with the studio off nobody downloads it. */
export const offPagesOf = (records, engine) => offPages(records, engine?.nodes?.allNodes, engine?.element?.getBoundingClientRect?.().width)
