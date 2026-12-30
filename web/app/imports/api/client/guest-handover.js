// A guest who signs in to an account brings the slates they made as the guest (the rules:
// imports/api/common/guest-handover.mjs; the server: server/methods/guest-handover.js). The page
// keeps this browser's session token from before the sign-in, and hands it over right after it.
// The server brings slates over only when that token is a guest's, so the token of anyone else
// (a member signing in to another account) brings nothing.
// A page can be reloaded or closed at any moment of this, so what is owed is written down as the account takes over from
// the guest, and every later page of that account asks again until it is done (common/guest-owed.mjs).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { Tracker } from 'meteor/tracker'
import CONSTANTS from '../common/constants'
import { comingOver } from './coming-over.mjs'
import { deviceSlates, deviceUserId } from './offlineDevice'
import { isMember } from '../common/account-kind.mjs'
import { handedOverText } from '../common/guest-handover-words.mjs'
import { owe, owedTo, settleOwed, tidyOwed } from '../common/guest-owed.mjs'
import { isSocialService, startedSession } from '../common/social-signin-page.mjs'

const kept = (name) => { try { return window[name] } catch { return null } }
/** The guests' sessions the account signed in here is still owed the slates of (also before it has resumed: offline). */
export const owedTokens = () => owedTo(kept('localStorage'), deviceUserId()).map(({ token }) => token)
tidyOwed(kept('localStorage'))

// the session a sign-in on this page said it brings along (one with a provider keeps it in the tab: it comes back to a new page)
let bringing = null

/** Before a sign-in: this browser's session token, unless a member is signed in here. */
export function sessionToHandOver() {
  bringing = null
  if (isMember(Meteor.user())) return null
  // eslint-disable-next-line no-underscore-dangle
  try { bringing = Accounts._storedLoginToken() || null; return bringing } catch { return null }
}

/** The guest signed in here, or null: also when nobody can say yet whether whoever is here is one. */
export function guestHere() {
  const user = Tracker.nonreactive(() => Meteor.user())
  return user?.isAnonymous === true ? user._id : null
}

// Meteor stores the account's session over the guest's, and only when the account has arrived runs the sign-in's hooks: a page
// left in between knew nothing of the guest. validateResult is asked right before that, with the guest's session still here
// (but the guest themselves already gone from the page's data: who was here is asked as the sign-in begins).
// Only a session known to be a guest's is written down, never a member's nor one nobody could say yet whose it is. It is for the
// account when this sign-in said it brings that very session; a school's launch leaves nothing on its devices.
const SCHOOL = new Set(['lti', 'slateboxClass'])
const callLoginMethod = Accounts.callLoginMethod
Accounts.callLoginMethod = function noted(options) {
  const here = guestHere()
  return callLoginMethod.call(this, { ...options,
    validateResult(result) {
      options?.validateResult?.(result)
      try {
        // eslint-disable-next-line no-underscore-dangle
        const token = Accounts._storedLoginToken(), from = Accounts._storedUserId()
        const brings = isSocialService(result?.type) ? startedSession(kept('sessionStorage')) : { token: bringing, guest: false }
        const guest = here === from || (brings.guest && brings.token === token)
        if (!token || !from || !guest || !result?.id || from === result.id || SCHOOL.has(result.type)) return
        owe(kept('localStorage'), { from, token, to: brings.token === token ? result.id : null })
      } catch { /* Storage is blocked: this page brings them, or none does. */ }
    },
    userCallback(error, ...more) {
      // a sign-in that failed brings nobody (a session taken up again after a lost connection is none)
      if (error && !options?.methodArguments?.[0]?.resume) bringing = null
      return options?.userCallback?.(error, ...more)
    } })
}

// One tab at a time: the others of this browser are signed in along with it. The page of the sign-in asks at once; a page that
// finds something owed waits for one that is at it, 10 seconds at most (a tab can sleep).
const LOCK = 'slatebox:guest-handover'
async function inTurn(run) {
  const locks = globalThis.navigator?.locks
  if (!locks) return run()
  let began = false
  try { return await locks.request(LOCK, { signal: AbortSignal.timeout(10000) }, () => { began = true; return run() }) } catch (error) {
    if (began) throw error
    return run()
  }
}
function atOnce(run) {
  const answer = run()
  globalThis.navigator?.locks?.request(LOCK, () => answer.catch(() => {})).catch(() => {})
  return answer
}

async function bring(token, owed) {
  const storage = kept('localStorage'), member = Meteor.userId()
  const entry = owedTo(storage, member).find((one) => one.token === token)
  if (owed && !entry) return null // another tab was first, or somebody else is signed in now
  const result = await Meteor.callAsync(CONSTANTS.methods.users.handOverGuest, token, ...(entry ? [entry.from] : []))
  // The guest's changes on this device that wait to be saved go along (offline-slates.mjs), to their own slates and to
  // others'. The server says whose token it was, and only for a guest's: a sign-in with Google comes back to a new page.
  const along = !result?.from || await deviceSlates.handOver(result.from, member).then(() => true, () => false)
  if (along && result?.reason !== 'not-member') settleOwed(storage, token)
  return handedOverText(result?.moved)
}

const onTheWay = new Map()
/**
 * After the sign-in: bring the guest's slates. Answers the words to show, or null. Never throws.
 * owed: a later page asks, for what an earlier one did not finish.
 */
export function handOverGuest(token, { owed = false } = {}) {
  if (!token) return Promise.resolve(null)
  if (onTheWay.has(token)) return onTheWay.get(token)
  const over = comingOver() // (a page that asks for their slate meanwhile asks again after it)
  const answer = (owed ? inTurn : atOnce)(() => bring(token, owed)).catch(() => null)
    .finally(() => { onTheWay.delete(token); over() })
  onTheWay.set(token, answer)
  return answer
}
/** Everything the account signed in here is still owed. Answers the words to show, or null. Never throws. */
export const bringOwed = () => Promise.all(owedTokens().map((token) => handOverGuest(token, { owed: true }))).then((said) => said.find(Boolean) ?? null)
