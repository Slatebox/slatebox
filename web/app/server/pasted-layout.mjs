// Where a diagram pasted as words is laid out, for what makes a slate of it at once (first-slate-board.mjs, create-slate-api.mjs,
// a #brief link): a small one here, a large one as Import a diagram has it done (apart/diagrams.mjs).
import { diagramPlans } from '../imports/api/common/mermaid/plan.mjs'
import { isLarge } from './apart/diagrams.mjs'

/** layOutDiagram: deps.layOutDiagram (actions/mount.js); person: whose turn it is. → brief-slate.mjs's layOut */
// eslint-disable-next-line import/prefer-default-export
export const pastedLayout = (layOutDiagram, person) => async (model, options) => {
  if (!isLarge(model)) return diagramPlans(model, options)
  if (!layOutDiagram) throw Object.assign(new Error('This diagram is too large to draw from words. Use Import a diagram.'), { status: 422 })
  return layOutDiagram({ source: { model }, options }, { person, plan: model.type === 'gantt' })
}
