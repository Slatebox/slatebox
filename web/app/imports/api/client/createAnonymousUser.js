import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { Random } from 'meteor/random'
import { Tracker } from 'meteor/tracker'
import CONSTANTS from '../common/constants'
import { guestFrom } from '../common/guest-from.mjs'
import { oneGuest } from '../common/one-guest.mjs'
import { freshConnection, startWait } from './startWait'

// A sign-in already under way (a saved session resuming, a password or passkey sign-in) finishes
// first: a guest is never made over it, and none at all when it ends signed in.
const settled = () => new Promise((resolve) => {
  Tracker.autorun((computation) => {
    if (Meteor.loggingIn()) return
    computation.stop()
    resolve(Boolean(Meteor.userId()))
  })
})

// This tab's name for the guest it is making, a secret only it holds: asked again with it (a connection made afresh, Try
// again, a reload), the server answers the same guest (server/common/guest-start.mjs). Forgotten once it is signed in.
const KEY = 'sb.guestStart'
let startKey = null
function guestKey() {
  try { startKey ||= window.sessionStorage.getItem(KEY) } catch { /* no storage: this page only */ }
  startKey ||= Random.secret()
  try { window.sessionStorage.setItem(KEY, startKey) } catch { /* as above */ }
  return startKey
}
function forgetGuestKey() {
  startKey = null
  try { window.sessionStorage.removeItem(KEY) } catch { /* as above */ }
}

const login = token => new Promise((resolve, reject) => {
  Meteor.loginWithToken(token, (err) => (err ? reject(err) : resolve()))
})
// Signed in after all, when the answer to login itself was what got lost.
const signedIn = async () => {
  freshConnection()
  await new Promise((resolve) => {
    Tracker.autorun((computation) => {
      if (Meteor.loggingIn() || !Meteor.userId()) return
      computation.stop()
      resolve()
    })
  })
  return { done: true }
}

// The guest itself. From a page that shows a shared link, the server counts the start with those links' (a class behind
// one school address); when that link does not open, or on any other page, it is an ordinary guest.
async function startGuest({ referralCode, onStalled, from }) {
  const { createAnonymous, createGuestFromLink } = CONSTANTS.methods.users
  const opts = { startKey: guestKey(), ...(referralCode && { referralCode }) }
  if (from) {
    try {
      return await startWait('create', () => Meteor.callAsync(createGuestFromLink, { ...opts, from }), { onStalled, method: createGuestFromLink })
    } catch (error) {
      // 404: a server from before this method, during a release
      if (error?.error !== 'no-link' && error?.error !== 404) throw error
    }
  }
  return startWait('create', () => Meteor.callAsync(createAnonymous, opts), { onStalled })
}

/**
 * A guest for a visitor with no account, signed in here. Every step has a limit (start-wait.mjs): past it the connection
 * is made afresh once, and past that the call throws, or with onStalled tells it and goes on waiting.
 * `from`: the shared link they came by (guest-from.mjs), the page's own unless said; null for none.
 */
const createAnonymousUser = async ({ referralCode, creativeEditLink, onStalled, from = guestFrom(window.location) } = {}) => {
  const signInSettled = () => startWait('resume', settled, { onStalled })
  if (await signInSettled()) return undefined
  try {
    const signIn = (token) => startWait('login', () => login(token), { onStalled, recover: signedIn })
    // The server makes the guest and hands back a session token: a guest has no password.
    if (creativeEditLink) {
      // (a guest who joins by an edit link is admitted on this connection, so it is not made afresh for them)
      const { token } = await startWait('create', () => Meteor.callAsync('creativeSlates.createGuest', creativeEditLink), { onStalled, recover: null, limitMs: 30000 })
      await signIn(token)
    } else {
      await oneGuest({
        locks: window.navigator.locks,
        stored: () => { try { return Accounts._storedLoginToken() || null } catch { return null } }, // eslint-disable-line no-underscore-dangle
        // (this tab may have taken it over by itself meanwhile)
        adopt: async (token) => (Meteor.userId() ? undefined : signIn(token)),
        make: async () => signIn((await startGuest({ referralCode, onStalled, from })).token),
      })
    }
    forgetGuestKey()
    return undefined
  } catch (err) {
    console.error('error creating user', err)
    throw err
  }
}
export default createAnonymousUser
