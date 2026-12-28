// Whether a slate (or a project) may be opened to someone new: the one rule every sharing door asks before it
// opens a link or invites anyone (methods/slateAccess.js, slate-invite-api.mjs and so slates.issueInvite and
// invites.email, sharing/email-invites.mjs, projects/core.mjs). Taking access away never asks it.
//   1. last term's class is a read-only archive (projects/project-access.mjs): its slates open to nobody new
//      A slate that goes with a class its teacher ended neither, wherever it lies (sharing/ended-class.mjs)
//   2. a student account (Slatebox Classes) makes no links and invites nobody (imports/api/common/classroom.mjs)
//   3. on Slatebox Cloud, Slatebox emails an invitation only for an account with a confirmed address (an unconfirmed
//      one may be anyone's), as team invites (users.invite, teams/team-verify.mjs): invite by email
//      (sharing/email-invites.mjs) and a moved team's invitations (team-export/transfer.mjs). A link needs no
//      confirmation; a self-hosted server's own rules decide its mail.
// Pure: the caller reads the account and works out whether the slate is archived.
import { classroomRefusal } from '../../imports/api/common/classroom.mjs'
import { ENDED_CLASS_SHARING } from './ended-class.mjs'
import { UNVERIFIED_REFUSALS } from '../../imports/ui/components/teams/team-verify.mjs'

export const ARCHIVE_SHARING = 'This slate is in a class from a past term and is read-only. Copy it forward from Classes to share it.'

/**
 * → { status, code, message } why this may not be shared, or null.
 *   user       the account asking (with its classroom field)
 *   board      the slate, when there is one (its projectId says whether it can be archived)
 *   inArchive  whether that slate sits in last term's class
 *   endedClass whether that slate goes with a class its teacher ended (sharing/ended-class.mjs)
 *   kind       what opening it is, as classroom.mjs names it: 'publicLink' (a link anyone with it opens),
 *              'publish' (public to everyone) or 'outsideInvite' (a person, a team or an email address)
 */
/**
 *   emailed    whether Slatebox sends an email for it (invite by email), with cloud: whether this is Slatebox Cloud
 */
export function sharingRefusal({ user, board = null, inArchive = false, endedClass = false, kind, emailed = false, cloud = false }) {
  if (endedClass) return { status: 409, code: 'class_ended', message: ENDED_CLASS_SHARING }
  if (inArchive && board?.projectId) return { status: 409, code: 'read_only', message: ARCHIVE_SHARING }
  const classroom = classroomRefusal(user, kind)
  if (classroom) return { status: 403, code: 'classroom_blocked', message: classroom }
  if (emailed) return emailInviteRefusal({ user, cloud })
  return null
}

/** Whether the account has a confirmed email address. */
export const hasVerifiedEmail = (user) => Array.isArray(user?.emails) && user.emails.some((email) => email?.verified === true)

/** → { status: 403, code: 'unverified', message } when Slatebox Cloud may not email an invitation for this account, or null. */
export function emailInviteRefusal({ user, cloud = false }) {
  if (!cloud || hasVerifiedEmail(user)) return null
  return { status: 403, code: 'unverified', message: UNVERIFIED_REFUSALS.invite }
}
