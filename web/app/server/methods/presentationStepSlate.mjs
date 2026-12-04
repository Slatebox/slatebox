// The slate a presentation's drill step opens (course-slate A8: presentationDrill.mjs, liveDeckStack.mjs), as the
// player draws it: the same cut-down copy a published deck plays on (playerSlateCopy: each note's place, words and
// look, the lines and the background, nothing else). Only for someone who may read that slate (the canvas's own rule,
// canReadSlate); a slate that is missing and one this person may not read are refused alike. No Meteor.
//   deps  { findSlate(shareId) → slate doc | null, canRead(userId, slate) → boolean }
// A published course slate (a course IS a slate: server/learn/course-publish.mjs) also carries its smart component
// boards as the slate stores them (the first is the slate's own board, the rest its boards), each named by the
// component it is: the course player (learn mode) attaches them in answering mode. A board never holds an answer.
// A course slate is read whole (its notes as stored: the art baked in, its video notes, its links), not cut down as a
// person's presentation is: it is Slatebox's own course, and anyone who may read it reads the same on the canvas.
import { playerSlateCopy } from './presentationDeck.mjs'

const SHARE_ID = /^[A-Za-z0-9_-]{1,64}$/
const refuse = (code, message) => Object.assign(new Error(message), { code })

/**
 * A course slate's boards as the course player attaches them: [{ id (the componentId), scope, origin, model, style,
 * kind, role, need, callout, reveal? }], the slate's own board first. [] for any other slate.
 */
export function courseSlateBoards(slate) {
  if (slate?.options?.learn?.compiled !== true) return []
  const records = []
  if (slate.creative?.learn?.componentId && slate.creative.model?.workshop) {
    records.push({ learn: slate.creative.learn, model: slate.creative.model, origin: slate.options?.workshopOrigin })
  }
  for (const record of Object.values(slate.boards || {})) if (record?.learn?.componentId && record.model?.workshop) records.push(record)
  return records.map(({ learn, model, origin }) => {
    const { componentId, id: _id, footprint: _f, plate: _p, prompt: _q, ...rest } = learn
    return { ...rest, id: componentId, model: model.workshop, ...(origin && { origin: { x: origin.x, y: origin.y } }) }
  })
}

/** A course slate as the course player draws it: every note as stored (art, media, links), its lines and background. */
export function courseSlateCopy(slate) {
  const nodes = Array.isArray(slate?.nodes) ? slate.nodes.filter((node) => node?.options?.id != null) : null
  if (!nodes) return null
  const options = slate.options || {}
  return JSON.stringify({
    options: {
      name: String(options.name || '').slice(0, 200),
      ...(options.viewPort ? { viewPort: { width: options.viewPort.width, height: options.viewPort.height } } : {}),
      ...(options.containerStyle ? { containerStyle: options.containerStyle } : {}),
    },
    nodes,
  })
}

/** → { shareId, slateJSON, boards? } (slateJSON: a JSON string, as a published deck's; boards: a course slate's). */
export async function readStepSlate(deps, { userId = null, shareId } = {}) {
  if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) throw refuse('invalid', 'That is not a slate address.')
  const slate = await deps.findSlate(shareId)
  if (!slate || !(await deps.canRead(userId, slate))) throw refuse('not_found', 'That slate is not open to you.')
  const course = slate.options?.learn?.compiled === true
  const slateJSON = course ? courseSlateCopy(slate) : playerSlateCopy(slate)
  if (!slateJSON) throw refuse('not_found', 'That slate is not open to you.')
  const boards = courseSlateBoards(slate)
  return { shareId, slateJSON, ...(boards.length && { boards }) }
}
