/* eslint-disable no-underscore-dangle */
// Slates shared with a person by name whose link is on too: Team slates lists them, as it does without the link
// (imports/api/common/slateFilter.js, actions/slate-list.mjs). A link has rules of its own (a password, an end date, no
// access), so a name alone never lists one: only a slate this person can open at its own address now, asked at the one door
// for that (common/slate-open-role.mjs). Runs without Meteor.
import { openSlateRole } from '../common/slate-open-role.mjs'

/** What the rule asks of a slate, never its notes. */
const FIELDS = { shareId: 1, userId: 1, orgId: 1, projectId: 1, 'options.isPublic': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1, 'options.learn.compiled': 1 }

/**
 * slates: raw collection. stores: openSlateRole's (methods/slates.js slateOpenStores).
 * → (user, slateIds, { inPage }) → Map of the link slates among slateIds this person opens now → as what (READ, COMMENT, EDIT)
 */
export function createNamedOnLinks({ slates, stores }) {
  return async function namedOnLinks(user, slateIds, { inPage = false } = {}) {
    const open = new Map()
    if (!user?._id || !user.orgId || !slateIds?.length) return open
    const found = await slates.find(
      { _id: { $in: slateIds }, orgId: user.orgId, userId: { $ne: user._id }, 'options.isUnlisted': true },
      { projection: FIELDS },
    ).toArray()
    await Promise.all(found.map(async (slate) => {
      const opened = await openSlateRole({ ...stores, findSlate: async () => slate }, slate.shareId || slate._id, user, { inPage }).catch(() => null)
      if (opened?.accessLevel) open.set(slate._id, opened.accessLevel)
    }))
    return open
  }
}
