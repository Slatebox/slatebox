// The engine's applier (applyPlanToJSON) for a plan as anyone wrote it: its colors are made readable first
// (imports/api/common/readable-color.mjs), so the slate, the plan open pages draw, and what an undo puts back all hold
// the same color, one every canvas draws. A color that is none is refused, as the engine refuses one.
// What it gives back is a plan every open canvas can draw (drawable-plan.mjs).
import { withReadableColors } from '../../imports/api/common/readable-color.mjs'
import { drawable } from './drawable-plan.mjs'

export const applyReadable = (apply) => (slate, plan, options) =>
  drawable(apply)(slate, withReadableColors(plan, (color, key) => {
    throw new Error(`${key || 'A color'} must be a color such as #336699 or rgb(51, 102, 153), not ${JSON.stringify(color.slice(0, 60))}.`)
  }), options)
