// A newer release and this open page. Two things ask it to reload: Meteor (autoupdate), when its connection hears of the
// new release, and a request for code that only a server of another release answers. Both go through Meteor's own reload
// (packages/dynamic-import client.js), which asks here first. The page reloads by itself only where nobody has had a hand on
// it for two minutes, it is out of view or was never touched, nothing would be lost (release-reload.mjs says what counts)
// and the server has just answered; until then a quiet notice with a button says so (ReleaseNotice.jsx), and the person
// chooses. A page whose own code is still on its way has nothing on it yet and need not wait for the hands. That a tab
// reloads by itself at most once in ten minutes is that file's rule.
import { Meteor } from 'meteor/meteor'
import { FRESH_MS, LEAVE_MS, LOOK_MS, SAY_AFTER_MS, showing, waitsFor, watchHands, watchSaves } from '../common/release-reload.mjs'
import { dialogOpen } from '../common/dialog-open.mjs'
import { probeReach } from '../common/connection-notice.mjs'
import { routeLoading } from './boot-splash.mjs'
import { getOpenPage, leavingAsks } from './offlineDevice'
import { releaseHeld, stageHeld } from './release-hold.mjs'
import { onOtherRelease } from './sliced-import-meteor'
import { pauseVoices, voiceOn } from '../../ui/voice/voiceReload'

const SAVE_MS = 3000

const listeners = new Set()
let snapshot = { waiting: false, refused: false }
// what the page's own state says (ReleaseNotice.jsx): how many presenters are open, whether a huddle is on
let scene = { presenters: 0, huddle: false }
let hands = null
let retry = null // Meteor's own "ask me again"
let look = null
let answered = -Infinity // when the server last answered askServer
let asking = false
let say = null
let pressed = false

function publish(next) {
  if (next.waiting === snapshot.waiting && next.refused === snapshot.refused) return
  snapshot = next
  listeners.forEach((listener) => listener())
}

/** What the page waits for now (release-reload.mjs waitsFor), or null. */
export const waitingFor = () => waitsFor({
  showing: () => stageHeld() || showing({ presenters: scene.presenters, pathname: window.location.pathname, search: window.location.search }),
  call: () => scene.huddle,
  voice: voiceOn,
  offline: () => window.navigator.onLine === false || (!routeLoading() && !Meteor.status().connected),
  active: () => !routeLoading() && hands.active(),
  reading: () => !routeLoading() && document.visibilityState !== 'hidden' && hands.begun(),
  typed: () => hands.typed(),
  held: releaseHeld,
  dialog: () => dialogOpen(document),
  // a save, a question to the agent: sent, and not answered yet
  working: () => Boolean(Meteor.connection._anyMethodsAreOutstanding?.()), // eslint-disable-line no-underscore-dangle
  unsaved: () => { try { return leavingAsks() || Boolean(getOpenPage()?.changed()) } catch { return true } },
  // last, for it is asked only once nothing else holds the page: a live connection can be dead for half a minute unseen
  unanswered: () => Date.now() - answered > FRESH_MS,
})

function lookAgain() {
  const why = waitingFor()
  if (why === 'unanswered') askServer() // eslint-disable-line no-use-before-define
  if (why) return
  clearInterval(look)
  look = null
  retry()
}

/** Asks whether the server is there and takes pages (server/readiness.mjs); a proxy's 502 is no answer. */
async function askServer() {
  if (asking) return
  asking = true
  const said = await probeReach({ fetch: (...args) => window.fetch(...args).then((answer) => { if (!answer.ok) throw answer; return answer }) })
  asking = false
  if (said !== 'reachable') return
  answered = Date.now()
  if (look) lookAgain()
}

function wait(again) {
  retry = again
  look ??= setInterval(lookAgain, LOOK_MS)
  say ??= setTimeout(() => publish({ ...snapshot, waiting: true }), SAY_AFTER_MS)
  lookAgain()
}

/** Whether the page may load itself again now: 0 (it asks `again` once it may), 1, or 2 where the person pressed Reload. */
export function mayReload(again) {
  if (pressed) return 2
  if (waitingFor()) { wait(again); return 0 }
  return 1
}

/** The notice's button: what can be saved is saved, a voice session hands itself over, and the page reloads. */
export async function reloadNow() {
  const page = getOpenPage()
  const saved = Promise.resolve().then(() => (page?.changed() ? page.save() : null)).catch(() => null)
  const after = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
  await Promise.race([Promise.all([pauseVoices(), Promise.race([saved, after(SAVE_MS)])]), after(LEAVE_MS)])
  pressed = true
  retry?.()
  // (the browser may have asked first, and the person stayed)
  setTimeout(() => { pressed = false }, 1000)
}

export const releaseSnapshot = () => snapshot
export function subscribeRelease(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function setReleaseScene(next) { scene = next }

if (Meteor.isClient) {
  hands = watchHands(document, { place: () => window.location.pathname })
  watchSaves(Meteor.connection, hands)
  onOtherRelease(() => publish({ ...snapshot, refused: true }))
  window.sbMayReload = mayReload
}
