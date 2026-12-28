// Which notes on a slate are the questions people sent from their phones, by this server's own word: what it drew of a
// round's questions (actions/rooms-drawing.mjs), a seal of each note's words and never the words. A sign-off leaves such a
// note out of the signed version (attestations/core.mjs), so an id is no proof: anybody who edits can write under one.
// A round goes a day after it ends and people sign days later, so this stays with the slate and goes with it. Only the
// server writes and reads it: it is in no page, export or answer, and a copy of the slate has none.
//
//   drawnQuestions { _id: slateId, notes: { <note id>: <seal> } }
import { createHash } from 'node:crypto'
import { isQuestionsNote } from '../../imports/api/common/rooms/layout.mjs'

export const sealOf = (text) => createHash('sha256').update(`question\n${text}`).digest('hex')

// What a drawn question may hold and still say nothing but its words: how it looks and where it stands, and what the canvas
// adds to any note (switches and sizes). Any other text or object (a picture, a link, a drawing, whatever comes later) makes
// it somebody's own note.
const LOOKS = new Set(['id', 'name', 'text', 'groupId', 'shape', 'vectorPath', 'shapeHint', 'backgroundColor', 'foregroundColor', 'fontColor', 'borderColor',
  'borderStyle', 'fontFamily', 'fontWeight', 'fontStyle', 'textXAlign', 'textYAlign', 'textOffset', 'lineColor', 'filters', 'animations', 'rotate', 'resizeRotate', 'shadowColor'])
const isNothing = (value) => ['undefined', 'boolean', 'number'].includes(typeof value) || value === null || value === ''
  || (typeof value === 'object' && Object.values(value).every((inner) => isNothing(inner) && typeof inner !== 'number'))
const isPlain = (options) => (!options.name || options.name === options.id || options.name === options.text)
  && ['shape', 'vectorPath', 'shapeHint'].every((key) => !options[key] || options[key] === 'rectangle')
  && Object.entries(options).every(([key, value]) => LOOKS.has(key) || isNothing(value))

/** The ids of the notes that are still what this server drew. drawn: { id: seal }, from the store below, or null. */
export function ownQuestions(slate, drawn) {
  const notes = Array.isArray(slate?.nodes) ? slate.nodes : []
  const own = new Set()
  if (!drawn) return own
  // a line to a note, or a security property on it, is somebody's word about it
  const spokenOf = new Set(Object.keys(slate.security?.notes ?? {}))
  for (const note of notes) for (const line of note?.relationships?.associations ?? []) { spokenOf.add(line?.parentId); spokenOf.add(line?.childId) }
  const seen = new Set()
  for (const note of notes) {
    const options = note?.options ?? {}
    const { id } = options
    // (two notes under one id: neither is known)
    if (seen.has(id)) { own.delete(id); continue }
    seen.add(id)
    if (isQuestionsNote(id) && Object.hasOwn(drawn, id) && drawn[id] === sealOf(options.text) && isPlain(options)
      && !note.relationships?.associations?.length && !spokenOf.has(id)) own.add(id)
  }
  return own
}

/** collection: drawnQuestions (MongoDB driver, or a fake). */
export function createDrawnQuestions({ collection }) {
  return {
    /** What the server drew on this slate: { id: seal }, or null. */
    of: async (slateId) => (await collection.findOne({ _id: slateId }))?.notes ?? null,
    /** A drawing: `before` are the notes the last one made, taken off; `notes` those of this one, [{ id, text }]. */
    async drew(slateId, { before = [], notes }) {
      const now = Object.fromEntries(notes.filter(({ id }) => isQuestionsNote(id)).map(({ id, text }) => [id, sealOf(text)]))
      const gone = before.filter((id) => isQuestionsNote(id) && !Object.hasOwn(now, id))
      const path = (id) => `notes.${id}`
      const set = Object.fromEntries(Object.entries(now).map(([id, seal]) => [path(id), seal]))
      const unset = Object.fromEntries(gone.map((id) => [path(id), '']))
      if (!Object.keys(set).length && !gone.length) return
      await collection.updateOne({ _id: slateId }, { ...(Object.keys(set).length && { $set: set }), ...(gone.length && { $unset: unset }) }, { upsert: Object.keys(set).length > 0 })
    },
    removeForSlates: (ids) => collection.deleteMany({ _id: { $in: ids } }),
  }
}
