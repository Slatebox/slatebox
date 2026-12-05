// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The sign-in popup, from the walkthrough. The window is opened at once on the click (so the
// browser allows it). Once the server has made the flow, this page (signed in) claims it at
// Slatebox's start route with its login token, which ties the flow to this browser and answers the
// server's sign-in address; the window is cut off from this page (opener = null) and sent there.
// How it went comes from the server (its flow status, polled) and the callback page's same-origin
// message (BroadcastChannel, and localStorage for browsers without one), never from the window handle:
// a sign-in page with Cross-Origin-Opener-Policy cuts the window off, and it then reads closed
// (signin-watch.mjs).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { FAILURES, watchSignIn } from './signin-watch.mjs'

export const CHANNEL = 'slatebox-agent-sign-in'

export const START_PATH = '/connectors/oauth/start'

/** Claims the flow as the signed-in person. → the server's sign-in address, or throws { code, message }. */
export async function claimFlow(flowId) {
  const response = await fetch(START_PATH, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'X-Slatebox-Login-Token': Accounts._storedLoginToken() || '' },
    body: JSON.stringify({ flow: flowId }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || typeof body.authorizeUrl !== 'string') throw { code: body.error || 'failed', message: body.message || 'Sign-in didn\'t start. Try again.' }
  return body.authorizeUrl
}

/** Opens the window now (inside the click). → the window, or null when the browser blocked it. */
export function openSignInWindow() {
  const width = 520
  const height = 720
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2))
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2))
  const win = window.open('about:blank', 'slatebox-agent-sign-in', `popup,width=${width},height=${height},left=${left},top=${top}`)
  if (!win) return null
  try {
    win.document.title = 'Signing in…'
    win.document.body.style.font = '16px system-ui, sans-serif'
    win.document.body.textContent = 'Opening the sign-in page…'
  } catch {}
  return win
}

/**
 * Sends the window to Slatebox's start address and waits for the outcome (signin-watch.mjs: the
 * server's word decides, not the window handle, which sign-in pages with Cross-Origin-Opener-Policy
 * cut off). onWindowClosed: the window reads closed while the server still says pending (the person
 * may have closed it, or the browser only cut it off); the page can say so, and we keep waiting.
 * Without it, a closed window while this page holds focus for 12 s (server still pending) is a cancel;
 * with closedFocusedGraceMs too, a window first read closed with focus already here ends after that grace.
 * → { promise: Promise<{ ok: true } | { ok: false, code, message }>, cancel() }
 */
export function followSignIn(win, { flowId }, { timeoutMs, closedGraceMs, focusedGraceMs, closedFocusedGraceMs, onWindowClosed } = {}) {
  if (!win) return { promise: Promise.resolve({ ok: false, code: 'blocked', message: FAILURES.blocked }), cancel() {} }
  const listen = (deliver) => {
    let channel = null
    try {
      channel = new BroadcastChannel(CHANNEL)
      channel.onmessage = (event) => deliver(event.data)
    } catch {}
    // Browsers without BroadcastChannel: the callback page also leaves the message in localStorage.
    const onStorage = (event) => {
      if (event.key !== CHANNEL || !event.newValue) return
      try { deliver(JSON.parse(event.newValue)) } catch {}
    }
    window.addEventListener('storage', onStorage)
    return () => {
      try { channel?.close() } catch {}
      window.removeEventListener('storage', onStorage)
    }
  }
  const watch = watchSignIn({
    flowId,
    check: () => Meteor.callAsync('connectors.signInStatus', { flowId }),
    isClosed: () => win.closed,
    // A real close hands focus back here, so it ends soon. A page that shows its own "Sign in again"
    // line (onWindowClosed) waits for the person instead.
    isFocused: onWindowClosed ? null : () => document.visibilityState !== 'hidden' && document.hasFocus(),
    listen,
    onWindowClosed,
    ...(timeoutMs && { timeoutMs }),
    ...(closedGraceMs && { closedGraceMs }),
    ...(focusedGraceMs && { focusedGraceMs }),
    // a sign-in page that never cuts the window off: a close by the person ends it in seconds (signin-watch.mjs)
    ...(closedFocusedGraceMs && { closedFocusedGraceMs }),
  })
  // Back on this page (the person closed the popup, or switched back): ask the server now.
  const poke = () => { if (document.visibilityState !== 'hidden') watch.poke() }
  window.addEventListener('focus', poke)
  document.addEventListener('visibilitychange', poke)
  let settled = false
  watch.promise.finally(() => {
    settled = true
    window.removeEventListener('focus', poke)
    document.removeEventListener('visibilitychange', poke)
  })
  claimFlow(flowId).then((authorizeUrl) => {
    // Canceled while the server was asked: the window is not sent on.
    if (settled) return
    try {
      // From here on the outside page cannot reach this one.
      win.opener = null
      win.location.replace(authorizeUrl)
    } catch {
      watch.fail('blocked', FAILURES.blocked)
    }
  }, (problem) => {
    try { win.close() } catch {}
    watch.fail(problem?.code || 'failed', problem?.message || 'Sign-in didn\'t start. Try again.')
  })
  return { promise: watch.promise, cancel: () => watch.cancel() }
}
