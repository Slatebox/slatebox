// The slates of a teacher's first run (/teach, imports/api/common/educator-start.mjs), built with no agent call and
// nothing metered: a class poll (its question is asked by rooms.ask from the page, the same action Present ▾ › Ask the
// room uses, which puts the question and its answers on the slate) and a lesson slate (its four typed steps). Neither holds
// a note that explains itself (owner, 2026-12-28): Ask Slatebox says it (educatorWords). Pure.
import { nativeFlowchartFromBrief } from '../imports/api/common/native-diagram-brief.mjs'
import { SLATE_STARTS, START_SLATES } from '../imports/api/common/educator-start.mjs'

export const EDUCATOR_START_VERSION = 1

/** The slate a start makes, as createWorkshopSlate stores it. Throws on a start that is not a slate. */
export function educatorSlateContent(start) {
  if (!SLATE_STARTS.includes(start)) throw new Error('Pick a poll or a lesson.')
  const plan = START_SLATES[start]
  const educatorStart = { start, v: EDUCATOR_START_VERSION }
  if (!plan.steps) return { options: { name: plan.title, educatorStart }, nodes: [], nativeCanvasDrawing: true }
  const drawing = nativeFlowchartFromBrief(plan.steps)
  return { options: { ...drawing.options, name: plan.title, educatorStart }, nodes: drawing.nodes }
}
