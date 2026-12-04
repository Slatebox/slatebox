// Whether a slate (or a project) may be opened to someone new: the one rule every sharing door asks before it
// opens a link or invites anyone (methods/slateAccess.js, slate-invite-api.mjs and so slates.issueInvite and
// invites.email, sharing/email-invites.mjs, projects/core.mjs). Taking access away never asks it.
//   1. last term's class is a read-only archive (projects/project-access.mjs): its slates open to nobody new
//   2. a student account (Slatebox Classes) makes no links and invites nobody (imports/api/common/classroom.mjs)
// Pure: the caller reads the account and works out whether the slate is archived.
import { classroomRefusal } from '../../imports/api/common/classroom.mjs'

export const ARCHIVE_SHARING = 'This slate is in a class from a past term and is read-only. Copy it forward from Classes to share it.'

/**
 * → { status, code, message } why this may not be shared, or null.
 *   user       the account asking (with its classroom field)
 *   board      the slate, when there is one (its projectId says whether it can be archived)
 *   inArchive  whether that slate sits in last term's class
 *   kind       what opening it is, as classroom.mjs names it: 'publicLink' (a link anyone with it opens),
 *              'publish' (public to everyone) or 'outsideInvite' (a person, a team or an email address)
 */
export function sharingRefusal({ user, board = null, inArchive = false, kind }) {
  if (inArchive && board?.projectId) return { status: 409, code: 'read_only', message: ARCHIVE_SHARING }
  const classroom = classroomRefusal(user, kind)
  if (classroom) return { status: 403, code: 'classroom_blocked', message: classroom }
  return null
}
