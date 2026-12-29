// The Meteor side of files attached to a message in Ask Slatebox: who may attach, where the files wait (attachments.mjs), and
// the files of one message, ready for the agent. The road is POST /sbupload/attach (road.mjs, mounted in actions/mount.js).
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { CHAT_FILE_ID, SCHOOL_OFF } from '../../imports/api/common/chat-files.mjs'
import { deleteStoredFile, readStoredObject, storeFile } from '../common/fileStore'
import { readApart } from '../common/page-pool.mjs'
import { PHOTO_CLEAN_LIMITS, cleanPhoto } from '../common/photo-clean.mjs'
import { createHands } from '../diagram-import/road.mjs'
import { PICTURE_KINDS } from '../diagram-import/pictures.mjs'
import { IMPORT_MAX_BYTES } from '../../imports/api/common/diagram-formats.mjs'
import { createHourlyLimit } from '../media/media-lookup.mjs'
import { canStartAI } from '../metering/meteor'
import { refusalErrorArgs } from '../metering/refusal-pay.mjs'
import { surfaceOffFor } from '../methods/ai/ai-settings'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { noAgentFor } from '../methods/no-agent'
import { photoStore } from '../photos/store'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { singleton } from '../singleton'
import { releaseUploads } from '../upload-removal'
import { KEEP, createChatFiles } from './attachments.mjs'
import { ChatFileError, needsNoAgent, refuseFile } from './kinds.mjs'
import { createMessageFiles } from './message-files.mjs'
import { attachRoad } from './road.mjs'
import { chatFileRows } from './rows.mjs'
import { drawSvg } from './svg-picture.mjs'
import { workOn } from '../teams/working-on.mjs'

const ChatFiles = new Mongo.Collection('chatFiles')
const perHour = createHourlyLimit({ perHour: 120 })

const chatFiles = createChatFiles({
  rows: chatFileRows(ChatFiles.rawCollection()),
  files: { put: (key, body) => storeFile({ key, body, contentType: 'application/octet-stream' }), get: readStoredObject, remove: deleteStoredFile },
  cleanPicture: (bytes, { who }) => cleanPhoto(bytes, { kinds: PICTURE_KINDS, who, limits: { ...PHOTO_CLEAN_LIMITS, maxBytes: IMPORT_MAX_BYTES } }),
  drawSvg,
  read: readApart,
  log: (what, details) => console.log(`[chat-files] ${what}`, details), // eslint-disable-line no-console
})

/** A file's refusal as a method answers it: { error, reason }. Anything else as it is. */
export const asMeteorError = (error) => (error instanceof ChatFileError ? new Meteor.Error(error.code, error.message, { status: error.status, ...(error.retryAfter && { retryAfter: error.retryAfter }) }) : error)

/**
 * Whether this person's agent may be given what a file holds: null, or the refusal. The same answers as for a message with
 * words alone, with nothing counted. (A school's rules for its students are in canStartAI and surfaceOffFor.)
 */
export async function filesRefusal(user) {
  const off = await surfaceOffFor({ feature: 'canvas', userId: user._id, probe: true })
  if (!off && await canStartAI(user)) return null
  if (isStudentAccount(user)) return new Meteor.Error('files-off', SCHOOL_OFF)
  return off ? new Meteor.Error('draft-unavailable', off.message) : new Meteor.Error(...refusalErrorArgs(await noAgentFor(user)))
}

async function mayAttach(userId, { name, shareId, size }) {
  const user = await Meteor.users.findOneAsync({ _id: userId, isDisabled: { $ne: true } })
  if (!user) throw new Meteor.Error('sign_in', 'Sign in to attach a file.', { status: 401 })
  let slateId = null
  if (shareId !== null) {
    // (as the conversation itself asks, which the file is for: methods/canvas-conversation.js resolve)
    const access = await resolvePresentationSlate(shareId, userId)
    if (!access?.canEdit) throw new Meteor.Error('unavailable', 'Files can be attached on a slate you can edit.', { status: 403 })
    slateId = access.slateBase._id
  }
  // A picture may be put on the slate, and a diagram drawn, with no agent; a student whose school has it off only the last.
  const refused = await workOn({ shareId }, () => filesRefusal(user))
  const withoutAgent = isStudentAccount(user) ? ['diagram'] : ['picture', 'drawing', 'diagram']
  const allowed = (kind) => { if (refused && !withoutAgent.includes(kind)) throw refused }
  if (refused && !needsNoAgent(name, withoutAgent)) throw refused
  if (!perHour.take(userId)) throw refuseFile('file-count', name, { message: 'Too many files attached in the last hour. Try again later.' })
  await chatFiles.roomFor(userId, name, size)
  return { userId, guest: Boolean(user.isAnonymous), slateId, allowed }
}

// The import's places for large files, given when the road is mounted: one line for both.
let places = (_who, work) => work()
/** The files of one message: claim(...) and open(...) of message-files.mjs. */
export const messageFiles = createMessageFiles({
  claim: chatFiles.claim, read: chatFiles.readAttachments, bytesOf: chatFiles.bytesOf,
  place: (who, work) => places(who, work),
  photos: {
    address: async ({ userId, type, ext }) => photoStore.store({ userId, bytes: null, type, ext, dryRun: true }),
    store: ({ key, bytes, type }) => storeFile({ key, body: bytes, contentType: type }),
    // on no slate by then (the preview was let go): removed like any upload nothing shows
    release: (key) => releaseUploads([key], { notBefore: Date.now() + 2 * 60 * 60 * 1000 }),
    limit: photoStore.limit,
  },
})

/** The rows of the files a message names (view.files), theirs and of this slate; nothing of them is read. Throws as a method does. */
export async function filesOfMessage(ids, { userId, slateId }) {
  try { return await messageFiles.claim({ userId, slateId, ids }) } catch (error) { throw asMeteorError(error) }
}

export function mountChatFiles(app, { signedInUser, place }) {
  places = place
  app.post('/sbupload/attach', attachRoad({
    signedInUser, mayAttach, place, keep: chatFiles.keep, inHand: createHands(),
    log: (error) => console.error('[chat-files] attach', error?.name, error?.code ?? ''), // eslint-disable-line no-console
  }))
}

Meteor.methods({
  // × on a file's chip. Theirs only; one that is not here any more is no error.
  async 'chatFiles.remove'(id) {
    if (!this.userId || typeof id !== 'string' || !CHAT_FILE_ID.test(id)) return
    this.unblock()
    await chatFiles.remove({ userId: this.userId, ids: [id] })
  },
})

addRemovalHooks({
  slatesRemoved: (slateIds) => chatFiles.forget({ slateIds }),
  accountRemoved: (userId) => chatFiles.forget({ userId }),
})
singleton('chatFiles.sweep', 10 * 60 * 1000, () => chatFiles.sweep(), { firstAfterMs: 60 * 1000 })
export { KEEP }
