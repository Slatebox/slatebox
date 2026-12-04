// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The sign-in window for Ask Slatebox's Connect card (slot chat.connectSignIn): the same popup the
// Integrations page opens (signin.js), started by the person's own click on Connect. plan is what
// integrations.connectLink says that click runs: connectors.signIn for an MCP vendor, or a built-in
// integration's own connect (canva.connect, slack.connect, vanta.connect, ...), each answering the flow
// this page claims; Google's is its own code client (google.js), loaded ahead by prepare().
// → { ok: true } | { ok: false, code, message }
import { Meteor } from 'meteor/meteor'
import { followSignIn, openSignInWindow } from './signin'
import { connectGoogle, preloadGoogle } from './google'

const words = (error) => error?.reason || error?.message || 'Sign-in didn\'t start. Try again.'

export async function runChatSignIn(plan) {
  if (!plan?.actionId) return { ok: false, code: 'failed', message: 'Nothing to sign in to.' }
  if (plan.actionId === 'google.connect') {
    try {
      // The client id is read ahead (prepare), so Google's window opens inside the click: a server round
      // trip first can outlast the browser's allowance for pop-ups (Safari, Firefox).
      const clientId = googleClientId || (await Meteor.callAsync('google.status', {}))?.clientId
      await connectGoogle(clientId)
      return { ok: true }
    } catch (error) {
      return { ok: false, code: error?.code || 'failed', message: words(error) }
    }
  }
  // Opened inside the click, before the server is asked, so the browser allows it.
  const win = openSignInWindow()
  try {
    const started = await Meteor.callAsync(plan.actionId, plan.args || {})
    const outcome = await followSignIn(win, started).promise
    try { if (win && !win.closed) win.close() } catch {}
    return outcome
  } catch (error) {
    try { win?.close() } catch {}
    return { ok: false, code: error?.error || error?.code || 'failed', message: words(error) }
  }
}

// Google's window must open inside the click, so its script loads when the card shows.
let googleClientId = null
runChatSignIn.prepare = (plan) => {
  if (plan?.actionId !== 'google.connect') return
  preloadGoogle().catch(() => {})
  if (!googleClientId) Meteor.callAsync('google.status', {}).then((status) => { googleClientId = status?.clientId || null }).catch(() => {})
}
