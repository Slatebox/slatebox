// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Connecting Vanta is one click: the window opens inside the click, the server makes the sign-in
// flow (vanta.connect), this page claims it and sends the window to Vanta's own page for the
// person's region (signin.js followSignIn), and Allow there finishes it.
import { Meteor } from 'meteor/meteor'
import { followSignIn, openSignInWindow } from './signin'

/** Must be called inside the click. region: us, eu, aus or gov. → { ok: true } | { ok: false, code, message } */
export async function connectVanta({ region = 'us', onPending = () => {} } = {}) {
  const win = openSignInWindow()
  try {
    const started = await Meteor.callAsync('vanta.connect', { region })
    const follow = followSignIn(win, started)
    onPending(follow.cancel)
    const outcome = await follow.promise
    try { if (win && !win.closed) win.close() } catch {}
    return outcome
  } catch (error) {
    try { win?.close() } catch {}
    throw error
  }
}
