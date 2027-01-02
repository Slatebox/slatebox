/* eslint-disable no-underscore-dangle */
import { Meteor } from 'meteor/meteor'
import AuthManager from './AuthManager'
import CONSTANTS from './constants'
import { SlateAccess } from './models'
import { courseSlatesClause } from './course-slates.mjs'
import { askedBothWays } from './search-fold.mjs'

// opts.orgId: the team a 'team' list is of, as the caller read it: the list, the right in it and what is left out are of one team.
async function slateFilter(opts) {
  const queryable = []
  const userId = Meteor.userId()
  const orgId = opts.type === 'team' ? opts.orgId ?? null : null
  switch (opts.type) {
    case 'team':
    case 'mine': {
      if (opts.private) {
        queryable.push({
          $or: [{ 'options.isPrivate': true }, { 'options.isUnlisted': true }],
        })
      }
      if (opts.type === 'team' && orgId) {
        const isAdmin = await AuthManager.userHasClaim(userId, [
          CONSTANTS.claims.admin._id,
        ], undefined, { inTeam: orgId })
        const grants = await SlateAccess.find({
          userId,
          type: 'private',
          orgId,
          endedAt: null,
          slateAccessPermissionId: { $ne: CONSTANTS.slateAccessPermissions.none.id },
        }, { fields: { slateId: 1 } }).fetchAsync()
        // opts.adminExclusion: what a team admin's right leaves out (server/roster/staff-reach.mjs teamListExclusion); the
        // slates shared with them by name show all the same
        const named = { 'options.isPrivate': true, _id: { $in: grants.map(grant => grant.slateId) } }
        // and those of them whose link is on too, as far as the server says this person opens them now
        // (server/sharing/named-on-links.mjs, handed in as opts.namedOnLinks)
        const linked = opts.namedOnLinks ? await opts.namedOnLinks(grants.map(grant => grant.slateId)) : []
        const visibility = [
          { 'options.isPublic': true },
          ...(linked.length ? [{ 'options.isUnlisted': true, _id: { $in: linked } }] : []),
          isAdmin ? { 'options.isPrivate': true, ...(opts.adminExclusion || {}) } : named,
          ...(isAdmin && opts.adminExclusion ? [named] : []),
        ]
        queryable.push({ orgId, userId: { $ne: userId }, $or: visibility })
      } else {
        queryable.push({ userId })
        // My slates: course slates kept out (hide) or listed alone (only), when the page asks (course-slates.mjs)
        const courses = opts.type === 'mine' ? courseSlatesClause(opts.courseSlates) : null
        if (courses) queryable.push(courses)
      }
      break
    }
    // A project's page: the slates in the projects the caller resolved and may open (projectIds,
    // checked by getSlatesForUser against the person's role), whoever owns them.
    case 'project': {
      // apartFrom: the owners this person is kept apart from (server/blocks), whose slates open for neither of them
      queryable.push({ projectId: { $in: Array.isArray(opts.projectIds) ? opts.projectIds : [] }, ...(opts.apartFrom?.size && { userId: { $nin: [...opts.apartFrom] } }) })
      if (opts.private) {
        queryable.push({
          $or: [{ 'options.isPrivate': true }, { 'options.isUnlisted': true }],
        })
      }
      break
    }
    // Only the kinds above are lists: anything else is an empty one, whatever is searched for.
    default: {
      return []
    }
  }

  if (opts.filterString) {
    if (opts.useFullText) {
      queryable.push({ $text: { $search: askedBothWays(opts.filterString) } })
    } else {
      const re = { $regex: opts.filterString, $options: 'gi' }
      queryable.push({
        $or: [
          { 'options.nameSearch': re },
          { 'options.descriptionSearch': re },
          { 'options.textSearch': re },
        ],
      })
    }
  }

  return queryable
}

export default slateFilter
