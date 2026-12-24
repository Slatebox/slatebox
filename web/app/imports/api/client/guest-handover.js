// A guest who signs in to an account brings the slates they made as the guest (the rules:
// imports/api/common/guest-handover.mjs; the server: server/methods/guest-handover.js). The page
// keeps this browser's session token from before the sign-in, and hands it over right after it.
// The server brings slates over only when that token is a guest's, so the token of anyone else
// (a member signing in to another account) brings nothing.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import CONSTANTS from '../common/constants'
import { comingOver } from './coming-over.mjs'
import { deviceSlates } from './offlineDevice'
import { isMember } from '../common/account-kind.mjs'
import { handedOverText } from '../common/guest-handover.mjs'

/** Before a sign-in: this browser's session token, unless a member is signed in here. */
export function sessionToHandOver() {
  if (isMember(Meteor.user())) return null
  // eslint-disable-next-line no-underscore-dangle
  try { return Accounts._storedLoginToken() || null } catch { return null }
}

/** After the sign-in: bring the guest's slates. Answers the words to show, or null. Never throws. */
export async function handOverGuest(token) {
  if (!token) return null
  const over = comingOver() // (a page that asks for their slate meanwhile asks again after it)
  try {
    const result = await Meteor.callAsync(CONSTANTS.methods.users.handOverGuest, token)
    // The guest's changes on this device that wait to be saved go along (offline-slates.mjs), to their own slates and to
    // others'. The server says whose token it was, and only for a guest's: a sign-in with Google comes back to a new page.
    if (result?.from) await deviceSlates.handOver(result.from, Meteor.userId()).catch(() => {})
    return handedOverText(result?.moved)
  } catch {
    return null
  } finally {
    over()
  }
}
