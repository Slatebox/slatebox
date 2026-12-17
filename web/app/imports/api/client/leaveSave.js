// The page's writes that are not answered yet go once more as it is hidden (leave-save.mjs explains why): over HTTP
// with keepalive, which the browser delivers after the page is gone, or sendBeacon where fetch cannot. The person's
// Meteor login token goes in a header (never a cookie: another site cannot make this request as them).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { LEAVE_SAVE_PATH, createLeaveSaves, listenForLeave } from '../common/leave-save.mjs'

const loginToken = () => {
  try { return Accounts._storedLoginToken?.() || null } catch { return null }
}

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

export const leaveSaves = createLeaveSaves({ post })

let listening = false
function listen() {
  if (listening || typeof window === 'undefined') return
  listening = true
  listenForLeave(window, () => leaveSaves.leave())
}

/** Meteor.callAsync for a write that must outlive the page: sent again over HTTP if the page goes before the answer. */
export function callKept(method, input, options) {
  listen()
  const done = leaveSaves.inFlight({ method, input, options })
  return Meteor.callAsync(method, input, options).finally(done)
}

/** Send a watched key's write now (the canvas closing inside the app, before its slate is taken down). */
export function flushLeave(key) {
  return leaveSaves.flush(key)
}

/** Watch a key whose write may wait (the canvas's unsaved changes, a course move queued behind another): see leave-save.mjs. */
export function watchLeave(key, build) {
  listen()
  return leaveSaves.watch(key, build)
}
