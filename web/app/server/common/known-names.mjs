/* eslint-disable no-underscore-dangle */
// Who on a slate, besides its team, this person already reads by the start of their email address: the people of its project
// (Share project lists them so, for whoever may share it) and, in the slate's team, whoever commented on it, where
// this person reads the comments (they say so). Their pointers and faces then carry the name this person knows instead of "Guest". Nobody is told more than
// those two lists tell them; a student account is told none. No Meteor: methods/collaborators.js has the collections.
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { projectCan } from '../../imports/api/common/project-roles.mjs'
import { shortName } from '../../imports/api/common/short-name.mjs'
import { inSlateTeam } from './slate-people.mjs'

/**
 *   projectRole(user, projectId)   → the person's own role in the slate's project, or null (projects/project-access.mjs roleFor)
 *   projectPeople(projectId)       → account ids: whose it is and those it is shared with by name
 *   readsComments(user, slate, byLink) → whether the slate's comments are theirs to read (common/slate-access.js canReadComments)
 *   commenters(slateId)            → account ids of those who commented
 *   nameless(ids)                  → the accounts among them with no name of their own ({ _id, isAnonymous, emails })
 */
export function createKnownNames({ projectRole, projectPeople, readsComments, commenters, nameless }) {
  /** slate: { _id, userId, orgId, projectId }; byLink: { projectKey, inPage }, what the page was opened with → accounts, as outside-names.mjs teamNamesByKey takes them. */
  return async function knownNames(user, slate, byLink = {}) {
    if (!user?._id || !slate?._id || user.isAnonymous === true || user.isDisabled === true || isStudentAccount(user)) return []
    const [listed, wrote] = await Promise.all([
      slate.projectId && projectCan(await projectRole(user, slate.projectId), 'share') ? projectPeople(slate.projectId) : [],
      inSlateTeam(user, slate) && await readsComments(user, slate, byLink) ? commenters(slate._id) : [],
    ])
    const ids = [...new Set([...listed, ...wrote])].filter((id) => typeof id === 'string' && id && id !== user._id)
    if (!ids.length) return []
    const full = new Set(listed)
    // (a comment shows the short form of a name, so its writer's pointer does too)
    return (await nameless(ids)).map((one) => (full.has(one._id) ? one : { ...one, knownAs: shortName(one) }))
  }
}
