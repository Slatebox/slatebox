// Note key `solid` and slate key `space3d` (3D), as the app handles them in plans, schemas and undo. The engine owns
// what they mean (slateboxjs/operations keys/solid.ts); this file only knows where a plan names them and how a change
// to them merges: a field left out stays as it is, null puts it back to automatic, and null in place of the whole puts
// every field back. A read gives the fields that are set, or null.
import { NOTE_LEAST_OFF, SOLIDS_OFF, solidsHere } from '../../imports/api/common/solids/flag.mjs'

/** The two keys whose value is a change merged into what is stored, never a replacement of it. */
export const SPACE3D_FIELDS = Object.freeze(['mmPerUnit', 'unit', 'thickness'])
export const SOLID_FIELDS = Object.freeze(['kind', 'thickness', 'depth', 'base', 'form'])
const FIELDS = { solid: SOLID_FIELDS, space3d: SPACE3D_FIELDS }
export const isMerged = (key) => Object.hasOwn(FIELDS, key)

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** What a slate stores for 3D as plans read it: its set fields, without the version; null when there are none. */
export function space3dOf(slate) {
  const stored = slate?.options?.space3d
  const set = isObject(stored) ? SPACE3D_FIELDS.filter((field) => stored[field] !== null && stored[field] !== undefined) : []
  return set.length ? Object.fromEntries(set.map((field) => [field, stored[field]])) : null
}

/** The value after a change: `value` is a read (fields, or null). → a read. */
export function mergeFields(value, change) {
  if (change === undefined) return value ?? null
  if (change === null) return null
  const next = Object.fromEntries(Object.entries({ ...(value || {}), ...change }).filter(([, each]) => each !== null && each !== undefined))
  return Object.keys(next).length ? next : null
}

/** The change that takes one read to another, null for a field that went away; null when nothing differs. */
export function fieldsDiff(from, to) {
  const was = from || {}, now = to || {}
  const names = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((name) => (was[name] ?? null) !== (now[name] ?? null))
  return names.length ? Object.fromEntries(names.map((name) => [name, now[name] ?? null])) : null
}

/**
 * The change that takes a slate as it stands (`now`) from what a step left (`from`) to what it is to be (`to`), one
 * field at a time: only the fields still as the step left them. All three are reads. → { change, left }: change null
 * when no field moves; left names the fields someone has changed since.
 */
export function stepFields(from, to, now) {
  const change = {}
  const left = []
  for (const [name, wanted] of Object.entries(fieldsDiff(from, to) || {})) {
    const stands = now?.[name] ?? null
    if (stands === (from?.[name] ?? null)) change[name] = wanted
    else if (stands !== wanted) left.push(name)
  }
  return { change: Object.keys(change).length ? change : null, left }
}

// ---------- where a plan names them ----------

const NOTE_PLACES = ['style', 'changes']
const holds = (value, key) => isObject(value) && Object.hasOwn(value, key)

/** Whether a canvas operation says what its notes are in 3D (anywhere the edit grammar reads a note's keys). */
const namesSolid = (op) => holds(op, 'solid') || NOTE_PLACES.some((at) => holds(op?.[at], 'solid')) ||
  (Array.isArray(op?.nodes) && op.nodes.some((note) => holds(note, 'solid') || holds(note?.style, 'solid')))
const namesSpace = (op) => holds(op, 'space3d') || holds(op?.changes, 'space3d')

/** Whether a plan sets anything for 3D. */
export const namesSolids = (plan) => Array.isArray(plan?.operations) && plan.operations.some((op) => namesSolid(op) || namesSpace(op))

const SIDES = ['width', 'height']
const small = (value) => isObject(value) && SIDES.some((side) => typeof value[side] === 'number' && value[side] < NOTE_LEAST_OFF)
const larger = (value) => (small(value) ? { ...value, ...Object.fromEntries(SIDES.filter((side) => value[side] < NOTE_LEAST_OFF).map((side) => [side, NOTE_LEAST_OFF])) } : value)

/** Whether an operation gives a note a side under 20 units, anywhere the plan format takes a note's size. */
const smallIn = (op) => small(op) || NOTE_PLACES.some((at) => small(op?.[at])) || (Array.isArray(op?.nodes) && op.nodes.some((note) => small(note) || small(note?.style)))
const namesSmall = (plan) => Array.isArray(plan?.operations) && plan.operations.some(smallIn)
/**
 * The operation with those sides at 20, the least a page opened before 3D takes. An outline of someone's own takes the
 * side the plan does not give from the one it does, so both are said then, as the slate has them (`slate`: after the plan).
 */
function atLeast20(op, slate) {
  if (!smallIn(op)) return op
  const next = { ...larger(op) }
  const { shape, width, height } = next.changes ?? {}
  if (isObject(shape) && small(next.changes) && (width === undefined || height === undefined)) {
    const note = slate?.nodes?.find((each) => each?.options?.id === op.target?.ids?.[0])?.options
    if (note) next.changes = { ...next.changes, width: note.width, height: note.height }
  }
  for (const at of NOTE_PLACES) if (small(next[at])) next[at] = larger(next[at])
  if (Array.isArray(next.nodes)) next.nodes = next.nodes.map((note) => (small(note?.style) ? { ...larger(note), style: larger(note.style) } : larger(note)))
  return next
}

/** While 3D is off, a plan that sets it is refused in these words (null when the plan may go on). */
export const solidsRefusal = (plan, on = solidsHere()) => (!on && namesSolids(plan) ? { status: 501, code: 'solids_off', message: SOLIDS_OFF } : null)

/** The value an operation gives its notes' `solid`: undefined when it names none. */
const solidValue = (op) => (op?.kind === 'update_nodes' ? op.changes?.solid : op?.style?.solid ?? op?.solid)

/**
 * The operations of a plan that say what notes are in 3D, for the passes that move and resize a drawing's notes: a part
 * a person asked for by its measurements stays where and as big as the plan says. → { adds: the indexes of add_nodes
 * operations, updates: the indexes of update_nodes operations } with a solid that is not null.
 */
export function solidOperations(plan) {
  const adds = new Set(), updates = new Set()
  for (const [index, op] of (Array.isArray(plan?.operations) ? plan.operations : []).entries()) {
    const value = solidValue(op)
    if (value === null || value === undefined) continue
    if (op.kind === 'add_nodes') adds.add(index)
    else if (op.kind === 'update_nodes') updates.add(index)
  }
  return { adds, updates }
}

const over = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** The items `starts` picks, and every item over one of them, and over those in turn. boxOf(item) → its box. */
export function withThoseOver(items, starts, boxOf = (item) => item.box) {
  const found = new Set(items.filter(starts))
  const queue = [...found]
  while (queue.length) {
    const box = boxOf(queue.pop())
    for (const item of items) if (!found.has(item) && over(box, boxOf(item))) { found.add(item); queue.push(item) }
  }
  return found
}

const without = (value, key) => {
  if (!holds(value, key)) return value
  const { [key]: _off, ...rest } = value
  return rest
}

/**
 * What a saved run stores of its plan. A page opened before 3D draws a run from run.plan with an engine that refuses a
 * whole plan over one key it does not know, or one note under 20 units, so a plan that has either is kept twice: `plan`
 * without the keys (an operation left with nothing to change is dropped) and with those notes at 20, and `fullPlan` as it
 * was, which this version's pages draw (runPlan, imports/api/common/slate-operation-runs.mjs). Any other plan is `plan`
 * alone. The size such a page then has for the note is never taken for a change of it (older-page-saves.mjs, and the
 * engine's solidKeep.ts).
 */
export function splitRunPlan(plan, slate) {
  if (!namesSolids(plan) && !namesSmall(plan)) return { plan }
  const operations = plan.operations.flatMap((given) => {
    const op = atLeast20(given, slate)
    if (!namesSolid(op) && !namesSpace(op)) return [op]
    let next = without(without(op, 'solid'), 'space3d')
    for (const at of NOTE_PLACES) if (isObject(next[at])) next = { ...next, [at]: without(without(next[at], 'solid'), 'space3d') }
    if (isObject(next.changes) && !Object.keys(next.changes).length) return []
    if (isObject(next.style) && !Object.keys(next.style).length) next = without(next, 'style')
    return [next]
  })
  return { plan: { ...plan, operations }, fullPlan: plan }
}

// ---------- what is described while 3D is off ----------

const MARKED = ['solid', 'space3d']

/**
 * A schema or a read of the contract with note key solid and slate key space3d taken out: from every map of
 * properties, from the lists of key names, and from the sentence that lists update_slate's keys. The word 'solid' as a
 * value (borderStyle) stays. The least width and height of a note is said as 20 (flag.mjs noteLeast). Answers the same
 * object when there is nothing to change.
 */
export function withoutSolids(value, at = '') {
  if (typeof value === 'string') return at === 'description' && value.includes('space3d') ? value.replace(/, space3d\b/g, '') : value
  if (Array.isArray(value)) {
    const next = (/^(?:\w+Keys|allowed)$/.test(at) ? value.filter((item) => !MARKED.includes(item)) : value).map((item) => withoutSolids(item))
    return next.length === value.length && next.every((item, i) => item === value[i]) ? value : next
  }
  if (!isObject(value)) return value
  // (only a note's width and height go from 2 to 5000, in a schema and in the engine's own description of its keys)
  if (/^(width|height)$/.test(at) && value.type === 'number') {
    if (value.minimum === 2 && value.maximum === 5000) return { ...value, minimum: NOTE_LEAST_OFF }
    if (value.min === 2 && value.max === 5000) return { ...value, min: NOTE_LEAST_OFF }
  }
  const keyed = at === 'properties' || /Keys$/.test(at)
  const entries = Object.entries(value).filter(([key]) => !(keyed && MARKED.includes(key)))
  const next = entries.map(([key, each]) => [key, withoutSolids(each, key)])
  return entries.length === Object.keys(value).length && next.every(([key, each]) => each === value[key]) ? value : Object.fromEntries(next)
}

/**
 * What keeping a suggestion also does to the slate's real size, in words for its card: "Also sets the real size: 0.1 mm
 * per unit." change: the held space3d change; '' when it holds none.
 */
export function realSizeSentence(change) {
  if (!isObject(change) || !Object.keys(change).length) return ''
  const said = []
  if (typeof change.mmPerUnit === 'number') said.push(`${change.mmPerUnit} mm per unit`)
  if (typeof change.unit === 'string') said.push(`shown in ${change.unit}`)
  if (said.length) {
    if (typeof change.thickness === 'number') said.push(`notes ${change.thickness} units thick`)
    return `Also sets the real size: ${said.join(', ')}.`
  }
  if (typeof change.thickness === 'number') return `Also sets how thick notes are: ${change.thickness} units.`
  return change.mmPerUnit === null ? 'Also takes off the real size.' : "Also puts the slate's 3D settings back to automatic."
}
