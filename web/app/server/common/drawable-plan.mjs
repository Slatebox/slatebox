// A plan every open canvas can draw. The engine refuses a whole saved run over one list that names the same thing twice,
// and it writes such a list itself: a note named twice in a connect_nodes' from or to is joined twice, and the one line
// stands twice in the ids it gives back. The slate held the drawing, and every open page stayed as it was until it was
// loaded again (2026-12-31).
//
//   listedOnce(plan): each note, and each line between two notes, named once in an operation, the order kept. The same
//     plan when nothing is named twice.
//   drawable(apply): the engine's applier taking such a plan and giving one back, checked before anything is saved with
//     the check an open canvas makes of a saved run. A plan that fails it is refused as any plan the engine refuses.
//
// Pure: the inputs are not changed.
import { validatePlan } from 'slateboxjs/operations'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const twice = (list) => Array.isArray(list) && new Set(list).size !== list.length
const selectorOnce = (selector) => (twice(selector?.ids) ? { ...selector, ids: [...new Set(selector.ids)] } : selector)

// The ids of a connect_nodes' lines, one a pair of notes, in the order the engine counts pairs in (each from with each
// to, never a note with itself): the first of each pair. stays: the ids that fell away, each with the one that stayed.
function lineIds({ from, to, ids }, stays) {
  const kept = []
  const seen = new Map()
  let at = 0
  for (const parent of from.ids) {
    for (const child of isObject(to.point) ? [null] : to.ids) {
      if (child === parent) continue
      const id = ids[at]
      at += 1
      const pair = JSON.stringify([parent, child])
      if (seen.has(pair)) {
        if (id !== undefined && id !== seen.get(pair)) stays.set(id, seen.get(pair))
        continue
      }
      seen.set(pair, id)
      if (id !== undefined) kept.push(id)
    }
  }
  return kept
}

function operationOnce(op, stays) {
  if (!isObject(op)) return op
  if (op.kind === 'connect_nodes') {
    if (!twice(op.from?.ids) && !twice(op.to?.ids)) return op
    if (!Array.isArray(op.ids)) return { ...op, from: selectorOnce(op.from), to: selectorOnce(op.to) }
    // (with one end not a list of notes its pairs are not known here: the engine's answer has both as lists)
    if (!Array.isArray(op.from?.ids) || !(Array.isArray(op.to?.ids) || isObject(op.to?.point))) return op
    return { ...op, from: selectorOnce(op.from), to: selectorOnce(op.to), ids: lineIds(op, stays) }
  }
  let next = op
  // (a copy's ids are one a note copied: the engine lists those itself)
  if (twice(op.target?.ids) && !(op.kind === 'duplicate_nodes' && op.ids !== undefined)) next = { ...next, target: selectorOnce(op.target) }
  if (twice(op.connectionIds) || (stays.size && op.connectionIds?.some?.((id) => stays.has(id)))) next = { ...next, connectionIds: [...new Set(op.connectionIds.map((id) => stays.get(id) ?? id))] }
  return next
}

export function listedOnce(plan) {
  if (!Array.isArray(plan?.operations)) return plan
  const stays = new Map()
  const operations = plan.operations.map((op) => operationOnce(op, stays))
  return operations.some((op, index) => op !== plan.operations[index]) ? { ...plan, operations } : plan
}

const idsOn = (slate) => {
  const nodes = (slate?.nodes || []).filter((node) => node?.options?.id)
  return {
    existingNodeIds: nodes.map((node) => node.options.id),
    // (a line stored without an id is called by its two notes, as the engine calls it)
    existingConnectionIds: nodes.flatMap((node) => (node.relationships?.associations || []).filter(Boolean).map((line) => line.id || `${line.parentId || node.options.id}->${line.childId}`)),
  }
}

export const drawable = (apply) => (slate, plan, options = {}) => {
  // (read before the applier runs, which may be handed the slate itself)
  const there = idsOn(slate)
  const result = apply(slate, listedOnce(plan), options)
  const materializedPlan = listedOnce(result?.materializedPlan)
  // An undo puts back what was there, whatever it holds.
  if (materializedPlan?.operations?.length && !options.unset) {
    const { valid, errors } = validatePlan(structuredClone(materializedPlan), { ...options, ...there, replay: true })
    if (!valid) throw Object.assign(new Error(errors.join(' ')), { code: 'invalid_operation_plan', status: 400, details: { errors } })
  }
  return materializedPlan === result?.materializedPlan ? result : { ...result, materializedPlan }
}
