// The canvas page and slates kept on this device (docs/offline.md, offline-slates.mjs):
// - a slate that loads is kept (a person's own or their team's slate), and so is each save of it;
// - while the server cannot be reached, what the page holds is kept every few seconds and as the page
//   closes, so a reload or a closed laptop loses nothing;
// - opened with no connection, the slate is drawn from what was kept;
// - the next time it loads online, what waited is saved first, as this person's changes only.
// While the page stays open, the edits also wait in the slate's live document (Yjs) and in the
// app's own connection, and both send them when it is back.
import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import CONSTANTS from '../common/constants'
import { changedSince, keepsOffline } from '../common/offline-slates.mjs'
import { settlePaintedName } from '../common/own-slate-names.mjs'
import { deviceSlates, deviceUserId, forgetOwnName } from './offlineDevice'
import { exportForSave } from './saveSlateLite'

const KEEP_EVERY_MS = 2000

export function accessFrom(level) {
  if (level?.isEditable) return 'edit'
  if (level?.isCommentOnly) return 'comment'
  if (level?.isReadOnly) return 'read'
  return null
}

const quietly = promise => Promise.resolve(promise).catch((error) => {
  console.warn('Slates on this device:', error?.message ?? error) // eslint-disable-line no-console
  return null
})

/**
 * The server's answer to opening this slate, before anything is done with it: a name painted from this device
 * (own-slate-names.mjs) is put right, or, refused or gone, taken away and forgotten.
 */
export function settleName(key, answer) {
  if (answer?.accessLevel && answer.slateBase) settlePaintedName(key, answer.slateBase.options)
  else forgetOwnName(key)
}

/** After a slate loads from the server. */
export function rememberLoaded({ key, slateBase, accessLevel, requiresTracking, asEmbed }) {
  const userId = deviceUserId()
  const access = accessFrom(accessLevel)
  if (!keepsOffline({ userId, slateBase, requiresTracking, asEmbed, access })) return Promise.resolve(false)
  return quietly(deviceSlates.remember({ key, userId, slate: slateBase, access, named: Meteor.user()?.isAnonymous === false }))
}

// A page saves often while someone edits: the kept copy follows at most every few seconds, with the
// time of the save it records.
const SAVED_EVERY_MS = 4000
const savedLater = new Map()

/** After a save of this slate reached the server. */
export function rememberSaved(key, slate) {
  const userId = deviceUserId()
  if (!userId || !slate) return
  const at = Date.now()
  const waiting = savedLater.get(key)
  if (waiting) { waiting.at = at; return }
  const entry = { at }
  savedLater.set(key, entry)
  setTimeout(() => {
    savedLater.delete(key)
    // The slate as the server stored it (saveSlateLite.js), not what the page holds by now.
    const exported = slate.savedExport
    if (exported) quietly(deviceSlates.saved({ key, userId, slate: exported, at: entry.at }))
  }, SAVED_EVERY_MS)
}

/**
 * Before the page draws the slate from the server: what was kept offline is saved first, against the
 * slate as the server holds it now (`revision`). Resolves { sent, refused? }.
 */
export async function sendKept(key, revision) {
  const userId = deviceUserId()
  if (!userId) return { sent: false }
  const result = await quietly(deviceSlates.flush(key, userId, async (args) => {
    const orgId = Meteor.user()?.orgId
    await Meteor.callAsync(CONSTANTS.methods.slates.update, { ...args, slate: { ...args.slate, ...(orgId && { orgId }) } })
  }, { nativeConversationRevision: revision ?? 0 }))
  return result ?? { sent: false }
}

/** What opens this slate with no connection, or null when nothing of it is kept for this person. */
export function openKept(key) {
  const userId = deviceUserId()
  if (!userId) return Promise.resolve(null)
  return quietly(deviceSlates.open(key, userId))
}

/**
 * While the server cannot be reached, keep what the page holds (`getSlate()` is the page's slate).
 * Returns a function that stops.
 */
export function keepWhileOffline(key, getSlate) {
  let last = null
  let timer = null
  const keep = () => {
    const slate = getSlate()
    if (!slate?.saveBase || Meteor.status().connected) return
    let json
    try { json = slate.exportJSON() } catch { return }
    if (json === last) return
    last = json
    const exported = exportForSave(slate)
    // Nothing changed since the server last held it: nothing waits.
    if (!changedSince(slate.saveBase, exported)) return
    const userId = deviceUserId()
    if (userId) quietly(deviceSlates.keepPending({ key, userId, slate: exported, saveBase: slate.saveBase }))
  }
  const onHide = () => keep()
  const watch = Tracker.autorun(() => {
    const { connected } = Meteor.status()
    clearInterval(timer)
    timer = connected ? null : setInterval(keep, KEEP_EVERY_MS)
  })
  window.addEventListener('pagehide', onHide)
  document.addEventListener('visibilitychange', onHide)
  return () => {
    watch.stop()
    clearInterval(timer)
    window.removeEventListener('pagehide', onHide)
    document.removeEventListener('visibilitychange', onHide)
  }
}
