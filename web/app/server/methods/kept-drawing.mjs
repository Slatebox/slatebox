// Which writes of a Keep in Ask Slatebox the page that kept it draws as its person's own step (canvas-conversation.js keep).
// Pure: no Meteor.
// A write of a Keep that changed this slate's drawing alone, which the page draws as its person's own step (one Undo):
// a plan saved on it, or an infographic made or changed on it (infographics.create / .update land as one save, notes
// and the infographic's record together, server/infographics/land.mjs). One filed as a suggestion, or made on a new
// slate, is not a change of this drawing.
export const INFOGRAPHIC_WRITES = new Set(['infographics.create', 'infographics.update'])
export function drawingEdit({ method, body }, board) {
  if (method === 'slates.applyOperations') return !body?.boardId && !body?.workshop
  if (!INFOGRAPHIC_WRITES.has(method)) return false
  return body?.shareId === board.shareId && ['saved', 'unchanged'].includes(body?.outcome)
}
// The revision a write stored the drawing at, which the page draws as its own run. An update that changed nothing names
// none: its revision was already there, maybe someone else's.
export const keptRevision = ({ method, body }) => (INFOGRAPHIC_WRITES.has(method) && body?.outcome !== 'saved' ? null : body?.revision)
