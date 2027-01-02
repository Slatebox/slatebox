// The shape every section kind shares (owner AppA, A1): measure from layout, write-back from
// bindings, centering in a taller box. See components/index.mjs for the SectionKind interface.
import { KIND_DATA_SCHEMAS } from '../schema.mjs'
import { flagChip, flagSize, flagWordsFor, needsOk, withoutProseFlag } from './parts.mjs'

const factsIn = (value, out = new Set()) => {
  if (Array.isArray(value)) for (const one of value) factsIn(one, out)
  else if (value && typeof value === 'object') {
    if (typeof value.fact === 'string') out.add(value.fact)
    for (const one of Object.values(value)) factsIn(one, out)
  }
  return out
}
/** What one chip says for a whole section: only where none of its numbers has a source, so it is true of each. → words or null */
function forAll(data, ctx) {
  if (ctx.flagOnce !== true) return null
  const ids = [...factsIn(data)]
  return ids.length > 1 && ids.every((id) => needsOk(ctx.facts?.get(id))) ? flagWordsFor(ctx, ids.length) : null
}

/** A copy of `data` with the string at `path` (array of keys) set to `text`. */
export function setPath(data, path, text) {
  const out = structuredClone(data)
  let at = out
  for (let i = 0; i < path.length - 1; i += 1) {
    if (at[path[i]] == null || typeof at[path[i]] !== 'object') return null
    at = at[path[i]]
  }
  at[path[path.length - 1]] = text
  return out
}

/** Moves parts down by dy (a section's content centred in a taller box). */
export function shiftParts(parts, dx, dy) {
  if (!dx && !dy) return parts
  for (const part of parts) {
    part.note.x += dx
    part.note.y += dy
    if (part.geom?.box) part.geom.box = { ...part.geom.box, x: part.geom.box.x + dx, y: part.geom.box.y + dy }
  }
  return parts
}

/**
 * A section kind from its parts:
 *   draw(data, box, ctx) → { parts, height } (content top-left at box.x, box.y; height used)
 *   bindings(data, facts?) → { 'slot-index': { path } | { fact } } what each text slot is bound to
 *   check(data, ctx) → [{ path, message }] kind rules beyond the schema
 *   build(parts) → present steps, see presentationInfographic.mjs
 */
export function defineKind(kind, { draw: drawParts, bindings, check = () => [], present = null, minW = 160 }) {
  // The height a section uses reaches the last word's line (a text note's padding aside).
  const draw = (data, box, ctx) => {
    const words = forAll(data, ctx)
    const row = words ? flagSize(ctx, box.w, words).h + 8 : 0
    const out = drawParts(data, row ? { ...box, y: box.y + row } : box, words ? { ...ctx, flags: false } : ctx)
    if (words) {
      out.parts.push(...flagChip(ctx, { index: 200, x: box.x, y: box.y, sectionFill: ctx.cardFill, maxW: box.w, words }))
      out.height += row
    }
    const bottom = Math.max(0, ...out.parts.map((p) => p.note.y + p.note.height - (p.note.preset === 'text' ? 7 : 0) - box.y))
    return { parts: out.parts, height: Math.max(out.height, bottom) }
  }
  return Object.freeze({
    kind,
    dataSchema: KIND_DATA_SCHEMAS[kind],
    check,
    measure(data, ctx) {
      return {
        minW,
        minH: draw(data, { x: 0, y: 0, w: minW, h: 0 }, ctx).height,
        heightFor: (w) => draw(data, { x: 0, y: 0, w, h: 0 }, ctx).height,
      }
    },
    layout(data, box, ctx) {
      const { parts, height } = draw(data, box, ctx)
      const room = (box.h || 0) - height
      return room > 1 ? shiftParts(parts, 0, room / 2) : parts
    },
    bindings,
    writeBack(data, part, newText, facts) {
      const binding = bindings(data, facts)[`${part.slot}-${part.index ?? 0}`]
      if (!binding || binding.fact || !binding.path) return null
      return setPath(data, binding.path, withoutProseFlag(newText))
    },
    present,
  })
}
