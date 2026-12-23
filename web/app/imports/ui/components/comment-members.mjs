// Who the comment drawer offers after "@": the people on the page (the team's names, or for a
// visitor the slate's own people, its owner and who commented: orgUsersForGuest), never the person writing, never a guest account. Read
// synchronously from the client's users, so the drawer's tracker gives back the list itself (an async
// tracker only ever gave back a promise, and the mention list stayed empty).

import { shownName } from '../../api/common/person-name.mjs'
import { shortName } from '../../api/common/short-name.mjs'

/** The mention list: [{ id, display }] for everyone but the writer and guest accounts, by name. */
export function mentionMembers(users, selfId) {
  return (users || [])
    .filter((u) => u && u._id && u._id !== selfId && u.isAnonymous !== true)
    .map((u) => ({ id: u._id, display: shortName(u) }))
    .sort((a, b) => a.display.localeCompare(b.display))
}

/** A visitor asks for the slate's people (orgUsersForGuest): no account, a guest account, or another team's. */
export function needsGuestNames(user, orgId, slateId) {
  if (!orgId || !slateId) return false
  return !user || user.isAnonymous === true || user.orgId !== orgId
}

// A mention as the input writes it (react-mentions' markup): @[display](id).
const MENTION = /@\[([^\]]*)\]\(([^)]*)\)/g

/** A comment's words as people read them: each mention as @name, its punctuation kept, spaces single. */
export function commentDisplayText(text) {
  return String(text ?? '').replace(MENTION, '@$1').replace(/\s+/g, ' ').trim()
}

/** The ids a comment names, once each. */
export function mentionedIds(text) {
  return [...new Set([...String(text ?? '').matchAll(MENTION)].map((m) => m[2]).filter(Boolean))]
}

// The most names the "@" list shows at once; typing more letters finds the rest.
const SHOWN = 20
// How long a mark stands before the list asks again: the slate may have been shared with them since.
const MARKED = 5000

/**
 * The "@" list's search, as react-mentions asks it: data(query, callback). It shows the names that match once it knows which
 * of them cannot read its comments (cannot: true), so they are marked before anyone is picked. ask(ids) → the ids that cannot;
 * when it fails the names come unmarked, and posting says who was not told. A mark goes once the slate is shared with them.
 */
export function mentionSearch(ask, now = Date.now) {
  const known = new Map() // id → until when they are marked as unable to read its comments (0: they can)
  return (members) => (query, callback) => {
    const wanted = String(query ?? '').toLowerCase()
    const found = members.filter((one) => one.display.toLowerCase().includes(wanted)).slice(0, SHOWN)
    const show = () => callback(found.map((one) => ({ ...one, cannot: known.get(one.id) > 0 })))
    const open = found.map((one) => one.id).filter((id) => !known.has(id) || (known.get(id) && known.get(id) <= now()))
    if (!open.length) { show(); return }
    ask(open).then((cannot) => { for (const id of open) known.set(id, cannot.includes(id) ? now() + MARKED : 0) }).catch(() => {}).finally(show)
  }
}

/** What the writer reads when people they named were not told. ids: whom; names as the page has them, else as the comment does. */
export function notToldWords(ids, text, users) {
  const written = new Map([...String(text ?? '').matchAll(MENTION)].map((m) => [m[2], m[1]]))
  const names = ids.map((id) => {
    const user = (users || []).find((one) => one._id === id)
    return shownName(user) || written.get(id) || shortName(user)
  })
  const who = names.length < 2 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return `${who} can't see the comments on this slate, so they weren't told. Share the slate with them first.`
}
