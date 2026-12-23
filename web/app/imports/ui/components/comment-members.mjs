// Who the comment drawer offers after "@": the people on the page (the team's names, or for a
// visitor the slate's own people, its owner and who commented: orgUsersForGuest), never the person writing, never a guest account. Read
// synchronously from the client's users, so the drawer's tracker gives back the list itself (an async
// tracker only ever gave back a promise, and the mention list stayed empty).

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
