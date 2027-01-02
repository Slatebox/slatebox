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
 * kind, role, need, callout, prompt, plate, reveal? }], the slate's own board first. [] for any other slate. `prompt` and
 * `plate` name its question's note and its frame's, on the slate already: the player frames the stop by them.
 */
export function courseSlateBoards(slate) {
  if (slate?.options?.learn?.compiled !== true) return []
  const records = []
  if (slate.creative?.learn?.componentId && slate.creative.model?.workshop) {
    records.push({ learn: slate.creative.learn, model: slate.creative.model, origin: slate.options?.workshopOrigin })
  }
  for (const record of Object.values(slate.boards || {})) if (record?.learn?.componentId && record.model?.workshop) records.push(record)
  return records.map(({ learn, model, origin }) => {
    const { componentId, id: _id, footprint: _f, ...rest } = learn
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

/** The most pieces a course slate is read in (readStepSlate `parts`). */
export const COURSE_SLATE_PARTS_MAX = 8

/**
 * Piece `part` of `parts` of a course slate's copy (courseSlateCopy's JSON): its notes cut, in order, into pieces of about
 * the same size, the slate's options in the first only. The course player reads a course slate in a few pieces at once:
 * one answer of a whole course slate (973 KB on the live link) was read and parsed in one task of the page (course TBT
 * pass, 2026-12-14); its pieces' notes, joined in order, are the slate's.
 */
export function courseSlatePart(slateJSON, part, parts) {
  const whole = JSON.parse(slateJSON)
  const sizes = whole.nodes.map((node) => JSON.stringify(node).length)
  const total = sizes.reduce((a, b) => a + b, 0)
  const nodes = []
  let at = 0
  sizes.forEach((size, i) => {
    // the piece a note falls in: by where its middle is in the run of every note's bytes
    const k = Math.min(parts - 1, Math.floor(((at + size / 2) / Math.max(1, total)) * parts))
    if (k === part) nodes.push(whole.nodes[i])
    at += size
  })
  return JSON.stringify(part === 0 ? { options: whole.options, nodes } : { nodes })
}

/**
 * → { shareId, slateJSON, boards? } (slateJSON: a JSON string, as a published deck's; boards: a course slate's). A course
 * slate asked for in `parts` pieces (2 to COURSE_SLATE_PARTS_MAX) answers piece `part` (from 0) with { part, parts }: its
 * boards come with the first; any other slate, or no `parts`, answers whole, as before.
 */
export async function readStepSlate(deps, { userId = null, shareId, part = 0, parts = 1 } = {}) {
  if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) throw refuse('invalid', 'That is not a slate address.')
  const split = Number.isInteger(parts) && parts > 1 && parts <= COURSE_SLATE_PARTS_MAX
  if (split && !(Number.isInteger(part) && part >= 0 && part < parts)) throw refuse('invalid', 'That is not a piece of the slate.')
  const slate = await deps.findSlate(shareId)
  if (!slate || !(await deps.canRead(userId, slate))) throw refuse('not_found', 'That slate is not open to you.')
  const course = slate.options?.learn?.compiled === true
  const slateJSON = course ? courseSlateCopy(slate) : playerSlateCopy(slate)
  if (!slateJSON) throw refuse('not_found', 'That slate is not open to you.')
  const boards = courseSlateBoards(slate)
  if (split && course) return { shareId, slateJSON: courseSlatePart(slateJSON, part, parts), part, parts, ...(part === 0 && boards.length && { boards }) }
  return { shareId, slateJSON, ...(boards.length && { boards }) }
}
