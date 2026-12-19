/* eslint-disable no-inner-declarations */
/* eslint-disable no-undef */
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import promisify from './promisify'
import { saveBaseOf, savePatch } from '../common/slate-save-patch.mjs'
import { trackSave } from './connectionWatch'

// The slate as a save sends it: what the engine exports, with where its workshop sits.
export function exportForSave(slate) {
  const exportedSlate = JSON.parse(slate.exportJSON())
  exportedSlate.shareId ||= slate.shareId
  if (slate.workshopOrigin) exportedSlate.options.workshopOrigin = slate.workshopOrigin
  return exportedSlate
}

// What this page knows the server holds (slate-save-patch.mjs): set when the slate is drawn from the
// server, and after each save this page makes. Its saves send what changed since.
export function rememberSaveBase(slate, exportedSlate = exportForSave(slate)) {
  slate.saveBase = saveBaseOf(exportedSlate)
}

// The request a save sends for the slate as the page holds it now (synchronous: the page's leave save builds it too).
function saveRequest({
  userId,
  orgId,
  slate,
  guestCollaboratorId,
  routeKey,
  hasLocalEdit,
  keepProof,
  projectKey,
  projectId,
}) {
  const engine = slate.v2 ?? slate
  const exportedSlate = exportForSave(slate)
  // The server builds the search fields when it saves (server/slate-search-fields.mjs).
  // Don't overwrite the exportedSlate userId created and those that modify it
  // the only time a userId is passed is when the slate is created
  if (userId) {
    exportedSlate.userId = userId
  }

  if (orgId) {
    exportedSlate.orgId = orgId
  } else if (Meteor.user()?.orgId) {
    exportedSlate.orgId = Meteor.user().orgId
  }

  // What this page changed since it last knew what the server held. A page that is behind (its relay
  // dropped) then changes only its own edits. The whole slate still goes too, for a server of the
  // previous release during a deploy.
  const patch = slate.saveBase ? savePatch(slate.saveBase, exportedSlate) : null
  const request = {
    slate: exportedSlate,
    ...(patch && { patch }),
    nativeConversationRevision: slate.nativeConversationRevision ?? 0,
    // The workshop revision this screen draws every note and card trade through (see native-slate-save).
    ...(typeof engine.tradesThrough === 'function' && { tradesThrough: engine.tradesThrough() }),
    guestCollaboratorId,
    ...(routeKey && { routeKey }),
    ...(hasLocalEdit && { hasLocalEdit: true }),
    ...(keepProof && { keepProof }),
    // A drive link's key the canvas was opened with (?p=<key>): an editor by the project's link saves through it.
    ...(projectKey && { projectKey }),
    // "Add a slate" in a project: a new slate's first save files it there (createSlate.js; the
    // server places it only when it makes the slate, server/methods/native-slate-save.mjs)
    ...(projectId && { projectId }),
  }
  return { exportedSlate, request }
}

// The key a slate's saves wait under in leave-save.mjs (one per slate the page holds).
export const leaveKeyOf = slate => `slate:${slate?.options?.id ?? ''}`

// Whether a patch changes anything (slate-save-patch.mjs savePatch).
const patchChanges = patch => Boolean(patch && (patch.changed.length || patch.added.length || patch.removed.length || patch.order || Object.keys(patch.options).length))

/**
 * The save the page sends as it is hidden (leave-save.mjs): the same request as saveSlateLite, as a patch only (never a
 * first save: the server makes no slate from it) with the slate named by its id, so the body stays small. It is read
 * off the slate as it is now against what the server last answered (the save base), so a change the engine has drawn
 * but not yet reported (a drag that ended a moment ago) goes too. Null when nothing waits, when there is no save base,
 * or when a host step still waits for its own save (whenHeldSettled).
 */
export function leaveSaveOf(options) {
  const { slate } = options
  const engine = slate?.v2 ?? slate
  if (!slate?.saveBase || engine?.hasHeldChanges?.()) return null
  const { exportedSlate, request } = saveRequest({ ...options, keepProof: null })
  if (!patchChanges(request.patch)) return null
  return {
    method: CONSTANTS.methods.slates.update,
    input: { ...request, slate: { options: { id: exportedSlate.options.id }, shareId: exportedSlate.shareId, nodes: [] } },
  }
}

const saveSlateLiteOnce = async (options) => {
  const { slate, keepProof } = options
  // A note and a card trading places is shown at once but is real only once the server has
  // taken it (creativeSlates.play saves its board and drawing together). Until then the drawing
  // is not stored with it: closed first or refused, the stored slate never had a half trade.
  const engine = slate.v2 ?? slate
  await engine.whenHeldSettled?.()
  const madeAt = Date.now()
  const { exportedSlate, request } = saveRequest(options)
  const result = await Meteor.callAsync(CONSTANTS.methods.slates.update, request)
  rememberSaveBase(slate, exportedSlate)
  // The slate as this save stored it: the copy kept on this device follows it (offlineCanvas.js).
  Object.assign(slate, { savedExport: exportedSlate })
  // ...as it was then: a save can wait through a whole disconnect, and changes made meanwhile are not in it.
  slate.savedExportAt = madeAt

  return keepProof ? result : true
}

// Each save is counted by the connection notice (connectionWatch.js): after a disconnect it says "All
// changes saved" once every save that waited is answered, or that one was not, with a Retry that saves the
// slate as the page holds it then.
const saveSlateLite = (options) => trackSave(saveSlateLiteOnce(options), () => saveSlateLite(options))

export default saveSlateLite
