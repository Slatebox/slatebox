/* eslint-disable no-underscore-dangle */
// The name under a slate's card in a list (My slates, a project, shared): the slate's owner, never
// the person looking. A shared project lists other people's slates, so each card is named after
// slate.userId, looked up on the server. Another person's name follows the library's author rule
// (server/library/meteor.js): their profile name only, never their email address; a guest account
// is 'Guest' and a registered account without a name is UNNAMED_AUTHOR. Only the viewer's own
// slates may fall back to the start of their own email address, as their own cards always did.
// In a list, someone in the slate's team reads a teammate without a name by the first part of their address, as on every
// slate of that team (outside-names.mjs): "A Slatebox user" would say less than the slate itself. Never a student account's.
// No Meteor here: the method passes the users lookup in.
import { UNNAMED_AUTHOR } from '../../imports/api/common/library-model.mjs'
import { namePart, shownName } from '../../imports/api/common/person-name.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { MEMBERSHIP_FIELDS, isMemberOf } from '../teams/memberships.mjs'
import { seesTeamList } from './slate-people.mjs'

export const GUEST_AUTHOR = 'Guest'

// What a lookup reads of each owner: enough for a name, nothing else.
export const AUTHOR_FIELDS = Object.freeze({ _id: 1, isAnonymous: 1, 'profile.firstName': 1, 'profile.lastName': 1, emails: 1, 'classroom.student': 1, ...MEMBERSHIP_FIELDS })

/** The name shown for a slate's owner to the viewer (viewerId), by the rule above. */
export function authorNameOf(user, viewerId = null) {
  if (!user || user.isAnonymous === true) return GUEST_AUTHOR
  const name = shownName(user)
  if (name) return name
  if (viewerId && user._id === viewerId) return String(user.emails?.[0]?.address || '').trim().split('@')[0] || UNNAMED_AUTHOR
  return UNNAMED_AUTHOR
}

/** The owner's name for the viewer (their account) under the card of slate: a teammate without a name as their team reads them. */
function listedAuthor(owner, slate, viewer, viewerId) {
  const name = authorNameOf(owner, viewerId)
  if (name !== UNNAMED_AUTHOR || isStudentAccount(owner) || !seesTeamList(viewer, slate.orgId) || !isMemberOf(owner, slate.orgId)) return name
  return namePart(String(owner.emails?.[0]?.address || '').split('@')[0]) || name
}

/**
 * Each slate with authorName, its owner's name for the viewer. viewer: the account looking, whole. findUsers(ids, fields) returns the
 * users among ids (one lookup for the whole page). A slate whose owner is gone reads UNNAMED_AUTHOR.
 */
export async function withAuthorNames(slates, { viewerId = null, viewer = null, findUsers }) {
  const list = Array.isArray(slates) ? slates : []
  const ids = [...new Set(list.map((s) => s?.userId).filter((id) => typeof id === 'string' && id))]
  const users = ids.length ? await findUsers(ids, AUTHOR_FIELDS) : []
  const byId = new Map((users || []).map((u) => [u._id, u]))
  return list.map((slate) => {
    if (!slate || typeof slate !== 'object') return slate
    const owner = byId.get(slate.userId)
    return { ...slate, authorName: owner ? listedAuthor(owner, slate, viewer, viewerId) : UNNAMED_AUTHOR }
  })
}
