// Join by phone, Ask the room: a step of a slate's presentation turned into an activity. Kept with the slate as
// data (behavior as data, the way a smart component keeps its rules): the kind, what every phone sees
// (publicPart), the step, and the two notes it drew (the question card and the results area). Never an answer.
// The kind namespace stays open (activity.mjs createActivityKinds): wave 2 adds learn.* kinds without a new
// shape. A room's activity opened from an ask has the ask's id, so the reveal finds where to draw.
// No Meteor here (server/rooms/meteor.js gives it a MongoDB driver collection).
import { randomBytes } from 'node:crypto'
import { ACTIVITY_KINDS } from '../../imports/api/common/rooms/activity.mjs'
import { RoomError } from './core.mjs'

export const ASKS_PER_SLATE = 50
export const ASK_ID = /^[A-Za-z0-9_-]{8,64}$/

const refuse = (status, code, message) => {
  throw new RoomError(status, code, message)
}

const view = (doc) =>
  doc && {
    askId: doc._id,
    stepIndex: doc.stepIndex,
    kind: doc.kind,
    publicPart: doc.publicPart,
    noteIds: { ...doc.noteIds },
    createdAt: doc.createdAt,
  }

export function createRoomAsks({ collection, now = () => Date.now(), newId = () => randomBytes(12).toString('base64url'), kinds = ACTIVITY_KINDS }) {
  if (!collection) throw new Error('createRoomAsks needs a collection')

  /** A checked ask, before it is drawn: { askId, stepIndex, kind, publicPart }. Refused with 400 when it is not one. */
  function check({ stepIndex = 0, kind, publicPart = {} } = {}) {
    const def = kinds.get(kind)
    if (!def) refuse(400, 'invalid_activity', `Ask the room takes ${kinds.list().join(', ')}.`)
    if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex > 999) refuse(400, 'invalid_request', 'Name a step of the presentation (0 is the first).')
    const checked = def.validatePublic(publicPart)
    if (!checked.ok) refuse(400, 'invalid_activity', checked.error)
    return { askId: newId(), stepIndex, kind, publicPart: checked.value }
  }

  return {
    check,
    async add(slate, ask, { noteIds, by = null } = {}) {
      if ((await collection.find({ slateId: slate._id }, { projection: { _id: 1 } }).limit(ASKS_PER_SLATE).toArray()).length >= ASKS_PER_SLATE)
        refuse(409, 'too_many_asks', `A slate holds at most ${ASKS_PER_SLATE} questions for the room. Remove one first.`)
      const doc = { _id: ask.askId, slateId: slate._id, shareId: slate.shareId, stepIndex: ask.stepIndex, kind: ask.kind, publicPart: ask.publicPart, noteIds: { ...noteIds }, by, createdAt: now() }
      await collection.insertOne(doc)
      return view(doc)
    },
    async list(slateId) {
      const docs = await collection.find({ slateId }).sort({ stepIndex: 1, createdAt: 1 }).limit(ASKS_PER_SLATE).toArray()
      return docs.map(view)
    },
    async get(slateId, askId) {
      if (typeof askId !== 'string' || !ASK_ID.test(askId)) return null
      return view(await collection.findOne({ _id: askId, slateId }))
    },
    async remove(slateId, askId) {
      const result = await collection.deleteMany({ _id: askId, slateId })
      return result.deletedCount > 0
    },
    removeForSlates: (ids) => collection.deleteMany({ slateId: { $in: ids } }),
  }
}
