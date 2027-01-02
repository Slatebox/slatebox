// What this browser forgets at a Sign out, a class card's change and the end of a session: the few names that clearing needs,
// and the clearing itself. Every page loads it (client/signOut.js), so it holds only these short lists. The full list of what
// the app keeps here, with whose it is and when it goes, is browser-storage.mjs, which no page loads:
// scripts/browser-storage.test.mjs checks that these lists are exactly what that one says.

import { allWhoLeft, leftHere } from './left-here.mjs'

const name = (key, store) => Object.freeze({ key, store, prefix: /[:._-]$/.test(key) })
/** The conversations with Slatebox kept in this browser (localStorage), one per person and slate. */
export const CONVERSATION_PREFIXES = Object.freeze(['slatebox:native-chat:', 'slatebox-workshop-studio:', 'slatebox-map-studio:'])
/** A person's workshop drafts from before (sessionStorage): prefix + userId. */
export const DRAFT_PREFIXES = Object.freeze(['slatebox.workshop.v1.', 'slatebox.map.v1.', 'slatebox.map.import.v1.', 'slatebox.release.v1.'])
/** The words of a note whose text field is still open (typed-words.mjs), one per person, slate, page and note: prefix + userId + ':' … */
export const TYPED_PREFIX = 'slatebox:typed:'
/** A learner's placements in a quiz until the server has them (learn/own-placements.mjs), one per person, slate and board: prefix + userId + ':' … */
export const ANSWERS_PREFIX = 'slatebox:answers:'
/** How long an answer waits here. */
export const ANSWERS_KEPT_MS = 7 * 24 * 60 * 60 * 1000
/** The change that waits for Keep in this tab, one per person, slate and panel (sessionStorage): prefix + userId + ':' … */
export const WAITS_PREFIX = 'slatebox:waits:'
// Words with no person in their name, which go at every Sign out (forgetWordsHere): this browser's own.
export const DEVICE_WORDS = Object.freeze([
  name('slatebox:class-account', 'local'), name('slatebox-agent-sign-in', 'local'), name('slatebox:ask-draft', 'local'), name('sb.signInWords', 'local'), name(WAITS_PREFIX, 'session'), name('slatebox.startTalk.', 'local'),
  name('sb.startWords', 'session'), name('slatebox.keptAnswers', 'session'), name('slatebox:offered', 'session'), name('slatebox.deletingTeam', 'session'), name('sb-slate-trail', 'session'), name('sb-slate-trail-links', 'session'),
])
// What goes at any end of a session, the server's too, and no function of its own clears.
export const SESSION_END = Object.freeze([name('slatebox:class-account', 'local'), name('slatebox-agent-sign-in', 'local'), name('sb.signInWords', 'local'), name('slatebox:last-view', 'local')])

const keysOf = (storage) => {
  const keys = []
  try { for (let i = 0; i < storage.length; i += 1) keys.push(storage.key(i)) } catch { return [] }
  return keys.filter((key) => typeof key === 'string')
}
const read = (storage, key) => { try { return storage?.getItem(key) ?? null } catch { return null } }
const remove = (storage, key) => { try { storage?.removeItem(key) } catch { /* storage is blocked */ } }
const ownConversation = (userId) => (key) => CONVERSATION_PREFIXES.some((prefix) => key.startsWith(`${prefix}${userId}:`))
const said = (value) => { try { const rows = JSON.parse(value); return Array.isArray(rows) ? rows.length > 0 : Boolean(value) } catch { return Boolean(value) } }

// Whose words were cleared since this page was opened: a sign-out takes a few seconds, and a panel still open must not write them again.
const cleared = new Set()
/** They are here again on this page: their words are kept again. */
export const wordsBack = (userId) => { if (!leftHere(userId)) cleared.delete(userId) }
/** Whether this person's words may be written here now: somebody is signed in, and did not sign out, in this tab or another. */
export const mayKeepWords = (userId) => Boolean(userId) && !cleared.has(userId) && !leftHere(userId)

const guests = new Set()
/** This id is a guest's: what they said goes along to the account they get on this page. */
export const noteGuest = (userId) => { guests.add(userId) }
/** Whose a conversation is, held by the panel that shows it. */
export const ownerOf = (userId) => ({ id: userId ?? null })
/** The id a panel keeps its conversation under now, or null: never under nobody's, nor under that of whoever is here next. */
export function wordsBelong(whose, here) {
  if (!mayKeepWords(here)) return null
  if (whose.id && whose.id !== here && !(guests.has(whose.id) && mayKeepWords(whose.id))) return null
  whose.id = here
  return here
}

/** Whether this browser keeps any conversation with Slatebox for this person (for the sign-out window's line). */
export function hasConversations(local, userId) {
  if (!local || !userId) return false
  return keysOf(local).some((key) => ownConversation(userId)(key) && said(read(local, key)))
}

/** Whether answers of this person's to a quiz wait here for the server (own-placements.mjs). */
export const hasAnswers = (local, userId, now = Date.now()) => Boolean(userId) && keysOf(local).some((key) => {
  if (!key.startsWith(`${ANSWERS_PREFIX}${userId}:`)) return false
  try { return now - JSON.parse(read(local, key)).at < ANSWERS_KEPT_MS } catch { return false }
})

/** Conversations an earlier release kept under nobody's name, as the page of somebody who signed out was drawn once more. → the names gone */
export function forgetNobodysWords(local) {
  const gone = keysOf(local).filter((key) => ownConversation('null')(key) || ownConversation('undefined')(key))
  gone.forEach((key) => remove(local, key))
  return gone
}

/** Who signed out here in another tab, or while this one slept, leaves nothing in this tab either (not the person who is signed in now). */
export function forgetWhoLeft({ local = null, session = null } = {}) {
  const here = read(local, 'Meteor.userId')
  for (const userId of allWhoLeft()) if (userId !== here) forgetWordsHere({ local, session, userId })
}

/**
 * This person's words go from this browser: their conversations with Slatebox on every slate and their old workshop
 * drafts. `everyone`: also the words kept here with no person in their name (the start page's talk, the agent sign-in's
 * answer, the trail of linked slates, course answers kept for a moment): at their own Sign out and a class card's
 * change, not when their account is gone (that is asked later, maybe with someone else at this browser). → the names gone.
 */
export function forgetWordsHere({ local = null, session = null, userId = null, everyone = false } = {}) {
  const gone = []
  const drop = (storage, key) => { remove(storage, key); gone.push(key) }
  if (userId) {
    cleared.add(userId)
    for (const key of keysOf(local)) if (ownConversation(userId)(key)) drop(local, key)
    for (const key of keysOf(session)) if (key.startsWith(`${WAITS_PREFIX}${userId}:`)) drop(session, key)
    for (const key of keysOf(local)) if (key.startsWith(`${TYPED_PREFIX}${userId}:`) || key.startsWith(`${ANSWERS_PREFIX}${userId}:`)) drop(local, key)
    for (const prefix of DRAFT_PREFIXES) if (read(session, prefix + userId) !== null) drop(session, prefix + userId)
  }
  if (everyone) {
    gone.push(...forgetNobodysWords(local))
    for (const entry of DEVICE_WORDS) {
      const storage = entry.store === 'local' ? local : entry.store === 'session' ? session : null
      for (const key of keysOf(storage)) if (entry.prefix ? key.startsWith(entry.key) : key === entry.key) drop(storage, key)
    }
  }
  return gone
}

/** Any end of a session, the server's too (Accounts.onLogout): what the list says goes then and no function of its own clears. → the names gone */
export function forgetAtSessionEnd({ local = null, session = null } = {}) {
  const gone = []
  for (const entry of SESSION_END) {
    const storage = entry.store === 'local' ? local : entry.store === 'session' ? session : null
    for (const key of keysOf(storage)) if (entry.prefix ? key.startsWith(entry.key) : key === entry.key) { remove(storage, key); gone.push(key) }
  }
  return gone
}

export const CONVERSATIONS_GO = 'Your conversations with Slatebox on this computer are removed.'
// Said beforehand, quietly, where the history is (Ask Slatebox), so that its going at Sign out surprises nobody: the
// sign-out window adds CONVERSATIONS_GO only when it opens anyway (changes not saved yet), never a click of its own.
export const HISTORY_KEPT_HERE = 'Kept on this computer until you sign out.'
