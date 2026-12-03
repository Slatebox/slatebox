// The slates of a teacher's first run (/teach, imports/api/common/educator-start.mjs), built with no agent call and
// nothing metered: a class poll (its "How this slate works" note; the poll itself is asked by rooms.ask from the page,
// the same action Present ▾ › Ask the room uses) and a lesson slate (the note beside its four typed steps). Pure.
import { NOTE_WIDTH, howItWorksNote } from './first-slate-board.mjs'
import { nativeFlowchartFromBrief } from '../imports/api/common/native-diagram-brief.mjs'
import { SLATE_STARTS, START_SLATES } from '../imports/api/common/educator-start.mjs'

export const EDUCATOR_START_VERSION = 1

/**
 * The slate a start makes, as createWorkshopSlate stores it. rooms: whether Join by phone is on here (off, the lesson's
 * note leaves out the line about phones). Throws on a start that is not a slate.
 */
export function educatorSlateContent(start, { rooms = true } = {}) {
  if (!SLATE_STARTS.includes(start)) throw new Error('Pick a poll or a lesson.')
  const plan = START_SLATES[start]
  const educatorStart = { start, v: EDUCATOR_START_VERSION }
  const note = howItWorksNote(rooms ? plan.note : plan.note.filter((line) => !/phone/i.test(line)))
  if (!plan.steps) return { options: { name: plan.title, educatorStart }, nodes: [note], nativeCanvasDrawing: true }
  const drawing = nativeFlowchartFromBrief(plan.steps)
  const right = NOTE_WIDTH + 80
  const nodes = drawing.nodes.map((node) => ({ ...node, options: { ...node.options, xPos: (Number(node.options?.xPos) || 0) + right } }))
  return { options: { ...drawing.options, name: plan.title, educatorStart }, nodes: [note, ...nodes] }
}
