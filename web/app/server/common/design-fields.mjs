// Note keys `page` and `design` (a page of a design, and the part a note plays on it), as the app handles them in plans,
// schemas and runs. The engine owns what they mean (slateboxjs/operations keys/page.ts and
// design.ts). They are the design studio's: while it is off (imports/api/common/design/flag.mjs) no list, schema or read
// names them, and a plan that sets either is refused. What a slate stores of them stays stored, and an undo or a person's
// Keep still writes it. Pure.
import { designHere } from '../../imports/api/common/design/flag.mjs'

export const DESIGN_KEYS = Object.freeze(['page', 'design'])
export const DESIGN_KEYS_OFF = 'The design studio is not turned on on this server, so page and design (on a note) cannot be set. Leave them out.'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const PLACES = ['style', 'changes']
const holds = (value) => isObject(value) && DESIGN_KEYS.some((key) => Object.hasOwn(value, key))
const naming = (op) => holds(op) || PLACES.some((at) => holds(op?.[at])) || (Array.isArray(op?.nodes) && op.nodes.some((note) => holds(note) || holds(note?.style)))

/** Whether a plan says what a note is in a design. */
export const namesDesign = (plan) => Array.isArray(plan?.operations) && plan.operations.some(naming)

/** While the studio is off, a plan that sets one of them is refused in these words (null when the plan may go on). */
export const designKeysRefusal = (plan, on = designHere()) => (!on && namesDesign(plan) ? { status: 501, code: 'not_available', message: DESIGN_KEYS_OFF } : null)

const without = (value) => (holds(value) ? Object.fromEntries(Object.entries(value).filter(([key]) => !DESIGN_KEYS.includes(key))) : value)

/**
 * What a saved run stores of its plan (run-plan.mjs): a page opened before these keys draws it from `plan`, without them (an operation left with nothing to change is dropped); `fullPlan` is the plan as it was.
 */
export function splitRunDesign(plan) {
  if (!namesDesign(plan)) return { plan }
  const operations = plan.operations.flatMap((op) => {
    if (!naming(op)) return [op]
    const next = without(op) === op ? { ...op } : without(op)
    for (const at of PLACES) if (isObject(next[at])) next[at] = without(next[at])
    if (Array.isArray(next.nodes)) next.nodes = next.nodes.map((note) => (holds(note?.style) ? { ...without(note), style: without(note.style) } : without(note)))
    if (isObject(next.changes) && !Object.keys(next.changes).length) return []
    if (isObject(next.style) && !Object.keys(next.style).length) delete next.style
    return [next]
  })
  return { plan: { ...plan, operations }, fullPlan: plan }
}

/**
 * A schema, or a read of the contract, without the two: from a map of a note's keys and from a list of their names (either
 * is known by a key every note has: another map may well have a page). The same object when there is nothing to change.
 */
export function withoutDesignKeys(value) {
  if (Array.isArray(value)) {
    const next = (value.includes('fontFamily') ? value.filter((item) => !DESIGN_KEYS.includes(item)) : value).map(withoutDesignKeys)
    return next.length === value.length && next.every((item, i) => item === value[i]) ? value : next
  }
  if (!isObject(value)) return value
  const kept = Object.hasOwn(value, 'fontFamily') ? without(value) : value
  const next = Object.entries(kept).map(([key, each]) => [key, withoutDesignKeys(each)])
  return kept === value && next.every(([key, each]) => each === value[key]) ? value : Object.fromEntries(next)
}

/** A schema or a read of the contract as this server describes it: the studio's keys only where it is on. */
export const describedHere = (value, { design = designHere() } = {}) => (design ? value : withoutDesignKeys(value))
