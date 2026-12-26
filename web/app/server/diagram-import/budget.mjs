// What one import may spend reading a file, across all its parts: unpacked bytes (draw.io pages,
// a PNG's diagram, zip parts), XML elements, and time. A small file that unpacks or parses into
// far more than a slate can hold is refused early, before it takes the server's memory or CPU.
//
// Readers are synchronous, so the budget in force is simply the one withBudget set: no import
// runs between another's steps. Outside withBudget (a reader's own tests) nothing is counted.
import { refuse } from './common.mjs'

export const IMPORT_BUDGET = Object.freeze({ unpackedBytes: 16 * 1024 * 1024, xmlElements: 250000, xmlAttributes: 800_000, ms: 10000, pages: 100 })

let current = null

/** fn() with a fresh budget (nested calls share the outer one). */
export function withBudget(fn, limits = IMPORT_BUDGET) {
  if (current) return fn()
  current = { limits, unpacked: 0, elements: 0, attributes: 0, deadline: Date.now() + limits.ms }
  try {
    return fn()
  } finally {
    current = null
  }
}

const tooLarge = () => refuse('The file unpacks to far more than a diagram holds. Split it into smaller diagrams.', 'diagram_too_large')

/** Bytes this import may still unpack (the cap to pass as zlib's maxOutputLength). */
export function unpackRoom() {
  if (!current) return IMPORT_BUDGET.unpackedBytes
  const room = current.limits.unpackedBytes - current.unpacked
  if (room <= 0) tooLarge()
  return room
}

/** Bytes this import may still unpack, never refusing (a picture past it is left out, not the diagram). */
export function unpackLeft() {
  if (!current) return IMPORT_BUDGET.unpackedBytes
  return Math.max(0, current.limits.unpackedBytes - current.unpacked)
}

/** Counts unpacked bytes against the budget. */
export function spendUnpacked(bytes) {
  if (!current) return
  current.unpacked += bytes
  if (current.unpacked > current.limits.unpackedBytes) tooLarge()
}

/** Elements this import may still parse. */
export function elementRoom() {
  return current ? Math.max(0, current.limits.xmlElements - current.elements) : IMPORT_BUDGET.xmlElements
}

export function spendElements(count) {
  if (!current) return
  current.elements += count
  if (current.elements > current.limits.xmlElements) tooLarge()
}

/** Counts one element's attribute: a name of its own each, they take more memory than the elements. */
export function spendAttribute() {
  if (!current) return
  current.attributes += 1
  if (current.attributes > current.limits.xmlAttributes) refuse('The file holds far more than a diagram does. Split it into smaller diagrams.', 'diagram_too_large')
}

/** Refused once the import has taken longer than a diagram ever needs. */
export function checkTime() {
  if (current && Date.now() > current.deadline) refuse('The file takes too long to read. Split it into smaller diagrams.', 'diagram_too_large')
}

/** zlib inflate within the budget: a part that would unpack past it is refused as too large. */
export function inflateWithin(inflate, bytes, options = {}) {
  const room = unpackRoom()
  const own = options.maxOutputLength
  let out
  try {
    out = inflate(bytes, { ...options, maxOutputLength: Math.max(1, Math.min(room, own ?? room)) })
  } catch (error) {
    // Past the budget: too large. Past the caller's own cap (a zip part's declared size): rethrown.
    if (error?.code === 'ERR_BUFFER_TOO_LARGE' && (own === undefined || room < own)) tooLarge()
    throw error
  }
  spendUnpacked(out.length)
  return out
}
