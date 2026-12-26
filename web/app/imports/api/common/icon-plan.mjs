// What an agent's edit that gives a note an icon's shape becomes (the server's edits: actions/slate-operations.mjs). Beside
// sticky-plan.mjs and not in it: the pages that load that one have no use for the palette this reads. Pure.
import { shapedLook } from './note-style.mjs'

const LOOK_KEYS = ['borderWidth', 'borderColor', 'borderOpacity', 'borderStyle', 'effect']
const idOf = (node) => node?.options?.id

/**
 * A plan that gives an untouched sticky note a custom outline (an icon) gives it the look it has when a person picks one
 * (note-style.mjs shapedLook): an icon of thin lines cannot be read without an outline. A border or an effect the plan
 * names for the note, or somebody gave it, is kept. named(op): the ids of the notes an operation means.
 */
export function withIconLooks(nodes, plan, { named = () => [] } = {}) {
  const operations = plan?.operations
  const shapes = (op) => op?.kind === 'update_nodes' && op.changes?.shape && typeof op.changes.shape === 'object'
  if (!Array.isArray(operations) || !operations.some(shapes)) return plan
  const updates = operations.filter((op) => op?.kind === 'update_nodes' && op.changes)
  const ids = new Map(updates.map((op) => [op, Array.isArray(op.target?.ids) ? op.target.ids : named(op)]))
  // (a note the same plan removes needs no look, and an operation for it alone would find no note)
  const gone = new Set(operations.filter((op) => op?.kind === 'delete_nodes').flatMap((op) => (Array.isArray(op.target?.ids) ? op.target.ids : named(op))))
  const lookOf = (id) => {
    if (gone.has(id)) return null
    const own = updates.filter((op) => ids.get(op).includes(id))
    if (own.some((op) => LOOK_KEYS.some((key) => op.changes[key] !== undefined))) return null
    const options = (nodes || []).find((node) => idOf(node) === id)?.options
    if (!options || options.isLocked === true || shapedLook(options) === options) return null
    // (the outline goes with the fill the plan gives it)
    const fill = own.map((op) => op.changes.backgroundColor).filter(Boolean).at(-1) ?? options.backgroundColor
    const { borderWidth, borderColor, borderOpacity } = shapedLook({ ...options, backgroundColor: fill })
    return { borderWidth, borderColor, borderOpacity, effect: null }
  }
  const whole = operations.flatMap((op) => {
    if (!shapes(op)) return [op]
    const looks = ids.get(op).map((id) => ({ id, look: lookOf(id) }))
    const colors = new Set(looks.map(({ look }) => look?.borderColor))
    const [first] = looks
    if (first?.look && colors.size === 1) return [{ ...op, changes: { ...op.changes, ...first.look } }]
    // right after it, while its notes are there
    return [op, ...[...colors].filter(Boolean).map((color) => {
      const alike = looks.filter(({ look }) => look?.borderColor === color)
      return { kind: 'update_nodes', target: { ids: alike.map(({ id }) => id) }, changes: alike[0].look }
    })]
  })
  return whole.some((op, i) => op !== operations[i]) ? { ...plan, operations: whole } : plan
}
