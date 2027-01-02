// The limits of start-wait.mjs on this page's own connection, and the one anonymous line a stalled start sends
// (connection.report, server/metrics/connection.js): which step, for how long, and which methods were unanswered, so the
// next stall can be explained. No account, no address, no slate.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { forgetStartSave } from '../common/first-slate-route.mjs'
import { forgetSignInWords, signInWords } from '../common/start-top.mjs'
import { boundedWait, mayAskAgain, methodWait, SLOW_LINE, STEP_MS } from '../common/start-wait.mjs'

const KEPT = 'sb.startStall'
const METHOD = {
  resume: 'login', create: CONSTANTS.methods.users.createAnonymous, login: 'login',
  share: CONSTANTS.methods.slates.generateShareId, open: CONSTANTS.methods.slates.open,
  keep: CONSTANTS.methods.drawLink.keep, first: CONSTANTS.methods.firstSlate.create, talk: CONSTANTS.methods.firstSlate.open,
}

// The line goes through the connection that may be the one that is stuck, so it is kept in this tab until it is answered
// and sent by the next page load otherwise (so one whose answer alone was lost may be counted twice).
function send(start) {
  Meteor.callAsync(CONSTANTS.methods.connection.report, { start }).then(() => {
    try { window.sessionStorage.removeItem(KEPT) } catch { /* no storage */ }
  }, () => {})
}
function report(start) {
  try { window.sessionStorage.setItem(KEPT, JSON.stringify(start)) } catch { /* no storage: this one try */ }
  send(start)
}
Meteor.startup(() => {
  let kept = null
  try { kept = JSON.parse(window.sessionStorage.getItem(KEPT)) } catch { /* no storage */ }
  if (kept) send(kept)
})

/**
 * A fresh connection. A disconnect that says goodbye ends the server's side of it too, so a session stuck behind one
 * unanswered method is not taken up again; Meteor then sends every unanswered method and subscription again. While the
 * page is still connecting it is left alone: Meteor is already trying. And a connection that still holds a method not
 * safe to send twice (one begun on the page before, My slates say) is kept: only Try again is offered then.
 */
export function freshConnection() {
  const { connected, status } = Meteor.status()
  if (connected && !mayAskAgain(Meteor.connection?._outstandingMethodBlocks)) return // eslint-disable-line no-underscore-dangle
  if (connected) Meteor.disconnect()
  if (connected || status === 'waiting' || status === 'offline') Meteor.reconnect()
}

/** boundedWait for a step of opening a slate (STEPS), on this page's connection. */
export function startWait(step, run, { limitMs = STEP_MS, recover = freshConnection, method = METHOD[step], ...options } = {}) {
  let seen = null
  // what the queue looked like when the step was found late, before the recovery changes it
  const look = () => {
    const connected = Boolean(Meteor.status().connected)
    return { connected, ...methodWait(Meteor.connection?._outstandingMethodBlocks, method) } // eslint-disable-line no-underscore-dangle
  }
  return boundedWait(run, {
    limitMs,
    recover: recover && ((again) => { seen = look(); return recover(again) }),
    onEnd: (how, waitedMs) => report({ step, how, waitedMs: Math.round(waitedMs), ...(seen ?? look()) }),
    stalledError: () => new Meteor.Error('start-stalled', SLOW_LINE),
    ...options,
  })
}

// Slates whose address this page just made: they are new and small, so opening one has the short limit and is asked
// again by itself. Another slate may be large.
const made = new Set()
export const madeHere = (shareId) => { made.add(shareId) }
export const wasMadeHere = (shareId) => made.has(shareId)

// What was typed into the question the server's page shows on /new before the app has drawn (new-shell.mjs): kept in this
// tab when Try again starts the page over, read by the start page (FirstSlate.jsx), then forgotten.
const WORDS = 'sb.startWords'
export function keepShellWords() {
  // (what was sent and picked there as well, for the served page to show again: new-shell-early.mjs)
  if (window.sbNew?.keep) { window.sbNew.keep(); return }
  try {
    const typed = document.querySelector('#sb-new input[name="say"]')?.value
    if (typed) window.sessionStorage.setItem(WORDS, typed)
  } catch { /* no storage */ }
}
/** The same once the app has drawn: `words()` is what stands in the box as the page loads itself again (packages/dynamic-import client.js). */
export function keepOnReload(words) {
  const keep = () => { try { const now = words(); if (now) window.sessionStorage.setItem(WORDS, now) } catch { /* no storage */ } }
  window.addEventListener('sb:reload', keep)
  return () => window.removeEventListener('sb:reload', keep)
}
/** …or what stood there when they went to sign in (start-top.mjs). */
export const keptShellWords = () => { try { return window.sessionStorage.getItem(WORDS) || signInWords(window.localStorage, window.sessionStorage) } catch { return '' } }
export const forgetShellWords = () => { try { window.sessionStorage.removeItem(WORDS); if (signInWords(window.localStorage, window.sessionStorage)) forgetStartSave(window.sessionStorage); forgetSignInWords(window.localStorage, window.sessionStorage) } catch { /* no storage */ } }
