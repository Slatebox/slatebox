// What the server writes as Mermaid has a size. Writing a slate compares its notes with one another and walks each
// line through the frames it sits in (imports/api/common/mermaid/export.mjs, shared with the /draw page and left as it
// is), so the work grows with the notes, the lines, and the two together. Past these limits, or for a slate nested too
// deep to walk (a stack overflow), every server caller gives the same plain answer instead. The browser's own export
// is not limited here.
import { problem } from '../actions/errors.mjs'

export const MERMAID_LIMITS = Object.freeze({
  notes: 2000,
  lines: 10_000,
  // notes times lines: the lines between many nested frames
  both: 3_000_000,
})
export const TOO_MANY_FOR_MERMAID =
  `This slate is too large to write as Mermaid: more than ${MERMAID_LIMITS.notes.toLocaleString('en-US')} notes or ${MERMAID_LIMITS.lines.toLocaleString('en-US')} lines, too many of both at once, or nested too deeply.`

const tooMany = () => problem(422, 'too_many_notes', TOO_MANY_FOR_MERMAID)
const overflowed = (error) => error instanceof RangeError && /call stack/i.test(error.message)

/** A slate's notes and its lines (each line once, however many of its notes keep it). */
export function mermaidSize(slate) {
  const nodes = Array.isArray(slate?.nodes) ? slate.nodes : []
  const lines = new Set()
  for (const node of nodes) {
    const kept = node?.relationships?.associations
    if (!Array.isArray(kept)) continue
    for (const a of kept) if (a) lines.add(a.id ?? `${a.parentId}>${a.childId}`)
  }
  return { notes: nodes.length, lines: lines.size }
}

/** write() (slateToMermaid, or slateToDiagram as Mermaid) for the slate, or 422 too_many_notes. */
export function guardedMermaid(slate, write) {
  const { notes, lines } = mermaidSize(slate)
  if (notes > MERMAID_LIMITS.notes || lines > MERMAID_LIMITS.lines || notes * lines > MERMAID_LIMITS.both) throw tooMany()
  try {
    return write()
  } catch (error) {
    throw overflowed(error) ? tooMany() : error
  }
}

// Answers kept for a short time: each at most KEEP.one characters of text, all together at most KEEP.all and KEEP.entries
// answers, the oldest out first; an expired answer leaves when another is kept.
export const KEEP = Object.freeze({ ms: 30_000, one: 512 * 1024, all: 8 * 1024 * 1024, entries: 200 })
const kept = new Map()
let keptSize = 0

const textSize = (value) => {
  if (typeof value === 'string') return value.length
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + textSize(item), 0)
  if (value && typeof value === 'object') return Object.values(value).reduce((sum, item) => sum + textSize(item), 0)
  return 0
}
const drop = (key) => {
  const entry = kept.get(key)
  if (!entry) return
  keptSize -= entry.size
  kept.delete(key)
}
function keep(key, entry, now) {
  drop(key)
  for (const [old, held] of kept) if (now - held.at >= KEEP.ms) drop(old)
  if (entry.size > KEEP.one) return
  while (kept.size && (keptSize + entry.size > KEEP.all || kept.size >= KEEP.entries)) drop(kept.keys().next().value)
  kept.set(key, entry)
  keptSize += entry.size
}

/**
 * The same answer for the same key (a slate's version and the options asked) within KEEP.ms, a refusal too. Each
 * caller gets its own copy: what is kept is never changed.
 */
export function rememberedMermaid(key, make, now = Date.now()) {
  const hit = kept.get(key)
  if (hit && now - hit.at < KEEP.ms) {
    if (hit.error) throw hit.error
    return structuredClone(hit.out)
  }
  let out
  try {
    out = make()
  } catch (error) {
    if (error?.code === 'too_many_notes') keep(key, { at: now, error, size: 0 }, now)
    throw error
  }
  keep(key, { at: now, out: structuredClone(out), size: textSize(out) }, now)
  return out
}

/** What is kept now (tests). */
export const keptMermaid = () => ({ entries: kept.size, size: keptSize })

/** A slate's version, for rememberedMermaid's key: what changes when its notes or lines do. */
export const slateVersion = (slate) => [slate?._id ?? '', slate?.shareId ?? '', slate?.revision ?? '', slate?.lastSaved ?? '', Array.isArray(slate?.nodes) ? slate.nodes.length : 0].join('|')
