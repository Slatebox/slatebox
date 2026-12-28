// The one answer to "may this person open this slate, and as what": the canvas's read
// (slates.open, getSlatesForUser) and the collaboration relay's room token (collaborators.init)
// both ask here, so the relay never lets in anyone the canvas would turn away.
//
// key is what the address names: a slate's share id, its url name, or an invitation's access key
// (whose type must match the slate's visibility). stores:
//   findSlate(query) -> slate | null, findGrant(query) -> grant | null,
//   listGrants(query) -> grants (slateId, type, userId, accessKey, slateAccessPermissionId),
//   slateAdmin(user, slate) -> the team admin's right on this slate, as resolveSlateRole takes it (roster/staff-reach.mjs:
//   a school student's slate only for present staff on their roster),
//   projectRoleOf(slate, user, { projectKey, inPage }) -> the person's role in the slate's project (drive),
//   or null (server/projects/access-meteor.js); optional.
// options.projectKey: a drive link's key the address carried (/canvas/<id>?p=<key>): it opens every
// slate of that drive at the link's role. options.inPage: a person asks from a page, so the link they came by before counts
// too (projects/arrivals.mjs); a door that does not say so gets the answer without it.
//   inArchive(slate) -> whether the slate sits in a read-only archive (last term's class); optional: it opens READ then
//   isLinkUnlocked(grant, user) -> whether this person entered a protected link's password
//   (server/link-protection/core.mjs); optional: without it a password link lets nobody in.
//   apart(a, b) -> whether two people are kept apart (server/blocks); optional: then neither opens the other's slates
// A link with a password or an end date (server/link-protection/guard.mjs) gives its role only while it is
// open for this person; at its gate the person is turned away (null) with nothing of the slate.
// Returns { found: false } when nothing has that key (a new slate's address), null when the
// person may not open it, and { slate, accessLevel, invitation, linkEnd } when they may. linkEnd:
// the first end date still to come on the slate's protected links (ms), or null: the relay's room
// token ends no later (collaborator-details.mjs), so a link that ends closes the live room too.
import { ownName, ownNameQuery, resolveSlateRole, slateVisibility } from '../methods/slate-role.mjs'
import { openGuardedRows } from '../link-protection/guard.mjs'
import { nextLinkEnd } from '../link-protection/live-recheck.mjs'

export async function openSlateRole({ findSlate, findGrant, listGrants, slateAdmin = async () => false, projectRoleOf = null, isLinkUnlocked = null, inArchive = null, apart = null, now = Date.now }, key, user, { projectKey = null, inPage = false } = {}) {
  if (typeof key !== 'string' || !key.length) return null
  let invitation
  let slate = await findSlate({ $or: [{ shareId: key }, { 'options.url_name': key }] })
  if (!slate) {
    const grant = await findGrant({ accessKey: key })
    if (!grant) return { found: false }
    slate = await findSlate({ _id: grant.slateId })
    if (!slate) return null
    // The invitation's kind must match how the slate is shared now.
    if ((grant.type === 'unlisted' && !slate.options?.isUnlisted) ||
        (grant.type === 'private' && !slate.options?.isPrivate) ||
        (grant.type === 'public' && !slate.options?.isPublic)) return null
    invitation = key
  }
  if (apart && user?._id && await apart(user._id, slate.userId)) return null
  const projectRole = projectRoleOf && slate.projectId
    ? await projectRoleOf(slate, user || null, { projectKey: typeof projectKey === 'string' ? projectKey : null, inPage }) : null
  if (!user && !slate.options?.isPublic && !slate.options?.isUnlisted && !projectRole) return null
  const isAdmin = user?._id ? await slateAdmin(user, slate) : false
  const listed = user?._id && slate.userId === user._id ? [] : await listGrants({ slateId: slate._id, type: slateVisibility(slate) })
  // and on a public slate the person's own name (methods/slate-role.mjs ownNameQuery)
  const own = ownNameQuery(slate, user)
  const named = own ? ownName(own, await listGrants(own)) : []
  const grants = await openGuardedRows([...listed, ...named], { user, now: now(), isUnlocked: isLinkUnlocked })
  let accessLevel = resolveSlateRole(slate, user, isAdmin, grants, invitation, projectRole)
  // A protected link that is closed to this person: whoever the slate's sharing names, a team admin
  // and the project's people still open it as they would by its own address.
  if (!accessLevel && invitation !== undefined && grants.some(row => row.accessKey === invitation && row.guard)) {
    accessLevel = resolveSlateRole(slate, user, isAdmin, grants.filter(row => row.userId), undefined, projectRole)
  }
  if (!accessLevel) return null
  // last term's class (a read-only archive): whoever opens it reads it, its owner included
  if (accessLevel !== 'READ' && inArchive && slate.projectId && await inArchive(slate)) accessLevel = 'READ'
  return { slate, accessLevel, invitation, linkEnd: nextLinkEnd(listed, now()) }
}
