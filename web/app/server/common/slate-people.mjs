// Which people a slate shows to someone outside its team (publications.js orgUsersForGuest, the "@" list of the comment
// drawer; methods/mention-recipients.mjs, whom a mention tells): those already named on this slate, its owner and
// whoever commented on it, never the team's list. In the team: its active members, but not a student account or a
// co-teacher (Slatebox Classes), who see no list of the teacher's team. No Meteor.
import { classmateName, isStudentAccount, seesTeamWide } from '../../imports/api/common/classroom.mjs'
import { shownName, shownProfile } from '../../imports/api/common/person-name.mjs'
import { isMemberOf } from '../teams/memberships.mjs'

/** What is read of the person asking. */
export const VIEWER_FIELDS = Object.freeze({ orgId: 1, isOrgOwner: 1, teams: 1, isAnonymous: 1, isDisabled: 1, classroom: 1 })
/** What is read of the people shown; only their names are sent. */
export const SHOWN_FIELDS = Object.freeze({ 'profile.firstName': 1, 'profile.lastName': 1, isAnonymous: 1, isDisabled: 1, classroom: 1 })

/** Whether this person may have the list of the team's people. */
export const seesTeamList = (user, orgId) => Boolean(user && user.isAnonymous !== true && user.isDisabled !== true &&
  !isStudentAccount(user) && isMemberOf(user, orgId) && seesTeamWide(user, orgId))

/** Whether a slate's team is this person's own: a member as above, or its owner (never a student account). slate: { userId, orgId } */
export const inSlateTeam = (user, slate) => seesTeamList(user, slate?.orgId) ||
  Boolean(user?._id && user._id === slate?.userId && !isStudentAccount(user))

/** A person as someone outside the team sees them, or null: a guest, a turned-off account and one without a name are not offered. */
export function outsidersView(user) {
  if (!user || user.isAnonymous === true || user.isDisabled === true || !shownName(user)) return null
  if (!isStudentAccount(user)) return { profile: shownProfile({ firstName: user.profile.firstName, lastName: user.profile.lastName }) }
  // a student: first name and last initial, as classmates see them
  const [firstName, ...initial] = classmateName(user.profile).split(' ')
  return { profile: { firstName, lastName: initial.join(' ') } }
}

/**
 * Publishes the slate's people to someone outside its team, kept up as comments come and go.
 *   sub                the publication's `this`
 *   ownerId            the slate's owner
 *   comments           a cursor of the comments this person is sent, with createdByUserId
 *   findUser(id)       → the account (SHOWN_FIELDS), or null
 */
export async function publishSlatePeople(sub, { ownerId, comments, findUser }) {
  const authorOf = new Map() // comment → who wrote it
  const shown = new Set()
  let running = null
  let again = false
  let stopped = false
  let handle = null
  const refresh = async () => {
    // the person's own row is theirs in full already: never narrowed here
    const wanted = new Set([ownerId, ...authorOf.values()].filter((id) => typeof id === 'string' && id && id !== sub.userId))
    for (const id of [...shown]) if (!wanted.has(id)) { shown.delete(id); sub.removed('users', id) }
    for (const id of wanted) {
      if (shown.has(id)) continue
      const view = outsidersView(await findUser(id)) // eslint-disable-line no-await-in-loop
      if (stopped) return
      if (view) { shown.add(id); sub.added('users', id, view) }
    }
  }
  // one at a time; a change while it runs is taken up right after
  const changed = () => {
    again = true
    if (!running) {
      running = (async () => {
        try {
          while (again && !stopped) { again = false; await refresh() } // eslint-disable-line no-await-in-loop
        } finally { running = null }
      })()
    }
    return running
  }
  let started = false
  const later = () => { if (started) changed().catch((error) => console.error('[slate people]', error?.message)) }
  sub.onStop(() => { stopped = true; handle?.stop() })
  handle = await comments.observeChangesAsync({
    added: (id, fields) => { authorOf.set(id, fields.createdByUserId); later() },
    removed: (id) => { authorOf.delete(id); later() },
  })
  if (stopped) { handle.stop(); return }
  started = true
  await changed()
  if (!stopped) sub.ready()
}
