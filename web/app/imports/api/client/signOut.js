// Sign out, and what follows any session's end, in the browser (the rules: imports/api/common/sign-out.mjs).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { Tracker } from 'meteor/tracker'
import { useLocation, useNavigationType } from '../../ui/router'
import { cameBack, leavesHere, leftHere } from '../common/left-here.mjs'
import { askIfGone, deviceSlates, deviceUserId, endSession, forgetDevice, forgetNames, getOpenPage, ownNames, stopKeeping, sweepCopies } from './offlineDevice'
import { bringOwed, owedTokens } from './guest-handover'
import { forgetGuestsHere } from '../common/guest-owed.mjs'
import { forgetPlace } from '../common/signin-place.mjs'
import { forgetHeard } from '../common/heard-marks.mjs'
import { forgetForAnother } from '../common/start-top.mjs'
import { CONVERSATIONS_GO, forgetAtSessionEnd, forgetNobodysWords, forgetWhoLeft, forgetWordsHere, hasAnswers, hasConversations, noteGuest, wordsBack } from '../common/clear-browser-storage.mjs'
import { forgetDrafts } from '../../ui/components/comment-drafts.mjs'
import {
  afterLogout, clearSession, clearSignedOut, forgetMember, isSignedOut, markSignedOut, mayStartGuest, noAccountPath, noAccountTarget,
  rememberMember, signOutAndLeave, storedMember, SIGN_IN_PATH, TOGETHER_PATH,
} from '../common/sign-out.mjs'

const storage = () => { try { return window.localStorage } catch { return null } }
const tabStorage = () => { try { return window.sessionStorage } catch { return null } }
const leave = (path) => window.location.replace(path)

let leaving = false
let asking = false
let quiet = false
let staying = false
let memberId = null
// their two accounts are being put together: the server ends this session next (together.mjs)
let together = false
/** Whether this page is on its way to the sign-in page that says so: nothing loads it again meanwhile. */
export const leavesTogether = () => leaving && together

// Signing out deletes what this browser keeps, changes that are not saved yet too (docs/offline.md). So while there are
// any they are saved first, and when that does not work within a few seconds the person is asked.
const SAVE_LIMIT_MS = 3000
// (a browser whose storage never answers does not keep anyone signed in)
const LOOK_LIMIT_MS = 4000
// (the dialog's own code: a page of an earlier release may never get it)
const CODE_LIMIT_MS = 5000
const within = (ms, work, otherwise) => {
  let timer
  const late = new Promise(resolve => { timer = setTimeout(resolve, ms, otherwise) })
  return Promise.race([Promise.resolve().then(work).catch(() => otherwise), late]).finally(() => clearTimeout(timer))
}
const answersWait = () => hasAnswers(storage(), deviceUserId())
const unsavedHere = () => within(LOOK_LIMIT_MS, async () => Boolean(getOpenPage()?.changed() || answersWait() || (await deviceSlates.waitingFor(Meteor.userId())).length), false)

const ASK = 'You have changes that are not saved yet. Signing out deletes them from this browser.'
// (a guest's slates that did not come over yet: guest-owed.mjs)
const OWED = 'What you made as a guest is not in your account yet. Signing out now leaves it behind.'
async function askToLeave(message) {
  const dialog = await within(CODE_LIMIT_MS, () => Promise.all([import('../../ui/common/confirm'), import('../../ui/common/muiThemes')]), null)
  if (!dialog) {
    // (no connection, or another release, and the dialog's code was never loaded here)
    return window.confirm(message) // eslint-disable-line no-alert
  }
  const [{ default: confirmService }, { default: theme }] = dialog
  return await confirmService.show({ theme, title: 'Sign out?', message,
    // Staying leads: it is the filled (contained) button; Sign out is outlined, the quieter of the two.
    actionItems: [{ key: 'stay', label: 'Stay signed in', return: false, variant: 'contained' }, { key: 'signout', label: 'Sign out', return: true }] }) === true
}

// The conversations with Slatebox are kept only in this browser (no copy on the server): signing out removes them.
// Ask Slatebox says so beforehand (HISTORY_KEPT_HERE); the window adds it only when it opens anyway, never a click of
// its own (browser-storage.mjs).
export async function mayLeave() {
  const online = Meteor.status().connected && navigator.onLine !== false
  if (online && owedTokens().length) await within(SAVE_LIMIT_MS, bringOwed)
  let unsaved = await unsavedHere()
  if (unsaved && online) {
    await within(SAVE_LIMIT_MS, async () => (await import('./offlineCanvas')).sendAllKept())
    // (an answer to the quiz open here is on its way by itself)
    for (let i = 0; i < 20 && answersWait(); i += 1) await new Promise(resolve => { setTimeout(resolve, 100) }) // eslint-disable-line no-await-in-loop
    unsaved = await unsavedHere()
  }
  const why = [owedTokens().length && OWED, unsaved && ASK].filter(Boolean)
  // (the window opens anyway: it says the conversations go too)
  if (why.length && hasConversations(storage(), deviceUserId())) why.push(CONVERSATIONS_GO)
  return !why.length || askToLeave(why.join(' '))
}

// The account menu's Sign out (on wide screens and in the phone's sheet).
// When the person's team asks that signing out of Slatebox also signs them out at their identity
// provider, the browser goes there afterwards (it sends them back to the sign-in page).
export async function signOut() {
  if (leaving || asking) return undefined
  asking = true
  return mayLeave().finally(() => { asking = false }).then(go => (go && !leaving ? signOutNow() : undefined))
}

async function signOutNow() {
  leaving = true
  // who is signed out, read first: once Sign out stops the keeping, deviceUserId answers nobody (offlineDevice.js)
  const id = deviceUserId()
  // (before anything is cleared: their other tabs keep nothing after it, left-here.mjs)
  leavesHere(id)
  stopKeeping()
  forgetDrafts()
  forgetGuestsHere(storage(), id)
  try { forgetPlace(window.sessionStorage) } catch { /* storage is blocked */ }
  forgetHeard(() => window.sessionStorage)
  // (first, and with no server: the names are gone even when this page is closed before the rest)
  forgetNames()
  // their conversations with Slatebox and the other words kept in this browser (browser-storage.mjs)
  forgetWordsHere({ local: storage(), session: tabStorage(), userId: id, everyone: true })
  let provider = null
  // With no connection a method waits for one: the sign-out goes on here without the provider's.
  if (Meteor.status().connected) {
    const late = new Promise(resolve => { setTimeout(resolve, 4000) })
    try { provider = (await Promise.race([Meteor.callAsync('sso.signOutUrl'), late]))?.url || null } catch { /* sign out here only */ }
  }
  // The slates kept on this device for offline use go with the session.
  await forgetDevice()
  return signOutAndLeave({
    logout: () => new Promise((resolve, reject) => Meteor.logout(error => (error ? reject(error) : resolve()))),
    logoutHere: () => Accounts.makeClientLoggedOut(),
    storage: storage(),
    leave: (path) => leave(provider || path),
    // nobody to wait for: the session ends here at once, before the page can be closed
    ...(!Meteor.status().connected && { timeoutMs: 0 }),
  })
}

// A page that logs out on purpose and then goes on by itself (an invalid sign-in link, a guest who
// is signing in to an existing account).
export function logoutQuietly(callback) {
  quiet = true
  Meteor.logout((error) => { quiet = false; callback?.(error) })
}

/**
 * A page that signs this browser out of an account and goes on itself: what was kept of that account goes too,
 * except changes that wait to be saved, which stay for that same person (endSession). `forget`: someone else goes on at
 * this computer (a class's sign-in card): those go too, saved first or asked about as with Sign out; answers false when they
 * stay. Only theirs: what waits here for others is not this person's to clear. `asked`: the page asked mayLeave itself
 * just before (one question, not two). `keep`: comments not posted yet stay in this tab too, for that person (lti.jsx). */
export const signOutHere = async ({ forget = false, asked = false, keep = false } = {}) => {
  if (forget && !asked && !await mayLeave()) return false
  if (forget) forgetGuestsHere(storage(), deviceUserId())
  staying = true
  const id = deviceUserId()
  if (forget) leavesHere(id)
  if (!keep) forgetDrafts()
  if (forget) await within(LOOK_LIMIT_MS, () => deviceSlates.forgetPerson(id))
  forgetHeard(() => window.sessionStorage)
  // someone else goes on here: their words go too; a page that only signs this account out keeps them for that person
  if (forget) forgetWordsHere({ local: storage(), session: tabStorage(), userId: id, everyone: true })
  await loggedOut()
  return true
}
/**
 * "No, sign out" on a student's page (components/StillYouAsks.jsx): whoever is here now is somebody else. What waits to be saved is
 * saved first when that works within a few seconds; they are not asked about it, and nothing of that person stays here.
 */
export async function handOn() {
  if (Meteor.status().connected && await unsavedHere()) await within(SAVE_LIMIT_MS, async () => (await import('./offlineCanvas')).sendAllKept())
  await signOutHere({ forget: true, asked: true })
  leave(SIGN_IN_PATH)
}
const loggedOut = () => new Promise((resolve) => {
  // (when the server does not answer for it, this browser still lets go of the session, as Sign out does)
  Meteor.logout(async (error) => {
    try { if (error) await Accounts.makeClientLoggedOut() } finally { staying = false; resolve() }
  })
})

export const signedOutPath = () => noAccountPath(storage())
/** signedOutPath with a first visit's arrival tags (?ref=hn) carried to the start page. */
export const signedOutTarget = (search) => noAccountTarget(storage(), search)
export const signedOut = () => isSignedOut(storage())

// The first place this page load showed, for telling a fresh visit from Back.
let firstKey = null
const documentNavigation = () => {
  try { return window.performance?.getEntriesByType?.('navigation')?.[0]?.type } catch { return undefined }
}

// May a page that makes a guest by itself (the start page, a starter, Sign up) make one now?
export function useMayStartGuest() {
  const navigationType = useNavigationType()
  const { key } = useLocation()
  if (firstKey === null) firstKey = key
  return mayStartGuest({ storage: storage(), navigationType, firstEntry: key === firstKey, documentNavigation: documentNavigation() })
}

// Their own Sign out, in another tab: what this tab holds of theirs goes too. (The words with no name in this browser went there;
// by now they may be the next person's.)
function leftElsewhere(id) {
  if (!leftHere(id)) return
  forgetDrafts()
  forgetWordsHere({ local: storage(), session: tabStorage(), userId: id })
  forgetWordsHere({ session: tabStorage(), everyone: true })
}
const forgetLeft = () => { forgetNobodysWords(storage()); forgetWhoLeft({ local: storage(), session: tabStorage() }) }

Meteor.startup(() => {
  // (a tab that slept, or was closed and opened again, while its person signed out)
  forgetLeft()
  // at once, not when this tab next asks who it is
  window.addEventListener('storage', ({ key, newValue }) => { if (key === 'Meteor.loginToken' && !newValue) leftElsewhere(Meteor.userId()) })
  // Who is signed in here: a member is remembered, so that a session ending later is known to be theirs.
  Tracker.autorun(() => {
    const user = Meteor.user({ fields: { isAnonymous: 1, 'classroom.joining': 1 } })
    if (user) together = Boolean(user.classroom?.joining)
    if (!user || typeof user.isAnonymous !== 'boolean') return
    if (user.isAnonymous) { memberId = null; noteGuest(user._id); forgetMember(storage()) } else { forgetForAnother(storage(), tabStorage(), memberId || storedMember(storage()), user._id); memberId = user._id; rememberMember(storage(), user._id) }
  })
  Accounts.onLogin(() => clearSignedOut(storage()))
  // (a session taken up again is no sign that they are back: the sign-out in another tab may not be through)
  Accounts.onLogin((login) => { if (login?.type !== 'resume') cameBack(Meteor.userId()) })
  Accounts.onLogin(() => wordsBack(Meteor.userId()))
  // someone else than who was here: the names of that person's slates go (own-slate-names.mjs), and their copies
  Accounts.onLogin(() => ownNames.keepOnlyFor(Meteor.userId()))
  Accounts.onLogin(() => sweepCopies())
  Accounts.onLogout(() => {
    // whatever ended the session, and whoever goes on here: no name of its slates is painted again
    forgetNames()
    // and the marks of what Ask Slatebox said to them in this tab
    forgetHeard(() => window.sessionStorage)
    // nor a sign-in's answer kept here (browser-storage.mjs); a person's own words stay for them (their id is in the name)
    forgetAtSessionEnd({ local: storage(), session: tabStorage() })
    const id = Meteor.userId()
    // (a session that only expired keeps its person's typed words)
    leftElsewhere(id)
    const next = afterLogout({
      leaving, quiet, staying,
      memberInPage: Boolean(id && id === memberId),
      memberStored: Boolean(id && id === storedMember(storage())),
      path: window.location.pathname,
    })
    memberId = null
    // (not our own Sign out: that one is `leaving`, and has forgotten everything already)
    // (and when that account is gone, deleted or being deleted, what waits here for it goes too: askIfGone)
    if (next.clear) { clearSession(storage()); endSession(); askIfGone(id) }
    if (next.mark) markSignedOut(storage())
    if (next.go) { leaving = true; leave(together && next.go === SIGN_IN_PATH ? TOGETHER_PATH : next.go) }
  })
  // A signed-out page the browser kept and brought back with Back: start again from the sign-in page.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) forgetLeft()
    if (event.persisted && isSignedOut(storage()) && !Meteor.userId() && !window.location.pathname.startsWith(SIGN_IN_PATH)) leave(SIGN_IN_PATH)
  })
})
