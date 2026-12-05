// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Waiting for a sign-in popup's outcome, without trusting the popup's window handle (no Meteor here, so
// node tests drive it with fake clocks; signin.js wires it to the page).
//
// Why: many sign-in pages (Gamma's auth.gamma.app behind Cloudflare, Google, Microsoft, ...) send
// Cross-Origin-Opener-Policy. When the popup reaches such a page the browser cuts it off from this page:
// `win.closed` reads true at once, for good, while the person is still signing in there, and the
// callback page can never reach `window.opener`. So (owner 2026-12-02, Gamma: the popup said "Signed in"
// while the dialog said "Sign-in was canceled"):
//   - the outcome comes from the SERVER (the flow's status, asked by its unguessable flow id, answered
//     only to the person who started it) and from same-origin channels (BroadcastChannel / storage),
//     which reach this page whatever happened to the window handle; a message only makes us ask the
//     server sooner, it never decides by itself;
//   - a window that reads closed is only "maybe canceled": onWindowClosed lets the page say so softly,
//     and we keep listening; it ends as canceled only when the server still says pending after
//     closedGraceMs (or the person presses Cancel);
//   - a real close is still noticed soon: closing the popup hands focus back to this page, while a
//     cut-off popup the person is still signing in on keeps it. So with isFocused given, a window that
//     reads closed while this page has held focus for focusedGraceMs, and the server still says
//     pending, is a cancel. (Pages that show their own "Sign in again" line, the walkthrough, leave it
//     off: someone reading that line with the popup still behind it is not canceled under them.)
//   - a caller may pass closedFocusedGraceMs (Microsoft's import dialog does): a window FIRST read
//     closed while this page already has focus is a close by the person (a page the browser cuts off
//     flips closed while the person is still in the popup, so focus is not here then); with focus
//     held and the server still pending, it ends after that short grace instead of focusedGraceMs.
//     A first read without focus here keeps the rules above.

export const CLOSED_GRACE_MS = 3 * 60000
export const FOCUSED_GRACE_MS = 12000
export const CLOSED_FOCUSED_GRACE_MS = 1500
export const TIMEOUT_MS = 10 * 60000

export const FAILURES = Object.freeze({
  blocked: 'Your browser blocked the sign-in window. Allow pop-ups for Slatebox, then sign in again.',
  closed: 'Sign-in was canceled.',
  timeout: 'That sign-in took too long. Sign in again.',
})

/**
 * flowId         the flow this page started (messages for other flows are ignored)
 * check()        → Promise<{ status: 'pending' | 'done' | 'failed' | 'unknown', code?, message? } | null>
 *                  (null: could not ask; asked again on the next tick)
 * isClosed()     → whether the window handle reads closed (true also when the browser cut it off)
 * listen(fn)     subscribes fn(message) to the same-origin channels; → unsubscribe
 * isFocused()    → whether this page has focus now (document.hasFocus()); null: never cancel early
 * onWindowClosed called once, the first time the window reads closed while still pending
 * closedFocusedGraceMs  null (off), or how long a window first read closed with this page focused
 *                waits (focus held, server pending) before it is a cancel; needs isFocused
 * → { promise: Promise<{ ok: true } | { ok: false, code, message }>, cancel(), poke(), fail(code, message) }
 *   poke(): ask the server now (the page got focus back, say). fail(): the start itself failed.
 */
export function watchSignIn({
  flowId, check, isClosed = () => false, isFocused = null, listen = () => () => {}, onWindowClosed = null,
  timeoutMs = TIMEOUT_MS, closedGraceMs = CLOSED_GRACE_MS, focusedGraceMs = FOCUSED_GRACE_MS, closedFocusedGraceMs = null, pollMs = 1500, closedPollMs = 600,
  now = Date.now, setInterval: every = globalThis.setInterval, clearInterval: stop = globalThis.clearInterval,
}) {
  let done = false
  let finish = () => {}
  let asking = null
  let closedSince = null
  let focusedSince = null
  // the window first read closed with focus already back here (a close by the person)
  let closedHere = false
  const promise = new Promise((resolve) => {
    const timers = []
    let unsubscribe = () => {}
    finish = (outcome) => {
      if (done) return
      done = true
      timers.forEach((timer) => stop(timer))
      try { unsubscribe() } catch {}
      resolve(outcome)
    }
    const started = now()
    try {
      unsubscribe = listen((data) => {
        // Only this flow's own message, and only as a reason to ask the server now.
        if (!data || data.type !== 'agent-sign-in' || typeof data.flowId !== 'string' || data.flowId !== flowId) return
        ask()
      }) || (() => {})
    } catch {}
    timers.push(every(() => { ask() }, pollMs))
    timers.push(every(() => { watchWindow() }, closedPollMs))
    timers.push(every(() => {
      if (now() - started > timeoutMs) finish({ ok: false, code: 'timeout', message: FAILURES.timeout })
    }, 5000))
  })

  // One question at a time; the answer decides.
  function ask() {
    if (done) return Promise.resolve(null)
    if (asking) return asking
    asking = (async () => {
      let status = null
      try { status = await check() } catch { status = null }
      asking = null
      if (done || !status) return status
      if (status.status === 'done') finish({ ok: true })
      else if (status.status === 'failed' || status.status === 'unknown') finish({ ok: false, code: status.code || 'failed', message: status.message || 'Sign-in didn\'t finish. Try again.' })
      return status
    })()
    return asking
  }

  async function watchWindow() {
    if (done) return
    let closed = false
    try { closed = Boolean(isClosed()) } catch { closed = false }
    if (!closed) return
    const at = now()
    if (closedSince === null) {
      closedSince = at
      if (typeof closedFocusedGraceMs === 'number' && typeof isFocused === 'function') {
        try { closedHere = Boolean(isFocused()) } catch { closedHere = false }
      }
      try { onWindowClosed?.() } catch {}
      // Ask once now; after that the regular poll asks (not a question every tick), and once more below.
      await ask()
      if (done) return
    }
    let focused = false
    if (typeof isFocused === 'function') {
      try { focused = Boolean(isFocused()) } catch { focused = false }
    }
    if (!focused) focusedSince = null
    else if (focusedSince === null) focusedSince = at
    const longGone = at - closedSince >= closedGraceMs
    const backHere = focusedSince !== null && at - focusedSince >= focusedGraceMs
    const closedByPerson = closedHere && focusedSince !== null && at - closedSince >= closedFocusedGraceMs
    if (!longGone && !backHere && !closedByPerson) return
    // Still pending: the person closed it (or walked away). One last word from the server first.
    const status = await ask()
    if (done) return
    if (!status || status.status === 'pending') finish({ ok: false, code: 'closed', message: FAILURES.closed })
  }

  return {
    promise,
    cancel: () => finish({ ok: false, code: 'cancelled', message: FAILURES.closed }),
    poke: () => { ask() },
    fail: (code, message) => finish({ ok: false, code, message }),
  }
}
