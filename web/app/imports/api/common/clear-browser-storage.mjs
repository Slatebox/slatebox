// What this browser forgets at a Sign out, a class card's change and the end of a session: the few names that clearing needs,
// and the clearing itself. Every page loads it (client/signOut.js), so it holds only these short lists. The full list of what
// the app keeps here, with whose it is and when it goes, is browser-storage.mjs, which no page loads:
// scripts/browser-storage.test.mjs checks that these lists are exactly what that one says.

const name = (key, store) => Object.freeze({ key, store, prefix: /[:._-]$/.test(key) })
/** The conversations with Slatebox kept in this browser (localStorage), one per person and slate. */
export const CONVERSATION_PREFIXES = Object.freeze(['slatebox:native-chat:', 'slatebox-workshop-studio:', 'slatebox-map-studio:'])
/** A person's workshop drafts from before (sessionStorage): prefix + userId. */
export const DRAFT_PREFIXES = Object.freeze(['slatebox.workshop.v1.', 'slatebox.map.v1.', 'slatebox.map.import.v1.', 'slatebox.release.v1.'])
/** The change that waits for Keep in this tab, one per person, slate and panel (sessionStorage): prefix + userId + ':' … */
export const WAITS_PREFIX = 'slatebox:waits:'
// Words with no person in their name, which go at every Sign out (forgetWordsHere): this browser's own.
export const DEVICE_WORDS = Object.freeze([
  name('slatebox:class-account', 'local'), name('slatebox-agent-sign-in', 'local'), name('slatebox:ask-draft', 'local'), name(WAITS_PREFIX, 'session'), name('slatebox.startTalk.', 'local'),
  name('slatebox.keptAnswers', 'session'), name('slatebox.deletingTeam', 'session'), name('sb-slate-trail', 'session'), name('sb-slate-trail-links', 'session'),
])
// What goes at any end of a session, the server's too, and no function of its own clears.
export const SESSION_END = Object.freeze([name('slatebox:class-account', 'local'), name('slatebox-agent-sign-in', 'local')])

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
export const wordsCleared = (userId) => cleared.has(userId)

/** Whether this browser keeps any conversation with Slatebox for this person (for the sign-out window's line). */
export function hasConversations(local, userId) {
  if (!local || !userId) return false
  return keysOf(local).some((key) => ownConversation(userId)(key) && said(read(local, key)))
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
    for (const prefix of DRAFT_PREFIXES) if (read(session, prefix + userId) !== null) drop(session, prefix + userId)
  }
  if (everyone) {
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
