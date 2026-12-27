/* eslint-disable no-inner-declarations */
/* eslint-disable no-undef */
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import promisify from './promisify'
import { followHeard } from '../common/heard-changes.mjs'
import { heldTrades } from '../common/held-trades.mjs'
import { stillOpen, takenDown } from '../common/slate-closed.mjs'
import { PAGE_FIELDS, newSaveName, saveBaseOf, savePatch, withoutLost, withoutNotes } from '../common/slate-save-patch.mjs'
import { baseWith } from '../common/room-check.mjs'
import { followNotes } from '../common/came-back.mjs'
import { LEFT_OUT } from '../common/left-out.mjs'
import { trackSave } from './connectionWatch'
import { letInAgain } from './letInAgain'
import { engineLoadGuard } from './engineMarks'
import { hasLoadGuard } from '../common/keep-lines.mjs'
import { undrawable } from '../common/readable-slate.mjs'

// The slate as the engine exports it, without a color that is only tried on (tryOn.mjs). What a save is named by, and what tells
// whether the page changed, is read here too: a color that is kept is a change, though the canvas showed it before.
export function savedJson(slate) {
  const json = slate.exportJSON(), tried = (slate.v2 ?? slate).triedOn
  if (!tried?.size) return json
  const held = JSON.parse(json)
  for (const without of tried) without(held)
  return JSON.stringify(held)
}

// The slate as a save sends it: what the engine exports, with where its workshop sits.
export function exportForSave(slate, json = savedJson(slate)) {
  const exportedSlate = JSON.parse(json)
  exportedSlate.shareId ||= slate.shareId
  if (slate.workshopOrigin) exportedSlate.options.workshopOrigin = slate.workshopOrigin
  return exportedSlate
}

// What this page knows the server holds (slate-save-patch.mjs): set when the slate is drawn from the
// server, and after each save this page makes. Its saves send what changed since.
export function rememberSaveBase(slate, exportedSlate = exportForSave(slate)) {
  slate.saveBase = saveBaseOf(exportedSlate)
}

// What follows which notes go and come back on this page (came-back.mjs), by slate.
const followed = new WeakMap()
const followOf = slate => followed.get(slate.v2 ?? slate)
/** The slate the canvas made, with what has followed its changes since before it was drawn (Canvas.jsx). */
export const followSlate = (slate, follower) => { followed.set(slate.v2 ?? slate, follower) }
// Whose the changes are that the next save holds (heard-changes.mjs), by slate.
const drawn = new WeakMap()
const drawnOn = slate => drawn.get(slate.v2 ?? slate)
/** A change this page drew (Canvas.jsx): its person's own, or someone else's. */
export function drewChange(slate, pkg, own) {
  if (!slate?.saveBase) return
  const engine = slate.v2 ?? slate
  if (!drawn.has(engine)) drawn.set(engine, followHeard((id) => engine.nodes?.one?.(id)?.options))
  drawn.get(engine)[own ? 'mine' : 'theirs'](pkg)
}

// One save may reach the server more than once: the connection sends it again after a drop, the page sends one more as it
// closes (leave-save.mjs), and changes kept on this device are sent when the slate opens next (offlineCanvas.js). All of
// them go by one name while the page holds the same slate against the same save base, so the server takes the save once
// and never puts it over what others saved since (server/slate-save-core.mjs). `covers` names the page's saves before it
// that no answer came for: this one holds their changes, and they are not taken after it.
const COVERS = 20
const unanswered = new WeakMap()
const openSaves = (slate) => {
  if (!unanswered.has(slate)) unanswered.set(slate, new Set())
  return unanswered.get(slate)
}
const named = new WeakMap()
/** The name of a save of `json` (the slate's export) made now, and those it covers: { saveId, covers? }. It counts as sent. */
export function nameSave(slate, exported) {
  // (where the workshop sits is in the save too, exportForSave)
  const json = slate.workshopOrigin ? `${exported}${JSON.stringify(slate.workshopOrigin)}` : exported
  let name = named.get(slate)
  if (!name || name.base !== slate.saveBase || name.json !== json) {
    name = { base: slate.saveBase, json, saveId: newSaveName() }
    named.set(slate, name)
  }
  const open = openSaves(slate)
  const covers = [...open].filter(saveId => saveId !== name.saveId).slice(-COVERS)
  open.add(name.saveId)
  return { saveId: name.saveId, ...(covers.length && { covers }) }
}
/** Changes this page drew that were kept under these names: its saves hold them. */
export const drewSaves = (slate, saveIds) => saveIds.forEach(saveId => openSaves(slate).add(saveId))
const answered = (slate, { saveId, covers = [] }) => [saveId, ...covers].forEach(name => openSaves(slate).delete(name))

// The request a save sends for the slate as the page holds it now (synchronous: the page's leave save builds it too).
function saveRequest({
  userId,
  orgId,
  slate,
  guestCollaboratorId,
  guestSecret,
  routeKey,
  hasLocalEdit,
  keepProof,
  projectKey,
  trading = new Set(),
  projectId,
}) {
  stillOpen(slate)
  const engine = slate.v2 ?? slate
  const json = savedJson(slate)
  const exportedSlate = exportForSave(slate, json)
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
  // (null: this page can't say what an undo brought back)
  const cameBack = followOf(slate)?.back() ?? null
  const all = slate.saveBase ? savePatch(slate.saveBase, exportedSlate, cameBack?.said ? cameBack.ids.keys() : null) : null
  const patch = withoutNotes(withoutLost(all, slate.saveBase, followOf(slate)?.lost(all?.removed ?? []) ?? []), slate.saveBase, trading)
  const heard = patch && drawnOn(slate)?.heard(patch)
  // Until this page knows which of the values its live room drew are older than an agent's edit, the server leaves those out
  // (roomCheck.mjs): every save goes through here, the one of a page that closes too.
  const unchecked = patch && slate.uncheckedRoom?.(exportedSlate)
  const request = {
    slate: exportedSlate,
    ...(patch && { patch }),
    ...(unchecked && { unchecked }),
    ...(heard && { heard }),
    fields: PAGE_FIELDS,
    // How far the slate's room goes, as this page has it: a version put back later comes after that (older-page-saves.mjs).
    roomTime: engine.collab?.roomTime?.(),
    // (one that changes nothing, with no other on its way, has nothing to take twice)
    ...((!patch || patchChanges(patch) || openSaves(slate).size > 0) && nameSave(slate, trading.size ? `${json} without ${JSON.stringify([...trading])}` : json)),
    nativeConversationRevision: slate.nativeConversationRevision ?? 0,
    // The workshop revision this screen draws every note and card trade through (see native-slate-save).
    ...(typeof engine.tradesThrough === 'function' && { tradesThrough: engine.tradesThrough() }),
    // Whether the engine opens a slate it can't draw a note of with all its lines (engineMarks.js, keep-lines.mjs).
    ...(engineLoadGuard() !== undefined && { loadGuard: engineLoadGuard() }),
    guestCollaboratorId,
    ...(guestSecret && { guestSecret }),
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

// A guest's save goes by their admission. Refused, the page asks to be let in again (letInAgain.js) and sends the save
// once more; no longer let in, the refusal stands.
async function onceLetIn(error, request) {
  const { guestCollaboratorId, guestSecret, slate } = request
  if (error?.error !== 'save-denied' || !await letInAgain({ slateId: slate.options.id, guestCollaboratorId, guestSecret })) throw error
  return Meteor.callAsync(CONSTANTS.methods.slates.update, request)
}

// The key a slate's saves wait under in leave-save.mjs (one per slate the page holds).
export const leaveKeyOf = slate => `slate:${slate?.options?.id ?? ''}`

// Whether a patch changes anything (slate-save-patch.mjs savePatch).
const patchChanges = patch => Boolean(patch && (patch.changed.length || patch.added.length || patch.removed.length || patch.order || Object.keys(patch.options).length))

const LEAVE_BACK_MAX = 20000
/**
 * The save the page sends as it is hidden (leave-save.mjs): the same request as saveSlateLite, as a patch only (never a
 * first save: the server makes no slate from it) with the slate named by its id, so the body stays small. It is read
 * off the slate as it is now against what the server last answered (the save base), so a change the engine has drawn
 * but not yet reported (a drag that ended a moment ago) goes too. While a note and a card wait to have traded places
 * (whenHeldSettled) everything but that note goes, under a name of its own: the save after it holds the note too. Null when
 * nothing waits, when there is no save base, or when a host step waits that is no trade.
 */
export function leaveSaveOf(options) {
  const { slate } = options
  const engine = slate?.v2 ?? slate
  if (!slate?.saveBase || slate.lacksNotes || takenDown(slate)) return null
  const waits = Boolean(engine.hasHeldChanges?.())
  const trading = waits ? heldTrades(engine) : new Set()
  if (waits && !trading.size) return null
  const { exportedSlate, request } = saveRequest({ ...options, keepProof: null, trading })
  if (!patchChanges(request.patch)) return null
  // (it has room for little, leave-save.mjs: without what came back it still says all the page changed)
  if (request.patch.back && JSON.stringify(request.patch.back).length > LEAVE_BACK_MAX) delete request.patch.back
  return {
    method: CONSTANTS.methods.slates.update,
    input: { ...request,
      slate: { options: { id: exportedSlate.options.id }, shareId: exportedSlate.shareId, nodes: [] },
      // Its notes aren't sent, so it says whether it holds one its engine can't draw: only then do deleted lines stay (keep-lines.mjs).
      ...(!hasLoadGuard(request.loadGuard) && { undrawn: undrawable(exportedSlate).length > 0 }) },
  }
}

/** A save left a drawing out: detail is the words for the person. */
export const DRAWING_LEFT = 'slatebox:drawing-left'

// The saves of a slate that no answer has come for, by when they were sent.
const onTheirWay = new WeakMap()
/** How long the oldest save of this slate has waited for its answer (ms), 0 with none on its way. */
export const unansweredFor = (slate) => { const sent = slate && onTheirWay.get(slate); return sent?.size ? Date.now() - Math.min(...[...sent].map(one => one.at)) : 0 }
const onItsWay = (slate) => {
  const one = { at: Date.now() }
  if (!onTheirWay.has(slate)) onTheirWay.set(slate, new Set())
  onTheirWay.get(slate).add(one)
  return () => { onTheirWay.get(slate).delete(one) }
}

const send = async (options) => {
  const { slate, keepProof } = options
  // A note and a card trading places is shown at once but is real only once the server has
  // taken it (creativeSlates.play saves its board and drawing together). Until then the drawing
  // is not stored with it: closed first or refused, the stored slate never had a half trade.
  const engine = slate.v2 ?? slate
  await engine.whenHeldSettled?.()
  const madeAt = Date.now()
  const { restored } = slate
  // (as saveRequest reads it: nothing comes in between)
  const cameBack = followOf(slate)?.back() ?? null
  const upTo = drawnOn(slate)?.now()
  const { exportedSlate, request } = saveRequest(options)
  const result = await Meteor.callAsync(CONSTANTS.methods.slates.update, request)
    .catch((error) => onceLetIn(error, request))
  rememberSaveBase(slate, exportedSlate)
  // (what the server left out it still holds as it was: the page takes that over once its question is answered)
  if (Array.isArray(result?.left)) baseWith(slate.saveBase, result.left)
  // (one still being drawn as this save was made is not named in it)
  const held = request.patch?.back ? new Set(request.patch.back.map(one => one.note.options.id)) : null
  followOf(slate)?.saved(cameBack, held)
  drawnOn(slate)?.saved(upTo ?? 0, result?.behind)
  answered(slate, request)
  // A drawing the server can't read was left out: the page says so (Canvas.jsx).
  // (of a version put back, in the words a restore says everywhere: left-out.mjs)
  if (result?.refused) window.dispatchEvent(new CustomEvent(DRAWING_LEFT, { detail: restored && /left out/.test(result.refused) ? LEFT_OUT : result.refused }))
  if (restored) slate.restored = false
  // The slate as this save stored it: the copy kept on this device follows it (offlineCanvas.js).
  Object.assign(slate, { savedExport: exportedSlate })
  // ...as it was then: a save can wait through a whole disconnect, and changes made meanwhile are not in it.
  slate.savedExportAt = madeAt

  return keepProof ? result : true
}

const saveSlateLiteOnce = (options) => {
  // A page of a course's knowledge check lacks the notes its board keeps back (Canvas.jsx checkCopy): it is only looked at.
  if (options.slate?.lacksNotes) return Promise.reject(new Meteor.Error('looked-at-only', 'This slate is open as a knowledge check. Open it to edit to change it.'))
  const answeredNow = onItsWay(options.slate)
  return send(options).finally(answeredNow)
}

// Each save is counted by the connection notice (connectionWatch.js): after a disconnect it says "All
// changes saved" once every save that waited is answered, or that one was not, with a Retry that saves the
// slate as the page holds it then.
const saveSlateLite = (options) => trackSave(saveSlateLiteOnce(options), () => saveSlateLite(options))

export default saveSlateLite
