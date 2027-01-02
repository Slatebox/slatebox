// The page's writes that are not answered yet go once more as it is hidden (leave-save.mjs explains why): over HTTP
// with keepalive, which the browser delivers after the page is gone, or sendBeacon where fetch cannot. The person's
// Meteor login token goes in a header (never a cookie: another site cannot make this request as them).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { LEAVE_SAVE_PATH, closeTextBox, createLeaveSaves, keptAnswers, leaveSaveBody, listenForLeave, sayLeaving, settleKeptAnswers } from '../common/leave-save.mjs'

const loginToken = () => {
  try { return Accounts._storedLoginToken?.() || null } catch { return null }
}

/** Sent now, over HTTP: what the connection would only hear once it has answered what is before it. */
export const sendApart = (method, input) => post(leaveSaveBody({ method, input }))

function post(text) {
  const token = loginToken()
  try {
    fetch(LEAVE_SAVE_PATH, {
      method: 'POST',
      keepalive: true,
      credentials: 'omit',
      headers: { 'content-type': 'application/json', ...(token && { 'x-slatebox-login-token': token }) },
      body: text,
    }).catch(() => {})
  } catch {
    // no keepalive fetch here (an older browser, or the 64 KiB in flight used up): a beacon carries the token in its body
    try {
      const body = token ? JSON.stringify({ ...JSON.parse(text), token }) : text
      navigator.sendBeacon?.(LEAVE_SAVE_PATH, new Blob([body], { type: 'application/json' }))
    } catch { /* nothing more the page can do as it goes */ }
  }
}

// who is signed in (before the login has resumed on a page just loaded: the stored id)
const signedIn = () => {
  // eslint-disable-next-line no-underscore-dangle
  try { return Meteor.userId() || Accounts._storedUserId?.() || null } catch { return null }
}
// the tab's session store: a reload keeps it, another tab never sees it
const session = () => {
  try { return typeof window === 'undefined' ? null : window.sessionStorage } catch { return null }
}
const kept = keptAnswers(session(), { user: signedIn })

export const leaveSaves = createLeaveSaves({ post, keep: (text) => kept.keep(text), forget: (text) => kept.forget(text) })

// one settle per page at a time, shared by every course read that asks for it
let settling = null
// the door waits up to 5 s for a first request still running; the course is read after this at the latest
const SETTLE_CAP_MS = 9000

/**
 * Before a course reads its answers (learn.enroll): the course answers this tab kept (sent while the connection was
 * down, the page gone before Meteor answered) go through the door and are waited for, so the read has them
 * (leave-save.mjs). Resolves at once when nothing waits; never rejects; never waits longer than SETTLE_CAP_MS.
 */
export function settleKeptCourseAnswers() {
  if (!kept.mine().length) return Promise.resolve()
  if (settling) return settling
  const send = async (text) => {
    const token = loginToken()
    const response = await fetch(LEAVE_SAVE_PATH, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json', ...(token && { 'x-slatebox-login-token': token }) },
      body: text,
    })
    return response.status
  }
  let cap = null
  settling = Promise.race([
    settleKeptAnswers({ kept, send }).catch(() => null),
    new Promise((resolve) => { cap = setTimeout(resolve, SETTLE_CAP_MS) }),
  ]).finally(() => { clearTimeout(cap); settling = null })
  return settling
}

let listening = false
function listen() {
  if (listening || typeof window === 'undefined') return
  listening = true
  sayLeaving(window)
  listenForLeave(window, (why) => {
    // whatever closing the box does, what waits is sent
    try { if (why === 'pagehide') closeTextBox(window.document) } finally { leaveSaves.leave() }
  })
}

/** Meteor.callAsync for a write that must outlive the page: sent again over HTTP if the page goes before the answer. */
export function callKept(method, input, options) {
  listen()
  const done = leaveSaves.inFlight({ method, input, options })
  return Meteor.callAsync(method, input, options).finally(done)
}

/** Send a watched key's write now (the canvas closing inside the app, before its slate is taken down). */
export function flushLeave(key) {
  return leaveSaves.flush(key, ({ method, input, options }) => { Meteor.callAsync(method, input, options).catch((error) => console.warn('This slate was not saved.', error?.error ?? error)) })
}

/** Watch a key whose write may wait (the canvas's unsaved changes, a course move queued behind another): see leave-save.mjs. */
export function watchLeave(key, build) {
  listen()
  return leaveSaves.watch(key, build)
}
