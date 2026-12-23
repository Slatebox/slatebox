// The server's side of writing slates as Mermaid: the size limits (imports/api/common/diagram-export/mermaid-size.mjs,
// shared with the recipes) as the API's own error, and answers kept for a short time.
import { problem } from '../actions/errors.mjs'
import { guardedMermaid as sized, TOO_MANY_FOR_MERMAID } from '../../imports/api/common/diagram-export/mermaid-size.mjs'

export { MERMAID_LIMITS, mermaidSize, TOO_MANY_FOR_MERMAID } from '../../imports/api/common/diagram-export/mermaid-size.mjs'

/** write() (slateToMermaid, or slateToDiagram as Mermaid) for the slate, or 422 too_many_notes. */
export function guardedMermaid(slate, write) {
  try {
    return sized(slate, write)
  } catch (error) {
    throw error?.code === 'too_many_notes' ? problem(422, 'too_many_notes', TOO_MANY_FOR_MERMAID) : error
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
 * The same answer for the same key (who asks, a slate's version and the options asked) within KEEP.ms, a refusal too. Each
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
