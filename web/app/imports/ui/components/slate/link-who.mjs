// Who can open a slate's link, in one plain sentence beside Copy link: what the link's role lets them do, and what its
// password or end date asks first. A published course's slate is only ever read through its link (slate-role.mjs
// courseSlateCap). It stays in sight while the link safety settings are folded.
const MAY = { READ: 'open', COMMENT: 'open and comment on', EDIT: 'open and change' }

const day = (when) => new Date(when).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
export const linkEnded = (guard, now = Date.now()) => Boolean(guard?.expiresAt && new Date(guard.expiresAt).getTime() <= now)

/** A published course's own slate, not a copy someone made of it. */
export const isCourseSlate = (slate) => slate?.options?.learn?.compiled === true

/** Who a link with a password or an end date never stops, besides its owner (common/slate-open-role.mjs). '' when nobody. */
export const neverStopped = ({ team = false, project = false } = {}) =>
  [team && 'your team’s admins', project && 'this project’s members'].filter(Boolean).join(' and ')
const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1)
/** The same people, while the link still works: an admin needs the link itself, a project's members do not. */
export const protectedNote = ({ team = false, project = false } = {}) => {
  const who = [team && 'your team’s admins can still open it with the link', project && 'this project’s members can always open it'].filter(Boolean).join(', and ')
  return who && `${upper(who)}.`
}

export function whoOpens({ type = 'unlisted', permission = 'READ', guard = null, course = false, team = false, project = false } = {}, now = Date.now()) {
  if (linkEnded(guard, now)) {
    const still = neverStopped({ team, project })
    return `This link has ended.${still ? ` ${upper(still)} can still open it.` : ''} To open it to everyone who has it again, set a new date or remove the old one.`
  }
  const may = (!course && MAY[permission]) || MAY.READ
  const who = type === 'public' ? `This slate is public: anyone can ${may} it` : `Anyone with the link can ${may} this slate`
  return `${who}${guard?.password ? ', once they enter the password' : ''}.${guard?.expiresAt ? ` The link stops working after ${day(guard.expiresAt)}.` : ''}`
}
