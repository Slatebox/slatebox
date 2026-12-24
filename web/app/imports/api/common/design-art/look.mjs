// A plan that gives a design another look, carried out whole: whoever wrote it names only the look (update_nodes,
// changes.page.look), and the notes that wear its colors and fonts, and the design's drawings, change in the same step.
import { restyle } from 'slateboxjs/design'
import { withArtRecolored } from './plan.mjs'

/**
 * nodes: the slate's notes ({ options }); named(op): the ids of the notes an operation is about when it does not name them.
 * → the plan with the changes the new look brings after its own. What the plan itself gives a note stays as the plan has
 * it, as does a color or font someone chose by hand, and a locked note. A plan with no look in it comes back as it is.
 */
export function withWholeLook(nodes, plan, { named = () => [] } = {}) {
  const operations = plan?.operations || []
  const looks = operations.filter((op) => op?.kind === 'update_nodes' && op.changes?.page?.look?.tokens)
  if (!looks.length) return plan
  const idsOf = (op) => (Array.isArray(op.target?.ids) ? op.target.ids : named(op))
  const given = new Set(operations.filter((op) => op?.kind === 'update_nodes').flatMap((op) => idsOf(op).flatMap((id) => Object.keys(op.changes || {}).map((key) => `${id} ${key}`))))
  const slate = { nodes: (nodes || []).filter((node) => node?.options) }
  const worn = looks.flatMap((op) => idsOf(op).flatMap((id) => restyle(slate, id, op.changes.page.look).operations)).flatMap((op) => {
    const [key] = Object.keys(op.changes)
    const ids = key === 'page' ? [] : op.target.ids.filter((id) => !given.has(`${id} ${key}`))
    return ids.length ? [{ ...op, target: { ids } }] : []
  })
  const whole = withArtRecolored(nodes, plan, { named: idsOf })
  return worn.length ? { ...whole, operations: [...whole.operations, ...worn] } : whole
}
