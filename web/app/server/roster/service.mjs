/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax, no-continue */
// Slatebox Classes: rosters into teacher teams. All the logic is here, Meteor-free, on injected
// stores (raw MongoDB driver collections: findOne, find().toArray(), insertOne, updateOne,
// updateMany, deleteOne, deleteMany, countDocuments). The actions (server/actions/rosters.mjs)
// and the Meteor wiring (meteor.js) are thin. Tested in scripts/roster-*.test.mjs.
//
// stores:
//   users, organizations, permissions (team claims), projects, projectAccess, slates
//   connections   rosterConnections: one district link (source, districtId, status, sealed secrets)
//   identities    rosterIdentities: (source, districtId, externalId) → an account; never an email match
//   classes       rosterClasses: one class (section) and its people, as external ids, → its project
//   runs          rosterRuns: one row per sync: counts and error codes, never personal data
// io:
//   newId(), now(), audit(entry), membersChanged(orgId), endSessions(userId)
//   leftTeam(userId, orgId, { until })       a membership the roster gave ends: what leaving a team does to its projects (again, when
//                                 a stopped run repeats it). until: it may come back until then (LEFT_DAYS); so for endNamedAccess
//   membershipTurnedOff(orgId, userId)    before a membership goes off, and once more after: the team's single sign-on opens the account no more, for someone in
//                                 other teams too (teams/leave-traces.mjs endPausedSignOn)
//   madeFirstTeam(userId, orgId)  the teacher's own class made their first team: their connections made in no team act in it
//   membershipTurnedOn(userId)    once a membership is on: a team that had turned them off lets go of their sign-in, by the same rule
//   askedAgain(orgId)             memberships of the team ended just now: whoever has a slate open of a project shared with the whole team
//                                 is asked again. Once for everyone who left, never per person
//   adminAskedAgain(orgId)        an admin of the team is out of it, or its teacher is off the roster: its slates open anywhere are asked again
//   returned(userId, orgId)       the roster lists them in the team again: what it ended there comes back, while its time runs
//   forgetLeft(userId, orgId)     someone took them out by hand: nothing the roster ended there comes back
//   extendLeft(userId, orgIds, until), expireLeft()
//   keepPublished(userId)         before someone's place in a class or a team ends: the presentations they published stay up (methods/published-deck.mjs)
//   createAccount({ id, first, last, email, classroom }) → userId (an account made by the server under the _id `id`, or the one
//     that is there already)
//   adminClaim                    the claim id of a team admin
//   codeKey                       the HMAC key class codes and sign-in cards are stored under
//   seal(owner, text), open(owner, cipher)    the vault (metering/vault.mjs), or null when unavailable
//   readers: { oneroster(connection, secret) → { read({ since }) }, clever(connection, token) → { read() },
//              classlink(connection) → { read({ since }) }, csv(bytes) → { roster } }
//   readPhoto(principal, bytes) → { className, period, people }   (photo.mjs through the meter)
//   deleteAccount(userId, { marked }) → 'deleted' | 'kept' | 'gone' (student-removal.mjs), deleteProject(projectId)    the app's own deletes
//   removeAgain(userId)           once more for a deleted account: what came to stand under its id since (late-writes.mjs)
//   markTouchedBy([userId, …])    marks what the day's students touched, once for them all (student-marks.mjs)
//   handOverProject(projectId, { to, orgId, keepOwn })    a class's project given to its new teacher (projects/core.mjs handOver)
//   sendsMail()  whether this server sends mail, so a staff member can confirm their address by an emailed link
//   endRoomsOn([slateId, …])      the live rooms open on these slates end, whoever opened them (rooms/core.mjs)
//   log(line)    the server's log, for a sweep's delete that failed
//   origin()
import { AGE_BANDS, RosterError, RETENTION_DAYS, DAY_MS, ROSTER_LIMITS, SOURCES, SOURCE_LABELS, cleanName, classProjectName, initialOf, studentName, titleOf } from './model.mjs'
import { mapRoster } from './mapper.mjs'
import { createDepartedHolds, holderIdOf, overseesRow } from './departed.mjs'
import { createHeldSlates } from './held-slates.mjs'
import { createKeptCourse } from './kept-course.mjs'
import { createJoinAccounts } from './join-accounts.mjs'
import { NOT_WAITING, nameBefore, reconcile, usedByStaff, usedByStudent, waitsForAnswer } from './reconcile.mjs'
import { heldPlan, leftLately, stopOf, tooMany, withHeld } from './stop.mjs'
import { JOINING, JOINING_WORDS, createSameAfterAll } from './same-after-all.mjs'
import { createHold } from './hold.mjs'
import { createLateWrites } from './late-writes.mjs'
import { WENT_WITH_CLASS } from '../sharing/ended-class.mjs'
import { deletesAt, keepsDays, pastDue, rolloverDue, sweepDue, termCurrent, unsaid } from './retention.mjs'
import { CLASS_ACCOUNT_FIELDS, CONFIRM_ADDRESS, OWN_ACCOUNT_CARD, OWN_ACCOUNT_SIGN_IN, classAccount } from './class-account.mjs'
import { classLink, cardLink, hashOf, newClassCode, newSecret, normalizeCode, sameHash, showCode, validSecret } from './class-codes.mjs'
import { classBand, schoolKey, schoolsBand, treatedAsUnder13 } from './age-band.mjs'

/** Said to a teacher who adds students to a class they ended, or are ending. */
const ENDED_ADDS_NOBODY = 'This class has ended. Nobody can be added to it.'
/** New sign-in cards one student may have waiting to be said printed (classes.cardsPrinted), from all their classes. */
export const CARDS_WAITING_MAX = 12
/** What a student's row keeps about cards from prints that newer cards replaced (cardsDropped), newest last. */
const CARDS_DROPPED_MAX = 20
/** A student's card goes: so do the new ones waiting for them, and what was said about them. */
/** A row nobody has signed in with (reconcile.mjs usedByStudent), for a write. */
const NEVER_USED = { claimedAt: null, linkedAt: null }
/** What a page a student still has open says once their teacher has ended the class. */
export const CLASS_ENDED = 'Your teacher has ended this class.'
const CARDS_GONE = { cardHash: '', cardNext: '', cardsWaiting: '', cardsDropped: '' }
/** The row of a deleted student (tombstone) says nothing of who they were: these are empty, and those are gone. */
const NOBODY = { userId: null, first: '', last: '', email: null }
const NAMES_GONE = { ...CARDS_GONE, wasNamed: '', renamed: '', newAccountId: '' }
/** Sign-in cards made for a student and not yet said printed, oldest first (a row from before prints had ids keeps one, cardNext). */
export function waitingCards(identity) {
  const list = [...(identity?.cardsWaiting || [])]
  if (identity?.cardNext?.hash) list.push({ printId: null, classId: null, ...identity.cardNext })
  return list.sort((a, b) => new Date(a.at) - new Date(b.at))
}
const firstNameOf = (identity) => identity?.first || studentName(identity)
import { peopleFromText, cleanPeople } from './photo.mjs'
import { MAX_TEAMS, TEAM_LIMIT_MESSAGE, activeMemberships, memberSelector, joinUpdate, membershipDisabledUpdate, membershipsOf, ownerSelector } from '../teams/memberships.mjs'
import { educationActive } from '../../imports/api/education/entitlement.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { namePart, shownName } from '../../imports/api/common/person-name.mjs'
import { ownSignInProblem } from '../metering/key-box.mjs'
import { presentationsMadeFrom, presentationsSaid } from '../methods/presentations-made-from.mjs'

export const PAST_TERM_REFUSAL = 'This class is from a past term. Copy it forward to add students.'
export const PAST_TERM_JOIN_REFUSAL = 'This class is from a past term. Ask your teacher for this term\'s class code.'
export const PARTS_LEFT_WORDS = 'Part of this student\'s account could not be deleted just now. Press Delete again to finish.'
export const ACCOUNT_KEPT = 'This person has their own Slatebox account, and it is kept. Your roster decides which classes they are in.'
export const ATTESTATION_VERSION = '2026-12-03'
export const ATTESTATION_TEXT = 'My school has authorized using Slatebox for my class.'
export const NOT_SET_UP = Object.freeze({
  clever: 'Clever is not set up on this server yet. An admin adds it in Admin › AI control › Integration apps.',
  classlink: 'ClassLink is not set up on this server yet. An admin adds it in Admin › AI control › Integration apps.',
})
const LEFT_KEY = 'roster:left-the-class'
const ROSTER_CHANGED = 'The roster has changed since. Read the numbers again.'
export const CARDS_ONLY = 'This class signs in with cards: a student is under 13, or has no clear grade. Print sign-in cards instead.'
export { CONFIRM_ADDRESS }
/** A class with no code: what is taken off its row. */
const NO_CODE = Object.freeze({ codeHash: '', qrHash: '', codeAt: '' })
// the roster's holder account (holderAccount) and the team its classes wait in
export { holderIdOf }
const UNATTENDED_TEAM = 'Unattended classes'
// a district roster makes staff accounts from whatever the roster lists, so only a verified school admin connects one
export const SCHOOL_ADMIN_REFUSAL = 'Connecting a whole school or district roster is for verified school admins: a team owner or admin with a verified school address, or a school admin who signs in through ClassLink. On a self-hosted server, its administrator. To add your own classes, choose My classes or type the names.'
// the rostering vendors that say who a school admin is (their sign-in carries the role)
const VENDOR_SOURCES = Object.freeze(['clever', 'classlink'])

const refuse = (status, code, message, details) => {
  throw new RosterError(status, code, message, details)
}
const accessId = (userId, projectId) => `user_${userId}_${projectId}`
// what a school's policy puts on its students' accounts: the agent features they may use, and whether
// those 13 and over may link Google or Microsoft sign-in (classroom.mjs studentSignInRefusal), and whether those 13 and
// over may move their certificates to a personal account (learn/certificate-move.mjs; off unless the school turns it on)
const studentSwitches = (policy) => ({ agents: Array.isArray(policy?.agents) ? policy.agents : [], signIn: policy?.studentSignIn === true, moves: policy?.certificateMoves === true })
// a roster's student list shows at most this many at a time; the rest are found by name
const STUDENTS_SHOWN = 50
// a copy forward copies at most this many slates and folders
const COPY_FORWARD_MAX = 500
// a sync holds its connection this long at a time, and the next one waits this long for it (oneAtATime)
const SYNC_CLAIM_MS = 60_000
const SYNCING_NOW = 'This school roster is syncing now. Try again in a minute.'
// ... and it is renewed for so long at most: whatever takes longer hangs, and keeps nobody else from this roster for good
const SYNC_HOLD_MS = 2 * 60 * 60_000
const SYNC_WAIT_MS = 90_000
const SIGN_IN_WAIT_MS = 10_000
// what a stopped sync's run and connection say, and how many of its classes the Classes page names
const STOPPED = 'roster_stopped'
const STOPPED_SHOWN = 50
// the project roles that may change what is in a class: lowered while its term is over
const CHANGES = Object.freeze(['editor', 'manager'])
// how long a district is missing from its vendor's list, each hour's, before it counts as gone
const VENDOR_MISSING_MS = 3 * DAY_MS
// what a roster ended in a team (shares made by hand, names on slates, projects) can come back for this long, counted again from a confirmation
const LEFT_DAYS = 30
// How many people one sync writes at once: a district's first sync is minutes, not an hour, and sign-ins still get their turn.
const AT_ONCE = 16
/** fn over items, AT_ONCE at a time, in order. A failure stops it only after the ones beside it are done. */
async function inGroups(items, fn) {
  for (let i = 0; i < items.length; i += AT_ONCE) {
    const failed = (await Promise.allSettled(items.slice(i, i + AT_ONCE).map(fn))).find((out) => out.status === 'rejected')
    if (failed) throw failed.reason
  }
}
/** What a teacher in the most teams one person can be in reads on the Classes page. */
/** A student whose account is gone (service.mjs cards makes another with the new card). */
export const ACCOUNT_GONE = 'This account is not there any more. Ask your teacher for a new sign-in card.'
/** A student whose school id was somebody else's before, until their teacher says who they are (sameStudent). */
/** To a teacher who asks for a card of a student they are asked about (sameStudent). */
export const SAY_WHO = 'Say first whether this is the same student: the question is on the class\'s card.'
/** To a teacher who asks for a card of a student whose new name waits for the school's admin (confirmRenamed). */
export const CARD_WAITS = 'No new card yet: this student\'s name changed in your school\'s roster, and your school\'s admin has to confirm it first. A card they already have still works.'
export const ASK_WHO = 'Ask your teacher for help. They need to check your name on their Classes page before you can sign in.'
/** To staff whose school id was somebody else's before, or whose new name waits, until whoever oversees the roster says who they are (sameStaff, confirmRenamed). */
export const ASK_ADMIN = 'Ask your school\'s admin for help. They need to check your name on their Classes page in Slatebox before you can sign in.'
/** To whoever oversees a roster and is asked about on it: only somebody else can say it is still them. */
export const NOT_YOURS = 'Another admin of your school, or Slatebox, has to confirm this: it is about your own account.'
export const TEAMS_FULL = `Your school has a class for you, but you are in ${MAX_TEAMS} teams, the most one person can be in. Leave one, then sign in from your school portal again. The class also comes with your school's next sync.`
const isId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)

export function createRosterService({ stores: allStores, io: server }) {
  // work under a roster's claim stops at its next write once the claim is not its own any more
  const holds = createHold({ lost: () => refuse(409, 'syncing', SYNCING_NOW) })
  const [stores, io] = [holds.stores(allStores), holds.io(server)]
  const { users, organizations, permissions, projects, projectAccess, slates, connections, identities, classes, runs, slateTrash = null } = stores
  // what someone off a school's roster still holds of its classes: no right in any of them (departed.mjs)
  const departed = createDepartedHolds({ identities, classes, projects, connections, organizations })
  // their own slates in a class project, while they are off the roster (held-slates.mjs); its stores read when used
  // "they are the same student", said after "a new student" (same-after-all.mjs)
  const afterAll = createSameAfterAll({
    identities, classes, users, io, now: () => now(), joinAccounts: createJoinAccounts({ collection: stores.collection, now: () => new Date(now()) }), usedByStudent,
    leftRowId: (row) => leftRowId(row), seatPeople: (...args) => seatPeople(...args), seatAfter: (...args) => seatAfter(...args), projectStands: (row) => projectStands(row),
    endKeptShares: (...args) => endKeptShares(...args), settleAccounts: (connection) => settleAccounts(connection), settleTeams: (...args) => settleTeams(...args),
  })
  const heldSlatesNow = () => createHeldSlates({ slates, slateTrash: stores.slateTrash || null, slateAccess: stores.slateAccess || null, presentations: stores.presentations || null, projects, events: stores.slateEvents || null, comments: stores.comments || null, users, endSharedLinks: io.endSharedLinks || null, linkSecrets: stores.slateLinkSecrets || null, now: () => at(), holdPresentations: io.holdPresentations || null })
  // a course the teacher made from the class's project, when they end the class (kept-course.mjs)
  const keptCourse = createKeptCourse({ slates, slateTrash, projects, classes, identities, users, held: () => heldSlatesNow(), io, at: () => at() })
  const now = () => (io.now ? io.now() : Date.now())
  // what may still come to stand under a deleted account's id (late-writes.mjs)
  const late = createLateWrites({ collection: () => stores.collection('rosterDeletedAccounts'), users, identities, removeAgain: async (userId) => io.removeAgain?.(userId), now, log: (line) => io.log?.(line) })
  const at = () => new Date(now())
  // what somebody answered about a person who came with another name, as the log keeps it (server/audit/events.mjs)
  const answerMode = (same) => (same ? 'same' : 'new')
  const record = async (entry) => {
    try {
      await io.audit?.(entry)
    } catch {
      // the log never stops a sync
    }
  }

  // ---------- who is asking ----------

  async function person(principal) {
    if (!principal?.userId) refuse(401, 'unauthorized', 'Sign in first.')
    const user = await users.findOne({ _id: principal.userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1, isAnonymous: 1, classroom: 1, profile: 1, emails: 1, education: 1 } })
    if (!user || user.isAnonymous) refuse(403, 'forbidden', 'Save your account first.')
    return user
  }

  /** Whether the classes are the ones a teacher typed or uploaded themselves: no roster gives them to anyone else. */
  const ownRoster = (connection) => connection.source === 'manual' || connection.scope === 'teacher'
  /** Whether the person oversees this connection now: its owner (who connected it) or a roster admin of it, still on it. */
  const oversees = async (connection, userId) => overseesRow(connection, userId) && !(await departed.leftRoster(userId, connection))

  /**
   * A verified school admin, who may connect a district roster: this server's administrator (self-host), or a person who
   *   (1) owns a team or holds its admin claim, never counting the classes team Slatebox makes for a teacher's own
   *       classes (teacherTeam: every teacher who types a class owns one, which says nothing about running a school), and
   *   (2) is a verified educator (a school address proven by link, Google or Microsoft sign-in; educationActive) or a
   *       school admin a rostering vendor names (a ClassLink or Clever admin identity linked to the account).
   * A teacher's own class roster (scope teacher, typed names) never needs it.
   */
  async function schoolAdmin(user) {
    if (io.isServerAdmin && (await io.isServerAdmin(user._id))) return true
    const ledTeams = new Set(activeMemberships(user).filter((m) => m.owner).map((m) => m.orgId))
    if (permissions) for (const row of await permissions.find({ userId: user._id, claimId: io.adminClaim }).toArray()) if (row.orgId) ledTeams.add(row.orgId)
    if (!ledTeams.size) return false
    const classesTeams = await organizations.find({ _id: { $in: [...ledTeams] }, 'classroom.teacherId': { $exists: true } }).toArray()
    if (classesTeams.length >= ledTeams.size) return false
    if (educationActive(user.education, now())) return true
    const mine = await identities.find({ userId: user._id, role: 'admin' }).toArray()
    for (const row of mine) {
      if (!VENDOR_SOURCES.includes(row.source) || row.archivedAt || row.tombstone || row.wasNamed) continue
      const connection = await connections.findOne({ _id: row.connectionId })
      if (connection && connection.status !== 'disconnected') return true
    }
    return false
  }
  async function requireSchoolAdmin(user) {
    if (!(await schoolAdmin(user))) refuse(403, 'school_admin_only', SCHOOL_ADMIN_REFUSAL)
  }

  /**
   * The classes of this roster that wait for a teacher: theirs left the roster, or the roster names none (handOverClasses).
   * Names only: never a slate, a picture or anything a student made.
   */
  async function heldView(connection) {
    const rows = await classes.find({ connectionId: connection._id, archivedAt: null, $or: [{ teacherLeft: { $exists: true } }, { primaryTeacherId: null }] }, { projection: { name: 1, primaryTeacherId: 1, teacherLeft: 1 } }).toArray()
    if (!rows.length) return {}
    const named = await userIdsOf(connection, [...new Set(rows.map((row) => row.primaryTeacherId).filter(Boolean))])
    // the teacher it waits for: one the roster lists now, never the person who left
    const waitsFor = (row) => {
      const one = named.get(row.primaryTeacherId)
      if (!one || one.archivedAt || one.tombstone || (one.userId && one.userId === row.teacherLeft)) return null
      return [one.first, one.last].filter(Boolean).join(' ') || null
    }
    return { unattendedClasses: rows.map((row) => ({ name: row.name, waitsFor: waitsFor(row) })) }
  }

  /** Whether nobody with an account oversees this roster: then this server's administrator answers what waits (toAnswer). */
  async function unattended(connection) {
    if (connection.source === 'manual') return false
    const ids = [...new Set([connection.ownerUserId, ...(connection.adminUserIds || [])])].filter(Boolean)
    // (whoever is asked about themselves answers nothing)
    const asked = new Set((ids.length ? await identities.find({ connectionId: connection._id, userId: { $in: ids }, role: { $ne: 'student' }, wasNamed: { $exists: true }, archivedAt: null }).toArray() : []).map((row) => row.userId))
    for (const user of ids.length ? await users.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray() : []) if (!asked.has(user._id) && !(await departed.leftRoster(user._id, connection))) return false
    return true
  }

  /** The connections this person oversees now. */
  async function overseen(userId) {
    const out = []
    for (const row of await connections.find({ $or: [{ ownerUserId: userId }, { adminUserIds: userId }] }).toArray()) if (!(await departed.leftRoster(userId, row))) out.push(row)
    return out
  }

  /** The connection, for someone who oversees it. toAnswer: also for this server's administrator, when nobody does. */
  async function connectionFor(principal, connectionId, { toAnswer = false } = {}) {
    if (!isId(connectionId)) refuse(400, 'invalid_request', 'Name a school connection.')
    const row = await connections.findOne({ _id: connectionId })
    const answers = async () => toAnswer && Boolean(await io.isServerAdmin?.(principal.userId)) && unattended(row)
    if (!row || !((await oversees(row, principal.userId)) || (await answers()))) refuse(404, 'not_found', 'There is no such school connection.')
    return row
  }

  // ---------- teams and accounts ----------

  /** Whether someone other than the teacher owns or administers the team. */
  async function hasOtherAdmin(orgId, teacherId) {
    if (await users.findOne({ $and: [ownerSelector(orgId), { _id: { $ne: teacherId } }] }, { projection: { _id: 1 } })) return true
    return Boolean(permissions && await permissions.findOne({ orgId, claimId: io.adminClaim, userId: { $ne: teacherId } }))
  }

  /** A membership is written only while its team stands (teams/store.js intoTeam in the app). → null: it does not */
  const writeMembership = (orgId, update) => {
    const write = (session) => users.updateOne(update.selector, update.modifier, ...(session ? [{ session }] : []))
    return io.intoTeam ? io.intoTeam(orgId, write) : write()
  }

  /** Makes the teacher the owner and admin of their classes team, where they are not yet. → false: it is being deleted */
  async function ownTeam(userId, orgId) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const user = await users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
      if (!user) refuse(404, 'not_found', 'There is no such teacher.')
      const mine = membershipsOf(user).find((m) => m.orgId === orgId)
      // in the team again: names from before do not return (sharing/named-access.mjs)
      if (attempt === 0 && (!mine || mine.disabled)) await io.membershipStarting(userId, orgId)
      const update = joinUpdate(user, { orgId, owner: true, via: 'roster', now: now() })
      // theirs already: asked all the same, so no class goes to a team that is being deleted
      if (!update && io.intoTeam && !(await io.intoTeam(orgId, () => true))) return false
      if (!update) break
      if (activeMemberships(user).length >= MAX_TEAMS) refuse(409, 'team_limit', TEAM_LIMIT_MESSAGE)
      const written = await writeMembership(orgId, update)
      if (!written) return false
      if (written.matchedCount) break
    }
    await io.membershipTurnedOn?.(userId)
    if (permissions && !(await permissions.findOne({ userId, orgId, claimId: io.adminClaim }))) await permissions.insertOne({ _id: io.newId(), userId, orgId, claimId: io.adminClaim })
    return true
  }

  /**
   * The teacher's team for classes: a team they own marked classroom.teacherId, made on first use. Their classes are
   * projects in it. alone: only a team nobody else administers, for a class a school's roster gives them: another one is
   * made when theirs has other admins. A team whose making stopped half way is finished here.
   */
  async function teacherTeam(userId, { name, connectionId = null, schoolIds = [], alone = false } = {}) {
    const user = await users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1, profile: 1, rosterHolder: 1 } })
    if (!user) refuse(404, 'not_found', 'There is no such teacher.')
    // the first team they make by adding a class of their own is theirs like one made by its name (createTeamFor): what they
    // connected before goes on in it. Not a school's: its classes come to them. Their teams are read anew: it may have taken
    // nobody in, or they joined another one meanwhile. (asked again after a stop half way)
    const firstOfTheirs = async (orgId, madeFor) => {
      if (alone || madeFor !== connectionId) return
      const teams = activeMemberships(await users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } }) ?? {})
      if (teams.length === 1 && teams[0].orgId === orgId) await io.madeFirstTeam?.(userId, orgId)
    }
    let found = null
    // (one that is being deleted takes nobody in: their next one, or a new one)
    for (const team of await organizations.find({ 'classroom.teacherId': userId }).toArray()) {
      const mine = membershipsOf(user).find((m) => m.orgId === team._id)
      const shared = await hasOtherAdmin(team._id, userId)
      if (alone ? shared || (mine && !mine.owner) : !mine && shared) continue
      if (!(await ownTeam(userId, team._id))) continue
      found = team
      break
    }
    if (found) {
      const set = {}
      if (connectionId && !found.classroom?.districtConnectionId) set['classroom.districtConnectionId'] = connectionId
      const more = schoolIds.filter((id) => !(found.classroom?.schoolIds || []).includes(id))
      if (more.length) set['classroom.schoolIds'] = [...(found.classroom?.schoolIds || []), ...more]
      if (Object.keys(set).length) await organizations.updateOne({ _id: found._id }, { $set: set })
      await firstOfTheirs(found._id, found.classroom?.districtConnectionId)
      return found._id
    }
    if (activeMemberships(user).length >= MAX_TEAMS) refuse(409, 'team_limit', TEAM_LIMIT_MESSAGE)
    const orgId = io.newId()
    const teacherName = shownName(user)
    await organizations.insertOne({
      _id: orgId,
      name: titleOf(name) || (user.rosterHolder ? UNATTENDED_TEAM : teacherName ? `${teacherName}'s classes` : 'My classes'),
      createdByUserId: userId,
      createdOn: now(),
      isEducationInstitution: true,
      classroom: { teacherId: userId, districtConnectionId: connectionId, schoolIds, mode: 'strict' },
    })
    await ownTeam(userId, orgId)
    await firstOfTheirs(orgId, connectionId)
    await record({ action: 'team.created', orgId, actor: { kind: 'system' }, target: { type: 'team', id: orgId, name: 'Classes' }, details: { source: 'roster' } })
    return orgId
  }

  /** What a teacher's team for this connection's classes is asked for with: a school's classes go to a team nobody else administers. */
  const teamFor = (connection, row) => ({ connectionId: connection._id, schoolIds: row.schoolId ? [row.schoolId] : [], alone: !ownRoster(connection) })

  /** A teacher in the most teams one person can be in gets no class until they leave one: written on their roster row, for them and the school's admin to see. */
  const markTeamsFull = (connection, externalId) => identities.updateOne({ connectionId: connection._id, externalId }, { $set: { teamsFull: true } })

  /**
   * Adds the account to the teacher's team with a narrow role (student or coteacher); turns a turned-off membership on again.
   * → whether they are in it; null: the team is gone or is being deleted, and takes nobody in
   */
  async function joinTeam(userId, orgId, role, { byRoster = false } = {}) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const user = await users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
      if (!user) return false
      const membership = membershipsOf(user).find((m) => m.orgId === orgId)
      if (membership && !membership.disabled) {
        // (asked again when it is on already: a run may have stopped in between)
        await io.membershipTurnedOn?.(userId)
        if (byRoster) await io.returned?.(userId, orgId)
        return true
      }
      // back in the team: names from before do not return (sharing/named-access.mjs)
      if (attempt === 0) await io.membershipStarting(userId, orgId, { byRoster: byRoster && Boolean(membership) })
      if (membership?.disabled) {
        const update = membershipDisabledUpdate(user, orgId, false)
        const back = update && await writeMembership(orgId, update)
        if (update && !back) return null
        if (back?.matchedCount) {
          await io.membershipTurnedOn?.(userId)
          if (byRoster) await io.returned?.(userId, orgId)
          return true
        }
        continue
      }
      if (activeMemberships(user).length >= MAX_TEAMS) return false
      const update = joinUpdate(user, { orgId, via: 'roster', role, now: now() })
      const written = update && await writeMembership(orgId, update)
      if (update && !written) return null
      if (written?.matchedCount) {
        await io.membershipTurnedOn?.(userId)
        await io.membersChanged?.(orgId)
        return true
      }
    }
    return false
  }

  const teamsAreFull = async (userId) => activeMemberships(await users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })).length >= MAX_TEAMS

  /** Whether the account is in an open class of this team, by any school connection: as a student, a co-teacher, its teacher, or the teacher it will go to (handOverClasses). except: not counting this class. */
  async function hasClassIn(userId, orgId, { except = null } = {}) {
    const open = { orgId, archivedAt: null, ...(except && { _id: { $ne: except } }) }
    if (await classes.countDocuments({ ...open, teacherUserId: userId })) return true
    for (const { connectionId, externalId } of await identities.find({ userId }).toArray()) {
      if (await classes.countDocuments({ ...open, connectionId, $or: [{ studentIds: externalId }, { coTeacherIds: externalId }, { primaryTeacherId: externalId }] })) return true
    }
    return false
  }

  /**
   * Turns off the membership of the teacher's team the roster gave (it keeps its place for a restore), and with it what
   * they hold in the team's projects, shares made by hand included. A membership they have any other way, an invitation's
   * included, stays as it is. That goes first: a run that stops before the membership is off finds it on, and repeats this.
   * What the roster ends this way is kept for LEFT_DAYS, for when it lists them again; byHand: a person ended it, for good.
   */
  // keepShares: a class moved them out, and they are still on the roster: the projects shared with them in the team stay
  // shared (their row's sharesIn says where, ended by endKeptShares when they leave the roster)
  // The team's slates are asked again once everyone who leaves is out (askMarked, the caller's last step): written on the
  // connection before the membership goes off, so an asking that fails or never comes is done by the next sync or sweep.
  async function leaveTeam(connectionId, userId, orgId, { byHand = false, keepShares = false } = {}) {
    const until = byHand ? null : new Date(now() + LEFT_DAYS * DAY_MS)
    let mark = null
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const user = await users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
      const membership = user && membershipsOf(user).find((m) => m.orgId === orgId)
      if (!membership || membership.owner || membership.disabled || membership.via !== 'roster') return
      await io.keepPublished?.(userId)
      if (!keepShares) await io.leftTeam?.(userId, orgId, { until })
      // still on the roster (a class moved them out): their names on students' slates in the team stay theirs (keptNames),
      // until they leave the roster (endKeptShares); the rest end as any leave's
      if (!keepShares) await io.endNamedAccess(userId, orgId, { until })
      else await io.endNamedAccess(userId, orgId, { until, studentsKeep: true })
      // they leave the roster: classmates' names kept on their slates there end too (named-access.mjs ownerLeft)
      if (!keepShares) await io.ownerLeft?.(userId, orgId, { until })
      if (!mark) {
        // an admin's role counts only with the membership (its row stays for a restore): all the team's slates are asked then
        const admin = Boolean(permissions && (await permissions.findOne({ userId, orgId, claimId: io.adminClaim })))
        mark = { orgId, admin }
        await markToAsk(connectionId, mark)
      }
      // in other teams too: their own ways to sign in are theirs again (teams/leave-traces.mjs)
      await io.membershipTurnedOff?.(orgId, userId)
      const update = membershipDisabledUpdate(user, orgId, true)
      // their teams changed meanwhile: read them again
      if (!(await users.updateOne(update.selector, update.modifier)).matchedCount) continue
      // (and once more: a sign-in through the team just before it went off linked the account again)
      await io.membershipTurnedOff?.(orgId, userId)
      // someone else's asking may have read the first mark while they were still in, and take it away: this one is new
      await markToAsk(connectionId, mark)
      if (keepShares) await users.updateOne({ _id: userId, 'teams.orgId': orgId }, { $set: { 'teams.$.keptNames': true } })
      await io.membersChanged?.(orgId)
      return
    }
  }

  const markToAsk = (connectionId, mark) => connections.updateOne({ _id: connectionId }, { $push: { toAsk: { id: io.newId(), ...mark } } })

  /** Asks again what leaveTeam marked: once per team, whoever and however many left it. A mark goes only when its team was asked. */
  async function askMarked(connectionId) {
    const { toAsk = [] } = (await connections.findOne({ _id: connectionId }, { projection: { toAsk: 1 } })) || {}
    for (const orgId of new Set(toAsk.map((one) => one.orgId))) {
      const marks = toAsk.filter((one) => one.orgId === orgId)
      if (marks.some((one) => one.admin)) await io.adminAskedAgain?.(orgId)
      await io.askedAgain?.(orgId)
      await connections.updateOne({ _id: connectionId }, { $pull: { toAsk: { id: { $in: marks.map((one) => one.id) } } } })
    }
  }

  /**
   * Who is out of a team: whoever has a membership the roster gave and is in no class of that team any more. Asked of the
   * classes as they are stored, once everything a run changes is written, so someone who moves between classes never leaves,
   * and a run that stopped before this is finished by the next one. only: these accounts, not everyone on the connection.
   */
  async function settleTeams(connectionId, options) {
    try {
      await endPlaces(connectionId, options)
    } finally {
      await askMarked(connectionId)
    }
  }
  async function endPlaces(connectionId, { only = null, byHand = false } = {}) {
    const rows = (await classes.find({ connectionId }).toArray()).filter((row) => row.orgId)
    if (!rows.length) return
    const seated = new Set(rows.filter((row) => !row.archivedAt).flatMap((row) => [...(row.studentIds || []), ...(row.coTeacherIds || []), row.primaryTeacherId].map((id) => `${row.orgId} ${id}`)))
    const accounts = new Map()
    for (const identity of await identityRows(connectionId)) {
      if (!identity.userId || (only && !only.includes(identity.userId))) continue
      accounts.set(identity.userId, [...(accounts.get(identity.userId) || []), identity.externalId])
    }
    for (const orgId of new Set(rows.map((row) => row.orgId))) {
      const members = await users.find({ teams: { $elemMatch: { orgId, via: 'roster', disabled: { $ne: true } } } }, { projection: { _id: 1 } }).toArray()
      for (const { _id } of members) {
        const ids = accounts.get(_id)
        if (!ids || ids.some((id) => seated.has(`${orgId} ${id}`)) || await hasClassIn(_id, orgId)) continue
        await leaveTeam(connectionId, _id, orgId, { byHand })
      }
    }
  }

  async function grant(projectId, userId, role, { learner = false, roleBefore = null } = {}) {
    await projectAccess.updateOne({ _id: accessId(userId, projectId) }, {
      $set: { projectId, kind: 'user', userId, orgId: null, role, accessKey: null, grantedBy: 'roster', granted: at(), ...(learner && { learner: true }), ...(roleBefore && { roleBefore }) },
      ...(!roleBefore && { $unset: { roleBefore: '' } }),
    }, { upsert: true })
  }
  const ungrant = (projectId, userId) => projectAccess.deleteOne({ _id: accessId(userId, projectId) })

  // ---------- identities ----------

  const identityKey = (connection, externalId) => ({ source: connection.source, districtId: connection.districtId, externalId })

  /**
   * An account for a roster person: theirs when linked, else one the roster makes (never matched by email). Two at the same
   * moment (two sign-ins, a sign-in and a sync) get one account: the row holds the _id it is made under (newAccountId) until
   * the account is there, and the database takes one account of that _id.
   */
  async function accountOf(connection, identity, { before = false } = {}) {
    // whether the account is this student's waits for their teacher (sameStudent)
    if (waitsForAnswer(identity, { before })) return null
    if (identity.userId) return identity.userId
    const waiting = { _id: identity._id, userId: null }
    const rowNow = () => identities.findOne({ _id: identity._id }, { projection: { userId: 1, newAccountId: 1 } })
    if (identity.role !== 'student' && identity.email) {
      // a staff member whose address already has an account links it by signing in once (explicit), never by the address
      const taken = await users.findOne({ 'emails.address': identity.email }, { projection: { _id: 1 } })
      if (taken) {
        // (unless it is the one being made for this row)
        const row = await rowNow()
        if (row?.userId) return row.userId
        if (row?.newAccountId !== taken._id) return null
      }
    }
    await identities.updateOne({ ...waiting, newAccountId: { $exists: false } }, { $set: { newAccountId: io.newId() } })
    const row = await rowNow()
    if (!row || row.userId) return row?.userId || null
    const userId = await io.createAccount({
      id: row.newAccountId,
      first: identity.first,
      last: identity.last,
      email: identity.role === 'student' ? null : identity.email,
      // a new student follows the school's switches from the start (setPolicy keeps them in step after)
      classroom: identity.role === 'student' ? { student: true, ageBand: identity.ageBand || 'unknown', source: connection.source, ...studentSwitches(connection.policy) } : null,
    })
    const { matchedCount } = await identities.updateOne(waiting, { $set: { userId, createdByRoster: true }, $unset: { newAccountId: '' } })
    return matchedCount ? userId : (await rowNow())?.userId || null
  }

  /**
   * Whether the account behind a roster row is its person's own, so the roster never deletes it: every account but a
   * student account the roster made (accountOf). The account says so, not the row's role.
   */
  const ownAccount = (row, user) => Boolean(user) && !(row.createdByRoster && isStudentAccount(user))
  const keepsAccount = async (row) => Boolean(row.userId) && ownAccount(row, await users.findOne({ _id: row.userId }, { projection: { classroom: 1 } }))
  /** The _ids of the rows whose account is the person's own. */
  async function ownRows(rows) {
    const ids = rows.map((row) => row.userId).filter(Boolean)
    const accounts = new Map((ids.length ? await users.find({ _id: { $in: ids } }, { projection: { classroom: 1 } }).toArray() : []).map((user) => [user._id, user]))
    return new Set(rows.filter((row) => ownAccount(row, accounts.get(row.userId))).map((row) => row._id))
  }

  /**
   * Their account is being put together with the one from before (same-after-all.mjs): they come back in a minute. One a
   * stopped server left is finished here, for the next try.
   */
  async function waitForJoin(connection) {
    await oneAtATime(connection, async () => {}, { waitMs: 0 }).catch(() => {})
    refuse(409, JOINING, JOINING_WORDS)
  }

  /** The account a card or a class code signs in to: made now when the student has none, and only ever a student account a roster made. */
  async function classAccountOf(connection, identity, { before = false } = {}) {
    if (waitsForAnswer(identity, { before })) refuse(409, 'ask_teacher', ASK_WHO)
    if (identity.joining) await waitForJoin(connection)
    const userId = await accountOf(connection, identity, { before })
    const user = await users.findOne({ _id: userId }, { projection: CLASS_ACCOUNT_FIELDS })
    if (!user && !identity.linkedAt) refuse(409, 'account_gone', ACCOUNT_GONE)
    if (!classAccount(user)) refuse(409, 'own_account', OWN_ACCOUNT_SIGN_IN)
    return userId
  }

  /** What the roster keeps on a student's account (name, age band, switches, whether they left): never written on a person's own account. → whether it was written */
  async function updateStudentAccount(row, modifier, also = {}) {
    if (!row?.userId) return false
    return (await users.updateOne({ ...also, _id: row.userId, createdByRoster: true, 'classroom.student': true }, modifier)).matchedCount > 0
  }

  async function identityRows(connectionId) {
    return identities.find({ connectionId }).toArray()
  }

  // ---------- one at a time ----------

  /**
   * Runs fn while nothing else writes this connection's classes: a sync, a sign-in that moves classes, a link. The one
   * after waits (up to waitMs), then reads what the first left. A server that stopped in the middle is waited for only
   * until its claim runs out; a long sync renews its claim, for SYNC_HOLD_MS at most, and work whose claim ran out writes
   * nothing more (hold.mjs). fn gets the connection as it is now. → fn's answer; refuses with 409 syncing when the wait ends.
   * A roster deleted meanwhile (a teacher's own list that ended) is not waited for: gone() answers.
   */
  async function oneAtATime(connection, fn, { waitMs = SYNC_WAIT_MS, gone = () => refuse(404, 'not_found', 'There is no such school connection.') } = {}) {
    const mine = io.newId()
    const claim = () => ({ by: mine, until: new Date(Date.now() + SYNC_CLAIM_MS) })
    let until = 0
    for (const start = Date.now(); ;) {
      until = Date.now() + SYNC_CLAIM_MS
      const { matchedCount } = await connections.updateOne({ _id: connection._id, $or: [{ syncing: null }, { 'syncing.until': { $lt: new Date() } }] }, { $set: { syncing: claim() } })
      if (matchedCount) break
      if (!(await connections.findOne({ _id: connection._id }, { projection: { _id: 1 } }))) return gone()
      if (Date.now() - start >= waitMs) refuse(409, 'syncing', SYNCING_NOW)
      await new Promise((resolve) => { setTimeout(resolve, 200) })
    }
    const hold = holds.begin(until)
    const last = Date.now() + SYNC_HOLD_MS
    // per-pod: only the server that holds the claim renews it, while its own work runs
    const renew = setInterval(() => {
      if (Date.now() >= last) {
        clearInterval(renew)
        io.log?.(`roster ${connection._id}: its work has not ended for ${SYNC_HOLD_MS / 60_000} minutes; the next one goes ahead`)
        return
      }
      const next = Date.now() + SYNC_CLAIM_MS
      connections.updateOne({ _id: connection._id, 'syncing.by': mine }, { $set: { syncing: claim() } })
        .then(({ matchedCount }) => (matchedCount ? hold.renewed(next) : hold.taken()), () => {})
    }, SYNC_CLAIM_MS / 3)
    renew.unref?.()
    try {
      return await hold.run(async () => {
        const current = (await connections.findOne({ _id: connection._id })) || connection
        // two accounts a stopped server was putting together: first, so nothing is written between
        await afterAll.finishAll(current)
        return fn(current)
      })
    } finally {
      clearInterval(renew)
      await connections.updateOne({ _id: connection._id, 'syncing.by': mine }, { $unset: { syncing: '' } }).catch(() => {}) // it runs out by itself
    }
  }

  // ---------- applying a plan ----------

  /** The schools and terms a read names; one that is not the whole roster adds to the ones there are. */
  function named(before = [], after = [], whole) {
    if (whole) return after
    const there = new Map((before || []).map((one) => [one.externalId, one]))
    for (const one of after) there.set(one.externalId, one)
    return [...there.values()]
  }

  /**
   * A staff row nobody has used that takes another person's name starts without an account: whoever has the id now links or gets
   * one of their own at their first sign-in. The one the roster made for the person from before stays theirs.
   */
  async function startsNew(rowId) {
    await identities.updateOne({ _id: rowId, role: { $ne: 'student' }, userId: { $ne: null }, ...NEVER_USED, ...NOT_WAITING }, { $set: { userId: null, createdByRoster: false }, $unset: { newAccountId: '', placed: '' } })
  }

  async function applyPeople(connection, plan, mapped, runAt, { whole = true, gone = null } = {}) {
    const byExternal = new Map(mapped.people.map((p) => [p.externalId, p]))
    await inGroups(plan.people.create, async (person) => {
      await identities.insertOne({
        _id: io.newId(), connectionId: connection._id, ...identityKey(connection, person.externalId),
        role: person.role, first: person.first, last: person.last, email: person.email || null, grade: person.grade || null,
        ageBand: person.ageBand, schoolIds: person.schoolIds, ...(person.adminScope && { adminScope: person.adminScope }),
        userId: null, createdByRoster: false, lastSeenSyncAt: runAt, createdAt: runAt,
      })
    })
    for (const { externalId, ...name } of plan.people.renumbered || []) {
      const row = await identities.findOne({ connectionId: connection._id, externalId })
      if (row) await identities.updateOne({ _id: row._id }, { $set: { renamed: { ...name, at: row.renamed?.at || runAt } } })
    }
    // the name from before goes on the row before the new one does, so a sync that stops here asks all the same
    for (const row of (await userIdsOf(connection, plan.people.ask)).values()) {
      const { matchedCount } = await identities.updateOne({ _id: row._id, wasNamed: { $exists: false } }, { $set: { wasNamed: nameBefore(row, runAt) } })
      if (matchedCount && row.role !== 'student') await io.endSchoolSessions?.(row.userId)
    }
    const unused = new Set(plan.people.unusedCards || [])
    for (const { externalId, set } of plan.people.update) {
      const who = { connectionId: connection._id, externalId }
      // the card goes in the write that changes the name, so no print or sign-in comes between them; whoever has signed in
      // since this was planned is asked about, as anyone who had
      const changed = unused.has(externalId) && await endUnusedCards(who, set)
      if (!changed) {
        const used = unused.has(externalId) && await identities.findOne(who)
        await identities.updateOne(who, { $set: { ...set, ...(used && !used.wasNamed && { wasNamed: nameBefore(used, runAt) }) } })
        if (used && !used.wasNamed && used.role !== 'student') await io.endSchoolSessions?.(used.userId)
      }
      const row = await identities.findOne({ connectionId: connection._id, externalId })
      if (changed) await startsNew(row._id)
      if (row?.userId && !row.wasNamed && row.role === 'student' && (set.first !== undefined || set.last !== undefined || set.ageBand !== undefined)) {
        await updateStudentAccount(row, { $set: { 'profile.firstName': row.first, 'profile.lastName': row.last, 'classroom.ageBand': row.ageBand } })
      }
    }
    // the row says whether someone is here; their sign-in follows it (settleAccounts)
    await inGroups(plan.people.restore, (externalId) => identities.updateOne({ connectionId: connection._id, externalId }, { $set: { moving: true }, $unset: { archivedAt: '', gone: '', wasIn: '' } }))
    const wasIn = new Map()
    if (plan.people.archive.length) {
      const leavers = new Map([...(await userIdsOf(connection, plan.people.archive)).values()].map((row) => [row.externalId, row.userId]))
      const places = new Set()
      const accounts = [...leavers.values()].filter(Boolean)
      for (let i = 0; i < accounts.length; i += 1000) for (const one of await projectAccess.find({ userId: { $in: accounts.slice(i, i + 1000) } }, { projection: { _id: 1 } }).toArray()) places.add(one._id)
      for (const row of await classes.find({ connectionId: connection._id, archivedAt: null }).toArray()) {
        for (const [as, ids] of [['student', row.studentIds], ['coteacher', row.coTeacherIds]]) for (const id of (ids || []).filter((one) => leavers.has(one))) wasIn.set(id, [...(wasIn.get(id) || []), { externalId: row.externalId, as, ...(leavers.get(id) && row.projectId && !places.has(accessId(leavers.get(id), row.projectId)) && { noPlace: true }) }])
      }
    }
    await inGroups(plan.people.archive, (externalId) => identities.updateOne({ connectionId: connection._id, externalId }, { $set: { archivedAt: runAt, moving: true, wasIn: wasIn.get(externalId) || [], ...(gone && { gone }) }, $unset: { renamed: '', ...(!gone && { gone: '' }) } }))
    await askAgainOf(connection, plan.people.archive)
    await endKeptShares(connection, plan.people.archive)
    await settleAccounts(connection)
    for (const row of (await userIdsOf(connection, plan.people.same)).values()) await (row.role === 'student' ? keepStudent : keepStaff)(connection, row)
    // (last: one that stops before this still says whose names waited)
    for (const row of (await userIdsOf(connection, plan.people.asNamed)).values()) await identities.updateOne({ _id: row._id }, { ...(!row.archivedAt && { $set: { moving: true } }), $unset: { renamed: '' } })
    if (plan.people.asNamed?.length) await settleAccounts(connection)
    await settleAsked(connection)
    // admins oversee the connection once they have an account here
    const adminIds = []
    for (const row of await identityRows(connection._id)) {
      if (row.role === 'admin' && row.userId && !row.archivedAt) adminIds.push(row.userId)
    }
    await connections.updateOne({ _id: connection._id }, { $set: { adminUserIds: [...new Set(adminIds)], schools: named(connection.schools, mapped.schools, whole), terms: named(connection.terms, mapped.terms, whole) } })
    const seen = [...byExternal.keys()]
    for (let i = 0; i < seen.length; i += 1000) await identities.updateMany({ connectionId: connection._id, externalId: { $in: seen.slice(i, i + 1000) } }, { $set: { lastSeenSyncAt: runAt } })
  }

  /**
   * Staff the roster took out: whatever is open in their classes asks its access again (the projects' and slates'
   * sharingRevision), so a page or a live seat of theirs ends at its next look, not at the next full check.
   */
  async function askAgainOf(connection, externalIds) {
    if (!externalIds.length) return
    const staff = (await identities.find({ connectionId: connection._id, externalId: { $in: externalIds }, role: { $ne: 'student' } }, { projection: { externalId: 1, userId: 1 } }).toArray())
    if (!staff.length) return
    const userIds = staff.map((row) => row.userId).filter(Boolean)
    const rows = await classes.find({ connectionId: connection._id, projectId: { $ne: null }, $or: [{ teacherUserId: { $in: userIds } }, { coTeacherIds: { $in: staff.map((row) => row.externalId) } }] }, { projection: { projectId: 1 } }).toArray()
    const drives = [...new Set(rows.map((row) => row.projectId))]
    if (!drives.length) return
    const tree = (await projects.find({ rootId: { $in: drives } }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)
    await projects.updateMany({ rootId: { $in: drives } }, { $inc: { sharingRevision: 1 } })
    if (slates && tree.length) await slates.updateMany({ projectId: { $in: tree } }, { $inc: { sharingRevision: 1 } })
  }

  /**
   * People the roster took out: what was shared with them in the teams a class move took them out of (leaveTeam keepShares)
   * ends now, kept for LEFT_DAYS as any roster leave is (given back if the roster lists them there again).
   */
  async function endKeptShares(connection, externalIds) {
    if (!externalIds.length) return
    const until = new Date(now() + LEFT_DAYS * DAY_MS)
    for (const row of await identities.find({ connectionId: connection._id, externalId: { $in: externalIds }, archivedAt: { $ne: null }, sharesIn: { $exists: true } }).toArray()) {
      if (row.userId) {
        for (const orgId of row.sharesIn || []) {
          await io.leftTeam?.(row.userId, orgId, { until })
          await io.endNamedAccess(row.userId, orgId, { until })
          // and the classmates' names kept on their own slates there (named-access.mjs ownerLeft)
          await io.ownerLeft?.(row.userId, orgId, { until })
          await users.updateOne({ _id: row.userId, 'teams.orgId': orgId }, { $set: { 'teams.$.keptNames': false } })
        }
      }
      await identities.updateOne({ _id: row._id }, { $unset: { sharesIn: '' } })
    }
  }

  /** Someone a class's team did not let in, because it is being deleted: the place waits, and is theirs if the team stands after all. */
  const waitsForTeam = (identity, row) => identities.updateOne({ _id: identity._id }, { $set: { moving: true }, $addToSet: { placesWait: row._id } })

  /** Each student's sign-in, as their row says: off at once for a leaver, on again for one who is back. The row's mark (moving) goes last. */
  async function settleAccounts(connection) {
    if (connection.status === 'disconnected') return
    await inGroups(await identities.find({ connectionId: connection._id, moving: true }).toArray(), async (row) => {
      // one who is back signs in again, also when a delete of theirs (the 30-day one) stopped partway (student-removal.mjs)
      if (waitsForAnswer(row) && !row.archivedAt) return // (somebody says first whose account it is)
      const still = !row.archivedAt && row.placesWait ? await seatWaited(connection, row) : []
      if (!row.archivedAt) await updateStudentAccount(row, { $unset: { 'classroom.archivedAt': '', 'classroom.deletingAt': '' } })
      // leavers lose access at once; their work is kept 30 days
      else if (row.role === 'student' && (await updateStudentAccount(row, { $set: { 'classroom.archivedAt': row.archivedAt } }))) await io.endSessions?.(row.userId)
      await identities.updateOne({ _id: row._id }, still.length ? { $set: { placesWait: still } } : { $unset: { moving: '', ...(!row.archivedAt && { placesWait: '' }) } })
    })
  }

  /**
   * While a student's row waits for somebody to say whose it is, their account says since when (classroom.askSince): a page
   * open in it asks who is there after a pause (still-you.mjs). The row keeps which account it said so on (asked), written
   * first, so whatever stops half way is put right by the next sync.
   */
  async function settleAsked(connection) {
    const rows = await identities.find({ connectionId: connection._id, role: 'student', $or: [{ wasNamed: { $exists: true } }, { renamed: { $exists: true } }, { asked: { $exists: true } }] }).toArray()
    await inGroups(rows, async (row) => {
      const waits = waitsForAnswer(row) && !row.archivedAt && !row.tombstone ? row.userId || null : null
      if (row.asked && row.asked !== waits) await users.updateOne({ _id: row.asked, createdByRoster: true, 'classroom.student': true }, { $unset: { 'classroom.askSince': '' } })
      if ((row.asked || null) !== waits) await identities.updateOne({ _id: row._id }, waits ? { $set: { asked: waits } } : { $unset: { asked: '' } })
      if (waits) await updateStudentAccount(row, { $set: { 'classroom.askSince': at() } }, { 'classroom.askSince': { $exists: false } })
    })
  }

  /** The places in classes a student was not given while their row waited for an answer (placesWait); a place they have, or lost by hand, stays as it is. → the classes whose team is being deleted: those wait on */
  async function seatWaited(connection, row) {
    const still = []
    if (row.role !== 'student') {
      for (const one of await classes.find({ _id: { $in: row.placesWait }, coTeacherIds: row.externalId, archivedAt: null, projectId: { $ne: null } }).toArray()) {
        if (await projectStands(one) && (await seatPeople(connection, one, { coteachers: { add: [row.externalId], remove: [] } })).length) still.push(one._id)
      }
      return still
    }
    for (const one of await classes.find({ _id: { $in: row.placesWait }, studentIds: row.externalId, archivedAt: null, projectId: { $ne: null } }).toArray()) {
      if (!(await projectStands(one))) continue
      // a class that went to another teacher meanwhile: the place in it stayed as it was, and its new team is still to join
      const place = await projectAccess.findOne({ _id: accessId(row.userId, one.projectId) })
      if (!place) {
        if ((await seatPeople(connection, one, { students: { add: [row.externalId], remove: [] } })).length) still.push(one._id)
      } else if (!(await keepsAccount(row)) && (await joinTeam(row.userId, one.orgId, 'student', { byRoster: true })) === null) still.push(one._id)
    }
    return still
  }

  async function userIdsOf(connection, externalIds = []) {
    if (!externalIds.length) return new Map()
    const rows = await identities.find({ connectionId: connection._id, externalId: { $in: externalIds } }).toArray()
    return new Map(rows.map((row) => [row.externalId, row]))
  }

  /** Whether a team exists now: asked afresh (teams/store.js teamExists in the app). */
  const teamHere = async (orgId) => (io.teamExists ? io.teamExists(orgId) : Boolean(await organizations.findOne({ _id: orgId }, { projection: { _id: 1 } })))
  /**
   * A class whose team was deleted (2026-12-24): the school's roster stays the school's, but this class adds nobody and is
   * never made again in a new team by a sync (a class new on the school's list gets a team as any other). Said once.
   */
  async function teamGone(connection, row) {
    if (!row.orgId || (await teamHere(row.orgId))) return false
    const { matchedCount } = await classes.updateOne({ _id: row._id, teamGoneAt: null }, { $set: { teamGoneAt: at() } })
    if (matchedCount) io.log?.(`roster ${connection._id}: class ${row._id} belongs to a team that was deleted; it adds nobody and is not made again, and taking people out still works`)
    return true
  }

  /** Makes (or finds) the class project in the primary teacher's team. Waits when the teacher has no account yet. */
  async function materializeClass(connection, row) {
    if (await projectStands(row)) return row.projectId
    if (await teamGone(connection, row)) return null
    const teacher = (await userIdsOf(connection, [row.primaryTeacherId])).get(row.primaryTeacherId)
    let teacherId = teacher?.userId || null
    // an account that was deleted: the class waits for its person to link another
    if (teacherId && !(await users.findOne({ _id: teacherId }, { projection: { _id: 1 } }))) teacherId = null
    else if (!teacherId && teacher) teacherId = await accountOf(connection, teacher)
    if (!teacherId) {
      await classes.updateOne({ _id: row._id }, { $set: { waiting: 'teacher' } })
      return null
    }
    const orgId = await teacherTeam(teacherId, teamFor(connection, row))
    // the class names its project first, and is marked until its people are seated (openClass): one that stops half way
    // is finished by the next sync, in the same project
    const projectId = row.projectId || io.newId()
    await classes.updateOne({ _id: row._id }, { $set: { projectId, orgId, teacherUserId: teacherId, seating: true }, $unset: { waiting: '' } })
    await projects.insertOne({
      _id: projectId, ownerId: teacherId, orgId, rootId: projectId, parentId: null, depth: 0,
      name: row.name, description: '', color: null, created: at(), lastSaved: at(), sharingRevision: 0, recipesPaused: false,
      roster: { classId: row._id, source: connection.source, externalId: row.externalId, termId: row.term?.externalId || null, schoolId: row.schoolId || null, period: row.period || null },
      ...(row.term && { term: row.term }),
      ...(row.course && { course: row.course }),
    })
    await record({ action: 'class.created', orgId, actor: { kind: 'system' }, target: { type: 'project', id: projectId, name: row.name }, details: { source: connection.source } })
    return projectId
  }
  const projectStands = async (row) => Boolean(row.projectId && await projects.findOne({ _id: row.projectId }, { projection: { _id: 1 } }))

  /** Makes a class and seats its people; it waits when its teacher has no account yet, or is in too many teams. → whether it is open */
  async function openClass(connection, row) {
    try {
      if (!(await materializeClass(connection, row))) return false
    } catch (error) {
      if (error?.code !== 'team_limit') throw error
      await markTeamsFull(connection, row.primaryTeacherId)
      return false
    }
    const made = await classes.findOne({ _id: row._id })
    // whoever has their place already keeps it as it is
    const people = await userIdsOf(connection, [...(made.studentIds || []), ...(made.coTeacherIds || [])])
    const there = new Set((await projectAccess.find({ projectId: made.projectId, kind: 'user' }, { projection: { userId: 1 } }).toArray()).map((one) => one.userId))
    // marked for some people only: someone else on the list with no place had it taken away in the project's sharing
    const only = Array.isArray(row.seating) ? new Set(row.seating) : null
    const missing = (ids = []) => ids.filter((id) => !there.has(people.get(id)?.userId) && (!only || only.has(id)))
    await seatPeople(connection, made, { students: { add: missing(made.studentIds), remove: [] }, coteachers: { add: missing(made.coTeacherIds), remove: [] } })
    // someone already back has the role they had: nothing is left to remember
    const back = [...(made.studentIds || []), ...(made.coTeacherIds || [])].filter((id) => there.has(people.get(id)?.userId))
    if (back.length && made.formerRoles?.length) await classes.updateOne({ _id: row._id }, { $pull: { formerRoles: { externalId: { $in: back } } } })
    // someone a stopped run took out, still on the list: they have no place until a list says they are back, so they stay marked
    const waits = [...people.values()].filter((one) => one.archivedAt && !one.tombstone && (!only || only.has(one.externalId))).map((one) => one.externalId)
    await classes.updateOne({ _id: row._id }, waits.length ? { $set: { seating: waits } } : { $unset: { seating: '' } })
    return true
  }

  /**
   * This term's classes that are not open yet, stopped half way, or whose project went with their teacher's deleted
   * account. A class whose project its teacher deleted stays without one. teacher: only that person's.
   */
  async function unopened(connection, { teacher = null } = {}) {
    // (never last term's: a class the rollover closed before its teacher came stays unopened; one that had a project and
    // reopens is seated)
    const rows = await classes.find({ connectionId: connection._id, archivedAt: null, $or: [{ readOnly: { $ne: true } }, { seating: { $exists: true } }], ...(teacher && { primaryTeacherId: teacher }) }).toArray()
    const ids = rows.map((row) => row.projectId).filter(Boolean)
    const made = new Set((ids.length ? await projects.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray() : []).map((project) => project._id))
    const lost = rows.filter((row) => row.projectId && !row.seating && !made.has(row.projectId))
    const there = new Set((lost.length ? await users.find({ _id: { $in: lost.map((row) => row.teacherUserId) } }, { projection: { _id: 1 } }).toArray() : []).map((user) => user._id))
    return rows.filter((row) => !(row.readOnly && !made.has(row.projectId))).filter((row) => !row.projectId || Boolean(row.seating) || (lost.includes(row) && !there.has(row.teacherUserId)))
  }

  /**
   * Grants and memberships for people added to a class, and grants for people removed from it. Whether someone removed is out
   * of the team too is asked after everything else is written (settleTeams). Doing it again changes nothing.
   * → the ids of those the team did not let in, because it is being deleted
   */
  async function seatPeople(connection, row, { students = { add: [], remove: [] }, coteachers = { add: [], remove: [] } }) {
    if (!row.projectId) return []
    const people = await userIdsOf(connection, [...students.add, ...students.remove, ...coteachers.add, ...coteachers.remove])
    // out before in: someone who changes sides in one sync ends with what their new place gives
    let out = false
    for (const externalId of [...students.remove, ...coteachers.remove]) {
      const identity = people.get(externalId)
      if (!identity?.userId) continue
      out = true
      await io.keepPublished?.(identity.userId)
      const own = students.remove.includes(externalId) && (await keepsAccount(identity))
      if (own) {
        // their own account: what the roster gave goes, their slates stay theirs, and so does a share made by hand unless their
        // place in the team ends too (leaveTeam)
        await projectAccess.deleteOne({ _id: accessId(identity.userId, row.projectId), grantedBy: 'roster' })
      } else {
        await rememberRole(row, externalId, identity.userId, students.remove.includes(externalId) ? 'student' : 'coteacher')
        await ungrant(row.projectId, identity.userId)
        if (students.remove.includes(externalId)) await moveCopiesAside(row, identity.userId)
      }
    }
    // once for everyone taken out (the row still lists them)
    if (out) await recheck(row)
    // its team is gone: nobody is added
    if ((students.add.length || coteachers.add.length) && (await teamGone(connection, row))) return []
    const notIn = []
    const former = new Map(((students.add.length || coteachers.add.length) && (await classes.findOne({ _id: row._id }))?.formerRoles || []).map((one) => [`${one.as} ${one.externalId}`, one.role]))
    const aside = students.add.length && slates ? await projects.findOne({ rootId: row.projectId, 'managedBy.key': LEFT_KEY }) : null
    // each student is their own account, so a class seats several at once
    await inGroups(students.add, async (externalId) => {
      const identity = people.get(externalId)
      if (!identity || identity.archivedAt || identity.tombstone) return
      const userId = await accountOf(connection, identity)
      if (!userId) {
        if (waitsForAnswer(identity)) await identities.updateOne({ _id: identity._id }, { $addToSet: { placesWait: row._id } })
        return
      }
      if (identity.userId && (await keepsAccount(identity))) {
        // a person with their own account opens the class as anyone it is shared with does, and is no student member of the
        // teacher's team; the class's own teacher, or someone it is already shared with, keeps what they have
        if (userId !== row.teacherUserId && !(await projectAccess.findOne({ _id: accessId(userId, row.projectId) }))) await grant(row.projectId, userId, 'viewer')
        return
      }
      const joined = await joinTeam(userId, row.orgId, 'student', { byRoster: true })
      if (joined === null) {
        await waitsForTeam(identity, row)
        notIn.push(externalId)
      }
      if (!joined) return
      // the place goes last: whoever has it is done (openClass)
      if (aside) await bringCopiesBack(row, aside, userId)
      await seat(row, externalId, userId, former.get(`student ${externalId}`) || 'viewer', { learner: true })
    })
    for (const externalId of coteachers.add) {
      const identity = people.get(externalId)
      if (!identity || identity.archivedAt) continue
      const userId = await accountOf(connection, identity)
      if (!userId && waitsForAnswer(identity)) await identities.updateOne({ _id: identity._id }, { $addToSet: { placesWait: row._id } })
      if (!userId || userId === row.teacherUserId) continue
      const joined = await joinTeam(userId, row.orgId, 'coteacher', { byRoster: true })
      if (joined === null) {
        await waitsForTeam(identity, row)
        notIn.push(externalId)
        continue
      }
      if (!joined) {
        if (await teamsAreFull(userId)) await markTeamsFull(connection, externalId)
        continue
      }
      await seat(row, externalId, userId, former.get(`coteacher ${externalId}`) || 'editor')
    }
    return notIn
  }

  /** The role someone has as the roster takes them out of a class: theirs again when they come back (seat). */
  async function rememberRole(row, externalId, userId, as) {
    const access = await projectAccess.findOne({ _id: accessId(userId, row.projectId) })
    const role = access?.roleBefore || access?.role
    if (!role) return
    await classes.updateOne({ _id: row._id }, { $pull: { formerRoles: { externalId } } })
    await classes.updateOne({ _id: row._id }, { $push: { formerRoles: { externalId, role, as } } })
  }
  /** Someone deleted: no class keeps the role they had, or that they left. */
  async function forgetRoles(connection, externalId) {
    for (const list of ['formerRoles', 'left']) await classes.updateMany({ connectionId: connection._id, [`${list}.externalId`]: externalId }, { $pull: { [list]: { externalId } } })
  }
  /** A place in a class. In last term's class, which nobody changes, the role waits until the term is current again (reopenTerm). */
  async function seat(row, externalId, userId, role, { learner = false } = {}) {
    const lowered = row.readOnly === true && CHANGES.includes(role)
    await grant(row.projectId, userId, lowered ? 'commenter' : role, { learner, roleBefore: lowered ? role : null })
    await classes.updateOne({ _id: row._id, 'formerRoles.externalId': externalId }, { $pull: { formerRoles: { externalId } } })
  }

  /** A student who left the class: their copies in it move to a hidden "Left the class" folder for 30 days. */
  async function moveCopiesAside(row, userId) {
    if (!slates || !row.projectId) return
    const tree = await projects.find({ rootId: row.projectId }).toArray()
    let folder = tree.find((p) => p.managedBy?.key === LEFT_KEY)
    if (!folder) {
      folder = { _id: io.newId(), ownerId: row.teacherUserId, orgId: row.orgId, rootId: row.projectId, parentId: row.projectId, depth: 1, name: 'Left the class', description: '', color: null, created: at(), lastSaved: at(), sharingRevision: 0, recipesPaused: false, hidden: true, managedBy: { key: LEFT_KEY }, deleteAfter: new Date(now() + RETENTION_DAYS * DAY_MS) }
      await projects.insertOne(folder)
    }
    for (const { _id: from } of tree) if (from !== folder._id) await slates.updateMany({ userId, projectId: from }, { $set: { projectId: folder._id, leftFrom: from } })
  }

  /** A student who is in the class again: their copies go back to where they were, or to the class when that folder is gone. */
  async function bringCopiesBack(row, folder, userId) {
    const theirs = await slates.find({ userId, projectId: folder._id }, { projection: { _id: 1, leftFrom: 1 } }).toArray()
    if (!theirs.length) return
    const tree = new Set((await projects.find({ rootId: row.projectId }, { projection: { _id: 1 } }).toArray()).map((p) => p._id))
    for (const slate of theirs) await slates.updateOne({ _id: slate._id, projectId: folder._id }, { $set: { projectId: tree.has(slate.leftFrom) ? slate.leftFrom : row.projectId }, $unset: { leftFrom: '' } })
  }

  /** The students of each school set to under 13 now, and their accounts, are under 13. */
  async function applyUnder13(connection) {
    const { schools = [], schoolBands = {} } = (await connections.findOne({ _id: connection._id })) || {}
    const young = schools.map((s) => s.externalId).filter((id) => schoolsBand(null, [id], schoolBands) === 'under13')
    if (!young.length) return
    for (const row of await identities.find({ connectionId: connection._id, role: 'student', schoolIds: { $in: young }, ageBand: { $ne: 'under13' } }).toArray()) {
      // the row goes last, so one that stopped half way is done again
      await updateStudentAccount(row, { $set: { 'classroom.ageBand': 'under13' } })
      await identities.updateOne({ _id: row._id }, { $set: { ageBand: 'under13' } })
    }
  }

  /**
   * Each roster class's age band, from every student in it now (age-band.mjs classBand: the youngest decides, and a
   * missing or unclear grade counts as under 13). Worked out at each sync, and by the daily sweep for a class that has
   * none yet. A class that is now under 13 loses its class code for good: its students sign in with cards. A class a
   * teacher typed keeps the band they chose.
   */
  async function setClassBands(connection) {
    if (connection.source === 'manual') return
    const people = new Map((await identityRows(connection._id)).map((row) => [row.externalId, row]))
    for (const row of await classes.find({ connectionId: connection._id }).toArray()) {
      const here = (row.studentIds || []).filter((id) => !people.get(id)?.archivedAt && !people.get(id)?.tombstone)
      const ageBand = classBand(here.map((id) => people.get(id)?.ageBand || 'unknown'))
      const drop = treatedAsUnder13(ageBand) && Boolean(row.codeHash)
      if (ageBand === row.ageBand && !drop) continue
      await classes.updateOne({ _id: row._id }, { $set: { ageBand }, ...(treatedAsUnder13(ageBand) && { $unset: NO_CODE }) })
    }
  }

  /**
   * Whether a school portal opens the account behind a roster row. The account decides, not the row's role: a student
   * account a roster made opens; any other opens once its person has linked it (linkAccount). A staff account the roster
   * made that has no way to be linked (needsAddress) opens without that step.
   */
  function portalOpens(row, user) {
    if (!row || !user || row.userId !== user._id || row.archivedAt || row.tombstone || waitsForAnswer(row)) return false
    if (row.linkedAt || classAccount(user)) return true
    return row.createdByRoster === true && user.createdByRoster === true && !needsAddress(user)
  }
  const portalAccount = (userId) => users.findOne({ _id: userId }, { projection: { ...CLASS_ACCOUNT_FIELDS, emails: 1, isDisabled: 1 } })

  /** The same, asked with only the account, just before a session is made (class-login.mjs). */
  async function opensFromPortal(userId) {
    const user = userId ? await portalAccount(userId) : null
    return Boolean(user) && (await identities.find({ userId }).toArray()).some((row) => portalOpens(row, user))
  }

  /** Whether a teacher can take a class: they linked their account, or signed in to one that needs no link. */
  async function readyToTeach(row) {
    if (!row?.userId || !(row.linkedAt || row.claimedAt)) return false
    const user = await portalAccount(row.userId)
    return portalOpens(row, user) && user.isDisabled !== true
  }

  /**
   * Gives a class to a teacher, with its project: into their team, with its students and co-teachers. The teacher before
   * keeps what the roster gives them now (a co-teacher edits; anyone else has no access), and the slates they made stay
   * theirs. The teams it leaves are written on the class first (handingOver) and taken off last, so a hand-over that
   * stops at any step is seen and finished by the next sync, whoever the roster names by then. The teacher before reads
   * on the Classes page that the class moved (movedFrom), until they close it; samePerson: it only changed account.
   */
  async function giveClass(connection, row, teacherId, { samePerson = false, away = false } = {}) {
    const project = io.handOverProject && row.projectId ? await projects.findOne({ _id: row.projectId }) : null
    if (!project) return false
    const people = await userIdsOf(connection, [row.primaryTeacherId, ...(row.studentIds || []), ...(row.coTeacherIds || [])])
    const orgId = await teacherTeam(teacherId, teamFor(connection, row))
    const left = [...new Set([row.orgId, project.orgId, ...(row.handingOver || [])])].filter((id) => id && id !== orgId)
    // the class code is its teacher's to give: it stops at once, before anything else moves (a new teacher makes one)
    await classes.updateOne({ _id: row._id }, { $set: { handingOver: left }, ...(teacherId !== row.teacherUserId && { $unset: NO_CODE }) })
    // a teacher who stays as a co-teacher has that place before the project leaves them, so they never lose the class
    for (const externalId of row.archivedAt ? [] : row.coTeacherIds || []) {
      const identity = people.get(externalId)
      if (identity?.userId === project.ownerId && identity.userId !== teacherId && !identity.archivedAt && !identity.tombstone) await grant(row.projectId, identity.userId, 'editor')
    }
    if (project.ownerId !== teacherId) await io.keepPublished?.(project.ownerId)
    // away from someone who left the roster: the links and the invitations they made stop with them (stopped already
    // while it waited: waits; an ordinary hand-over keeps both)
    if (away) await closeProjectLinks(row.projectId)
    const seats = [...(row.studentIds || []).map((id) => [id, 'student']), ...(row.coTeacherIds || []).map((id) => [id, 'coteacher']), [row.primaryTeacherId, 'teacher']]
    const seated = (identity, role) => Boolean(identity?.userId) && !waitsForAnswer(identity, { before: true }) && role !== 'teacher' && identity.userId !== teacherId && !row.archivedAt && !identity.archivedAt && !identity.tombstone
    // into the new team first, so a stop leaves nobody in neither team (someone in too many teams joins below, once out
    // of the old one); a place by name on a classmate's slate holds through the move
    for (const [externalId, role] of seats) {
      const identity = people.get(externalId)
      if (!seated(identity, role) || (role === 'student' && (await keepsAccount(identity)))) continue
      await joinTeam(identity.userId, orgId, role, { byRoster: true })
    }
    await io.handOverProject(row.projectId, { to: teacherId, orgId, ...(samePerson && { keepOwn: true }) })
    for (const [externalId, role] of seats) {
      const identity = people.get(externalId)
      const userId = identity?.userId
      if (!userId) continue
      for (const before of left) {
        // out of each team it leaves, once none of that team's classes has them; someone still on the roster keeps what
        // was shared with them there by hand (written on their row first, so a stop keeps it ended later)
        if (!(await hasClassIn(userId, before, { except: row._id }))) {
          const stays = !identity.archivedAt && !identity.tombstone
          if (stays) await identities.updateOne({ _id: identity._id }, { $addToSet: { sharesIn: before } })
          await leaveTeam(connection._id, userId, before, { keepShares: stays })
        }
      }
      // an archived class seats nobody, and nobody whose row waits for an answer (settleAccounts gives them the place then)
      if (role === 'student' && !row.archivedAt && waitsForAnswer(identity, { before: true })) await identities.updateOne({ _id: identity._id }, { $addToSet: { placesWait: row._id } })
      if (!seated(identity, role)) continue
      // a person listed as a student who has their own account is no member of a teacher's team (seatPeople)
      if (role === 'student' && (await keepsAccount(identity))) continue
      const joined = await joinTeam(userId, orgId, role, { byRoster: true })
      if (joined === null) await waitsForTeam(identity, row)
      if (!joined) continue
      if (!(await projectAccess.findOne({ _id: accessId(userId, row.projectId) }))) await grant(row.projectId, userId, role === 'student' ? 'viewer' : 'editor', { learner: role === 'student' })
    }
    // (per class: a teacher who hands on three is asked for three times, each before that class's row says it is done)
    await askMarked(connection._id)
    // the class code is its teacher's to give: a new teacher makes one
    const from = row.teacherUserId
    const movedFrom = (row.movedFrom || []).filter((m) => m.userId !== teacherId && m.userId !== from)
    if (from && from !== teacherId && !samePerson) movedFrom.push({ userId: from, at: at() })
    await classes.updateOne({ _id: row._id }, { $set: { teacherUserId: teacherId, orgId, movedFrom }, $unset: { handingOver: '', carryFrom: '', teacherLeft: '', ...(teacherId !== row.teacherUserId && NO_CODE) } })
    return true
  }

  /** The links and invitations of a class's project and its folders stop (someone who left the roster made them, or the class ended). */
  async function closeProjectLinks(projectId) {
    const tree = (await projects.find({ rootId: projectId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)
    await projectAccess.deleteMany({ projectId: { $in: [...new Set([projectId, ...tree])] }, $or: [{ kind: 'link' }, { kind: 'user', userId: null }] })
  }

  /**
   * Every slate a change of who is in a class touches is asked again by whoever has it open (sharingRevision): the
   * slates in its project, and its students' own slates in its team (also: the accounts of people its lists do not lead to).
   */
  async function recheck(row, also = []) {
    if (!slates) return
    const tree = row.projectId ? (await projects.find({ rootId: row.projectId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id) : []
    if (tree.length) await slates.updateMany({ projectId: { $in: tree } }, { $inc: { sharingRevision: 1 } })
    const students = [...new Set([...[...(await userIdsOf({ _id: row.connectionId }, row.studentIds || [])).values()].map((one) => one.userId).filter(Boolean), ...also])]
    if (students.length && row.orgId) await slates.updateMany({ userId: { $in: students }, orgId: row.orgId }, { $inc: { sharingRevision: 1 } })
  }

  /**
   * A class whose teacher left the roster waits where it is (handOverClasses). Seen first: the links its teacher's project
   * gave stop, so does its code, and every slate it touches is asked again (written on the row, teacherLeft, so once per
   * departure).
   */
  async function waits(connection, row) {
    if (row.teacherLeft === row.teacherUserId) return
    if (row.projectId) await closeProjectLinks(row.projectId)
    await recheck(row)
    // (they led its team: its other slates too)
    if (row.orgId) await io.adminAskedAgain?.(row.orgId)
    // its code was theirs to give: it stops (the teacher who takes it makes one)
    await classes.updateOne({ _id: row._id }, { $set: { teacherLeft: row.teacherUserId }, $unset: NO_CODE })
  }

  /**
   * Finishes an account taking over a roster row (linkAccount): the classes of the account before go to the new one, past
   * terms too, with its places as a co-teacher and its oversight of the roster. The account before is kept, with every
   * slate in it. Each step can run again, and the row's mark (takenFrom) goes last.
   */
  async function finishTakeOver(connection, identity) {
    const { takenFrom: from, userId: to, externalId } = identity
    const admins = (await connections.findOne({ _id: connection._id }))?.adminUserIds || []
    if (admins.includes(from)) await connections.updateOne({ _id: connection._id }, { $set: { adminUserIds: [...new Set(admins.map((id) => (id === from ? to : id)))] } })
    for (const row of await classes.find({ connectionId: connection._id, teacherUserId: from, projectId: { $ne: null } }).toArray()) await giveClass(connection, row, to, { samePerson: true })
    for (const row of await classes.find({ connectionId: connection._id, $or: [{ coTeacherIds: externalId }, { primaryTeacherId: externalId }], archivedAt: null, projectId: { $ne: null } }).toArray()) {
      // the teacher of a class needs no place in it
      if (row.teacherUserId === to) continue
      await io.keepPublished?.(from)
      await ungrant(row.projectId, from)
      if (!(await hasClassIn(from, row.orgId))) {
        await leaveTeam(connection._id, from, row.orgId, { byHand: true })
        await askMarked(connection._id)
      }
      await recheck(row, [from])
      if (row.coTeacherIds?.includes(externalId)) await seatPeople(connection, row, { coteachers: { add: [externalId], remove: [] } })
    }
    for (const row of await classes.find({ connectionId: connection._id, studentIds: externalId, archivedAt: null, projectId: { $ne: null } }).toArray()) {
      await io.keepPublished?.(from)
      await ungrant(row.projectId, from)
      await recheck(row, [from])
      await seatPeople(connection, row, { students: { add: [externalId], remove: [] } })
    }
    await identities.updateOne({ _id: identity._id }, { $unset: { takenFrom: '' } })
  }

  /** The teachers who have a class but are not in the classes team it is in, which nobody else owns: 'userId orgId'. */
  async function missingOwners(rows) {
    const pairs = new Map(rows.filter((row) => row.teacherUserId && row.orgId).map((row) => [`${row.teacherUserId} ${row.orgId}`, row]))
    const people = new Map((pairs.size ? await users.find({ _id: { $in: [...pairs.values()].map((row) => row.teacherUserId) } }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } }).toArray() : []).map((user) => [user._id, user]))
    const out = new Set()
    for (const [key, { teacherUserId, orgId }] of pairs) {
      const user = people.get(teacherUserId)
      if (!user || membershipsOf(user).some((m) => m.orgId === orgId)) continue
      if (await organizations.findOne({ _id: orgId, 'classroom.teacherId': teacherUserId }) && !(await hasOtherAdmin(orgId, teacherUserId))) out.add(key)
    }
    return out
  }

  /** The open classes that list these staff rows as co-teachers and have no place for them yet: [{ row, externalId }]. */
  async function missingPlaces(connection, people) {
    const byId = new Map(people.filter((one) => one.userId && one.role !== 'student').map((one) => [one.externalId, one]))
    const out = []
    await inGroups([...Array(Math.ceil(byId.size / 500)).keys()], async (n) => {
      const ids = [...byId.keys()].slice(n * 500, n * 500 + 500)
      const rows = await classes.find({ connectionId: connection._id, coTeacherIds: { $in: ids }, archivedAt: null, readOnly: { $ne: true }, projectId: { $ne: null } }).toArray()
      const places = rows.flatMap((row) => ids.filter((id) => row.coTeacherIds.includes(id) && byId.get(id).userId !== row.teacherUserId).map((externalId) => ({ row, externalId, access: accessId(byId.get(externalId).userId, row.projectId) })))
      const there = new Set((places.length ? await projectAccess.find({ _id: { $in: places.map((one) => one.access) } }, { projection: { _id: 1 } }).toArray() : []).map((one) => one._id))
      out.push(...places.filter((one) => !there.has(one.access)))
    })
    return out
  }

  /**
   * A co-teacher whose account came after the class was made (they linked their own, or signed in for the first time) gets
   * their place in every open class that lists them. Once per person (placed): what a teacher changes by hand later stays.
   */
  async function seatCoTeachers(connection, { teacher = null } = {}) {
    const waiting = await identities.find({ connectionId: connection._id, role: { $ne: 'student' }, userId: { $ne: null }, placed: { $ne: true }, ...(teacher && { externalId: teacher }) }).toArray()
    const there = new Set((waiting.length ? await users.find({ _id: { $in: waiting.map((one) => one.userId) } }, { projection: { _id: 1 } }).toArray() : []).map((user) => user._id))
    const people = waiting.filter((one) => there.has(one.userId))
    const failed = new Set()
    for (const { row, externalId } of await missingPlaces(connection, people)) {
      try {
        await seatPeople(connection, row, { coteachers: { add: [externalId], remove: [] } })
      } catch (error) {
        failed.add(externalId)
        io.log?.(`could not give a co-teacher their place in class ${row._id}: ${error?.message || error}`)
      }
    }
    const placed = people.filter((one) => !failed.has(one.externalId)).map((one) => one._id)
    for (let i = 0; i < placed.length; i += 1000) await identities.updateMany({ _id: { $in: placed.slice(i, i + 1000) } }, { $set: { placed: true } })
  }

  /** Whether something of this person's waits: a class to make or to move to them, or a place in one. */
  async function classesWait(connection, identity) {
    if (identity.takenFrom || identity.teamsFull) return true
    if (identity.role === 'student') return false
    const rows = await classes.find({ connectionId: connection._id, primaryTeacherId: identity.externalId, archivedAt: null, readOnly: { $ne: true } }).toArray()
    if (rows.some((row) => row.teacherUserId !== identity.userId || row.handingOver)) return true
    if (identity.placed !== true && (await missingPlaces(connection, [identity])).length) return true
    return (await unopened(connection, { teacher: identity.externalId })).length > 0
  }

  /**
   * Puts every class with the teacher it belongs to. That is the teacher the roster names, once they can take it
   * (readyToTeach); until then, and for a past-term or archived class, the teacher who has it. The class row and its
   * project's owner are both compared, so a hand-over that stopped half way is finished, or put back when the roster
   * changed its mind. teacher: only the classes the roster gives that person.
   */
  /** An account's name as its profile gives it, or null. */
  async function nameOfUser(userId) {
    const user = isId(userId) ? await users.findOne({ _id: userId }, { projection: { profile: 1 } }) : null
    return shownName(user) || null
  }

  /** A disconnected roster's holder, once it keeps no class: its empty team and the account itself go. */
  async function dropHolder(connection) {
    const _id = holderIdOf(connection._id)
    if (!(await users.findOne({ _id }, { projection: { _id: 1 } })) || (await classes.findOne({ teacherUserId: _id }, { projection: { _id: 1 } }))) return
    // slates it holds for someone who left, and their trash rows, keep it (deleted with their class, or given back)
    if (slates && (await slates.findOne({ userId: _id }, { projection: { _id: 1 } }))) return
    if (slateTrash && (await slateTrash.findOne({ userId: _id }, { projection: { _id: 1 } }))) return
    let kept = false
    for (const team of await organizations.find({ 'classroom.teacherId': _id }).toArray()) {
      const others = await users.countDocuments({ $and: [memberSelector(team._id), { _id: { $ne: _id } }] })
      if (others || (await projects.findOne({ orgId: team._id }, { projection: { _id: 1 } }))) {
        kept = true
        continue
      }
      await permissions?.deleteMany({ orgId: team._id })
      await organizations.deleteOne({ _id: team._id })
    }
    if (kept) return
    await permissions?.deleteMany({ userId: _id })
    await users.deleteOne({ _id })
  }

  /**
   * The roster's holder: an account nobody signs in to (no address, password or sign-in of any kind; refused at sign-in,
   * server/roster/meteor.js), one per roster, that keeps classes nobody can take yet. Left out of people lists and seats.
   */
  async function holderAccount(connection) {
    const _id = holderIdOf(connection._id)
    if (await users.findOne({ _id }, { projection: { _id: 1 } })) return _id
    try {
      await users.insertOne({ _id, profile: { firstName: 'Unattended', lastName: 'classes' }, emails: [], rosterHolder: { connectionId: connection._id }, createdByRoster: true, createdAt: new Date(at()) })
    } catch (error) {
      // two syncs at once: the other made it
      if (!(await users.findOne({ _id }, { projection: { _id: 1 } }))) throw error
    }
    return _id
  }

  async function handOverClasses(connection, { teacher = null } = {}) {
    // a class a teacher typed or uploaded is theirs: no roster gives it to anyone else
    if (ownRoster(connection)) return
    // a teacher who was in too many teams: their places as a co-teacher are tried again here, their own classes below
    for (const identity of await identities.find({ connectionId: connection._id, teamsFull: true, ...(teacher && { externalId: teacher }) }).toArray()) {
      if (!identity.userId || (await teamsAreFull(identity.userId))) continue
      await identities.updateOne({ _id: identity._id }, { $unset: { teamsFull: '' } })
      for (const row of await classes.find({ connectionId: connection._id, coTeacherIds: identity.externalId, archivedAt: null, projectId: { $ne: null } }).toArray()) await seatPeople(connection, row, { coteachers: { add: [identity.externalId], remove: [] } })
    }
    for (const identity of await identities.find({ connectionId: connection._id, takenFrom: { $exists: true }, ...(teacher && { externalId: teacher }) }).toArray()) {
      try {
        await finishTakeOver(connection, identity)
      } catch (error) {
        if (error?.code === 'team_limit') await markTeamsFull(connection, identity.externalId)
        io.log?.(`could not finish moving the classes of roster row ${identity._id}: ${error?.message || error}`)
      }
    }
    await seatCoTeachers(connection, { teacher })
    const rows = await classes.find({ connectionId: connection._id, projectId: { $ne: null }, ...(teacher && { primaryTeacherId: teacher }) }).toArray()
    const holders = await userIdsOf(connection, [...new Set(rows.map((row) => row.primaryTeacherId))])
    const owners = new Map((rows.length ? await projects.find({ _id: { $in: rows.map((row) => row.projectId) } }).toArray() : []).map((project) => [project._id, project.ownerId]))
    const missing = await missingOwners(rows)
    for (const row of rows) {
      const named = holders.get(row.primaryTeacherId)
      let toNamed = false
      try {
        const open = !row.archivedAt && row.readOnly !== true
        let teacherId = named?.userId !== row.teacherUserId && open && (await readyToTeach(named)) ? named.userId : row.teacherUserId
        // a teacher who left the roster: the class stays exactly where it is, its project and people included (the links
        // they gave stop), until the teacher the roster names can take it, and moves once then (past term too). Meanwhile
        // nobody opens a student's slate in it but the student, the people they named and the class's own grants
        // (staff-reach.mjs), and the teacher who left opens nothing of it (departed.mjs). A class the roster ended stays
        // for its last 30 days, the same.
        if (teacherId === row.teacherUserId && (await departed.holds(row.teacherUserId)).classIds.has(row._id)) {
          if (!row.archivedAt && !open && named?.userId && named.userId !== row.teacherUserId && (await readyToTeach(named))) teacherId = named.userId
          else {
            await waits(connection, row)
            continue
          }
        } else if (row.teacherLeft && teacherId === row.teacherUserId) {
          // its teacher is back on the roster: theirs again, as it was
          await recheck(row)
          await classes.updateOne({ _id: row._id }, { $unset: { teacherLeft: '' } })
        }
        toNamed = Boolean(named?.userId) && teacherId === named.userId
        if (teacherId === row.teacherUserId && !row.handingOver) {
          if (!owners.has(row.projectId) || owners.get(row.projectId) === teacherId) {
            if (owners.has(row.projectId) && missing.has(`${teacherId} ${row.orgId}`)) await ownTeam(teacherId, row.orgId)
            continue
          }
          // a team that turned its teacher's account off gave their projects to someone else: those stay
          const user = await portalAccount(teacherId)
          if (!user || user.isDisabled === true) continue
        }
        await giveClass(connection, row, teacherId, { away: teacherId !== row.teacherUserId && (await departed.holds(row.teacherUserId)).classIds.has(row._id) })
      } catch (error) {
        // the teacher it names is in too many teams (never someone else's limit)
        if (error?.code === 'team_limit' && toNamed) await markTeamsFull(connection, row.primaryTeacherId)
        io.log?.(`could not give class ${row._id} to its teacher: ${error?.message || error}`)
      }
    }
    await settleHeldSlates(connection)
  }

  /**
   * The slates in each class project whose owner left this roster are held by whoever has the class now, and given back
   * when the roster lists that person with the class again (held-slates.mjs). Only its staff: a student's work stays
   * theirs, and someone the roster never listed is not its to judge.
   */
  async function settleHeldSlates(connection) {
    const fresh = await connections.findOne({ _id: connection._id })
    if (!fresh || !slates) return
    const heldSlates = heldSlatesNow()
    const staffRows = await identities.find({ connectionId: connection._id, role: { $ne: 'student' }, userId: { $ne: null } }, { projection: { userId: 1, externalId: 1, archivedAt: 1, tombstone: 1 } }).toArray()
    const staff = new Set(staffRows.map((one) => one.userId))
    const leftCache = new Map()
    const leftRoster = async (userId, taught) => {
      if (!leftCache.has(userId)) leftCache.set(userId, await departed.leftRoster(userId, fresh, { taught }))
      return leftCache.get(userId)
    }
    const rows = await classes.find({ connectionId: connection._id, projectId: { $ne: null } }).toArray()
    // whoever taught a class is staff here too, after their roster row was deleted
    const taughtOf = (row) => new Set([row.teacherUserId, ...(row.movedFrom || []).map((m) => m?.userId)].filter(Boolean))
    const leavers = new Set()
    // (someone with a current row here has not left it: asked only of the others)
    const current = new Set(staffRows.filter((one) => !one.archivedAt && !one.tombstone).map((one) => one.userId))
    const taughtAll = new Set(rows.flatMap((row) => [...taughtOf(row)]))
    for (const userId of new Set([...staff, ...taughtAll])) {
      if (userId !== holderIdOf(connection._id) && !current.has(userId) && (await leftRoster(userId, taughtAll.has(userId)))) leavers.add(userId)
    }
    // the slates are read once for every class (held-slates.mjs survey)
    const seen = await heldSlates.survey(rows, leavers)
    // a class still with someone who left (it waits, or ended with them): what is held waits with the roster's holder account
    const holderFor = () => holderAccount(connection)
    for (const row of rows) {
      const taught = taughtOf(row)
      const left = async (userId) => (staff.has(userId) || taught.has(userId)) && leavers.has(userId)
      const coTeachers = new Set(staffRows.filter((one) => (row.coTeacherIds || []).includes(one.externalId) && !one.archivedAt && !one.tombstone).map((one) => one.userId))
      const hasClass = async (userId) => row.teacherUserId === userId || coTeachers.has(userId)
      const nobody = !(seen.owned.get(row.projectId)?.size || seen.held.get(row._id)?.length)
      if (nobody) continue
      const to = row.teacherUserId && !(await left(row.teacherUserId)) ? row.teacherUserId : await holderFor()
      // (a stop here stops the run, as any step does: the next run does it again)
      await heldSlates.settle(row, { to, left, hasClass, seen })
    }
  }

  /** A class whose term is current again (the roster's dates were wrong, or changed): open to change, each person with the role they had. */
  async function reopenTerm(row) {
    if (row.projectId) {
      for (const access of await projectAccess.find({ projectId: row.projectId, role: 'commenter' }).toArray()) {
        // one lowered with no role written: the roster's own place for a co-teacher
        const role = access.roleBefore || (access.grantedBy === 'roster' && !access.learner ? 'editor' : null)
        if (role) await projectAccess.updateOne({ _id: access._id }, { $set: { role }, $unset: { roleBefore: '' } })
      }
      await projects.updateOne({ _id: row.projectId }, { $unset: { lastTerm: '' } })
    }
    await classes.updateOne({ _id: row._id }, { $unset: { readOnly: '', readOnlyAt: '', deleteDueAt: '', gone: '' } })
  }

  /** The mark of a class whose people are being moved: the ones it is about, with those of a run that stopped; true for everyone on its list. */
  const seatingWith = (row, ids) => (row.seating === true ? true : [...new Set([...(row.seating || []), ...ids])])

  /** Whom a sync takes out of a class by itself is counted for some days (stop.mjs leftLately), in the write that takes them off its list. */
  const countLeft = (row, ids, when) => (ids.length ? { left: [...leftLately(row, new Date(when).valueOf()).filter((one) => !ids.includes(one.externalId)), ...ids.map((externalId) => ({ externalId, at: when }))] } : {})

  /** Who has a place in a class now, or was about to: only they have it again when the class is back. */
  async function placedIn(connection, row) {
    const people = await userIdsOf(connection, [...(row.studentIds || []), ...(row.coTeacherIds || [])])
    const there = new Set((await projectAccess.find({ projectId: row.projectId, kind: 'user' }, { projection: { userId: 1 } }).toArray()).map((one) => one.userId))
    return seatingWith(row, [...people.values()].filter((one) => !one.userId || there.has(one.userId)).map((one) => one.externalId))
  }

  /** A class that is gone: everyone but its teacher is out of it at once, and then it says so. Its project stays until it is deleted. */
  async function closeClass(connection, row, when, gone = null) {
    let hadPlace = null
    if (row.projectId) {
      hadPlace = await placedIn(connection, row)
      await classes.updateOne({ _id: row._id }, { $set: { seating: hadPlace } })
      await seatPeople(connection, row, { students: { add: [], remove: row.studentIds || [] }, coteachers: { add: [], remove: [...(row.coTeacherIds || []), row.primaryTeacherId] } })
    }
    await classes.updateOne({ _id: row._id }, { $set: { archivedAt: when, ...countLeft(row, [...(row.studentIds || []), ...(row.coTeacherIds || []), row.primaryTeacherId].filter(Boolean), when), ...(Array.isArray(hadPlace) && { hadPlace }), ...(gone && { gone }) }, $unset: { seating: '', ...(!gone && { gone: '' }) } })
  }

  async function applyClasses(connection, plan, runAt, { gone = null } = {}) {
    const restoring = new Set(plan.classes.restore)
    for (const cls of plan.classes.create) {
      const row = {
        _id: io.newId(), connectionId: connection._id, source: connection.source, externalId: cls.externalId,
        title: cls.title, name: cls.name, period: cls.period, term: cls.term, course: cls.course, schoolId: cls.schoolId,
        primaryTeacherId: cls.primaryTeacherId, coTeacherIds: cls.coTeacherIds, studentIds: cls.studentIds,
        projectId: null, orgId: null, groupWork: false, createdAt: runAt, archivedAt: null,
      }
      await classes.insertOne(row)
      await openClass(connection, row)
    }
    for (const planned of plan.classes.update) {
      let change = planned
      let row = await classes.findOne({ connectionId: connection._id, externalId: change.externalId })
      if (!row) continue
      const named = row.primaryTeacherId
      if (row.readOnly === true && !row.archivedAt && termCurrent(change.set.term, now())) {
        await classes.updateOne({ _id: row._id }, { $set: { term: change.set.term } })
        await reopenTerm({ ...row, term: change.set.term })
        row = await classes.findOne({ _id: row._id })
      }
      // last term's class is a read-only archive, and an archived class this sync does not bring back (a delta's enrollment
      // in a class no longer listed) is closed: a sync may take people out of either, never put new students in
      const closed = row.readOnly === true || (Boolean(row.archivedAt) && !restoring.has(row.externalId))
      // (someone who was in last term's class before, and is listed again, is not new)
      const before = new Set((row.formerRoles || []).map((one) => one.externalId))
      if (closed) change = { ...change, students: { ...change.students, add: row.archivedAt && !restoring.has(row.externalId) ? [] : change.students.add.filter((id) => before.has(id)) } }
      const studentIds = [...(row.studentIds || []).filter((id) => !change.students.remove.includes(id)), ...change.students.add.filter((id) => !(row.studentIds || []).includes(id))]
      const coTeacherIds = [...(row.coTeacherIds || []).filter((id) => !change.coteachers.remove.includes(id)), ...change.coteachers.add.filter((id) => !(row.coTeacherIds || []).includes(id))]
      // a co-teacher the roster makes the teacher keeps their place until the class is theirs (handOverClasses); it goes
      // when the roster names someone else before that
      const primary = change.set.primaryTeacherId || named
      const waiting = named !== primary && !coTeacherIds.includes(named) ? [named] : []
      const leaving = [...new Set([...change.coteachers.remove, ...waiting])].filter((id) => id !== primary)
      const moves = Boolean(row.projectId) && [leaving, change.students.remove, change.students.add, change.coteachers.add].some((ids) => ids.length)
      // access goes first and the list last: one that stops half way is still in the plan of the next sync, and when that
      // one lists them again, the mark (seating) gives them their places back (unopened)
      const unfinished = row.seating
      if (moves) await classes.updateOne({ _id: row._id }, { $set: { seating: seatingWith(row, [...leaving, ...change.students.remove, ...change.students.add, ...change.coteachers.add]) } })
      await seatPeople(connection, row, { students: { add: [], remove: change.students.remove }, coteachers: { add: [], remove: leaving } })
      await classes.updateOne({ _id: row._id }, { $set: { ...change.set, studentIds, coTeacherIds, ...countLeft(row, [...change.students.remove, ...change.coteachers.remove], runAt) } })
      if (change.set.name && row.projectId) await projects.updateOne({ _id: row.projectId }, { $set: { name: change.set.name } })
      row = await classes.findOne({ _id: row._id })
      if (!row.projectId) {
        // a closed class never opened (its teacher had not signed in before the term ended) stays unopened: no project, nobody seated
        if (closed) continue
        await openClass(connection, row)
        continue
      }
      if (!moves) continue
      await seatPeople(connection, row, { students: { add: change.students.add, remove: [] }, coteachers: { add: change.coteachers.add, remove: [] } })
      // what an earlier run left unfinished is for openClass, after this
      if (!unfinished) await classes.updateOne({ _id: row._id }, { $unset: { seating: '' } })
    }
    for (const externalId of plan.classes.restore) {
      // marked as a class being opened is: its people get their places again, now or at the next sync (unopened)
      const row = await classes.findOne({ connectionId: connection._id, externalId })
      if (row) await classes.updateOne({ _id: row._id }, { $set: { archivedAt: null, ...(row.projectId && { seating: Array.isArray(row.hadPlace) ? seatingWith(row, row.hadPlace) : true }) }, $unset: { gone: '', hadPlace: '' } })
    }
    for (const externalId of plan.classes.archive) {
      const row = await classes.findOne({ connectionId: connection._id, externalId })
      if (row) await closeClass(connection, row, runAt, gone)
    }
  }

  // ---------- a sync ----------

  /**
   * One run: read the source, map, reconcile, write. A failed read archives nothing.
   *   roster   an already-read canonical roster (a CSV upload), or null to read the source
   * → { runId, ok, changes, counts }
   */
  /** What a stopped sync left out, written on the rows it is about, so confirming it does exactly that and reads nothing again. */
  async function holdBack(connection, stop, { runAt, full }) {
    const same = connection.stopped?.key === stop.key
    if (!same) {
      await clearHeld(connection)
      await inGroups(stop.removals.people, (externalId) => identities.updateOne({ connectionId: connection._id, externalId }, { $set: { leaving: stop.key } }))
      await inGroups(stop.removals.classes, ({ externalId, ...rest }) => classes.updateOne({ connectionId: connection._id, externalId }, { $set: { leaving: { key: stop.key, ...rest } } }))
    }
    const stopped = { key: stop.key, at: same ? connection.stopped.at : runAt, readAt: runAt, full, people: stop.people, of: stop.of, recent: stop.recent, classCount: stop.classes.length, classes: stop.classes.slice(0, STOPPED_SHOWN).map(({ name, people }) => ({ name, people })) }
    await connections.updateOne({ _id: connection._id }, { $set: { stopped } })
    return { ...connection, stopped }
  }
  const clearMark = (connection, mark) => Promise.all([identities, classes].map((rows) => rows.updateMany({ connectionId: connection._id, [mark]: { $exists: true } }, { $unset: { [mark]: '' } })))
  const clearHeld = (connection) => clearMark(connection, 'leaving')
  /** Nothing waits any more: confirmed, or the roster lists its people again. */
  async function letGo(connection) {
    await clearHeld(connection)
    await clearMark(connection, 'putBack')
    await connections.updateOne({ _id: connection._id }, { $unset: { stopped: '' } })
  }
  /** What waits, worked out again from the rows as they are now; null once nothing does. */
  async function heldNow(connection) {
    const rows = { identities: await identityRows(connection._id), classes: await classes.find({ connectionId: connection._id }).toArray() }
    return stopOf({ plan: heldPlan(rows, connection.stopped.key), ...rows, now: now(), held: connection.stopped.key })
  }

  /** Whoever oversees the roster says the change that waits is right (a real end of term): that one change is done, no other. */
  async function confirmRemoval(principal, connectionId, key) {
    await person(principal)
    const found = await connectionFor(principal, connectionId, { toAnswer: true })
    return oneAtATime(found, async (connection) => {
      if (connection.status === 'disconnected') refuse(409, 'disconnected', 'This school connection is disconnected.')
      const { stopped } = connection
      if (!stopped) refuse(409, 'nothing_waits', 'Nothing waits for you here any more.')
      if (stopped.key !== key) refuse(409, 'roster_changed', ROSTER_CHANGED)
      if (!stopped.confirmed) {
        const stop = await heldNow(connection)
        if (stop?.key !== key) {
          if (stop) await holdBack(connection, stop, { runAt: stopped.readAt, full: stopped.full })
          else await letGo(connection)
          refuse(409, 'roster_changed', ROSTER_CHANGED)
        }
        // written first: one that stops half way is finished by the next try, sync or sweep
        stopped.confirmed = { at: at(), userId: principal.userId }
        await connections.updateOne({ _id: connection._id }, { $set: { stopped } })
      }
      return connectionView(await finishRemoval(connection), null)
    })
  }
  /** Does what a person confirmed. Each step can run again, and the mark goes last. → the connection after it */
  async function finishRemoval(connection) {
    const { stopped } = connection
    const { at: runAt, userId } = stopped.confirmed
    const gone = { at: runAt, by: 'person' }
    const plan = heldPlan({ identities: await identityRows(connection._id), classes: await classes.find({ connectionId: connection._id }).toArray() }, stopped.key)
    // the teacher the roster names has the class, no place beside it
    for (const { set, coteachers } of plan.classes.update) if (set.primaryTeacherId) coteachers.remove.push(set.primaryTeacherId)
    try {
      await applyPeople(connection, plan, { people: [], schools: [], terms: [] }, runAt, { whole: false, gone })
      await applyClasses(connection, plan, runAt, { gone })
      // a person has read the roster now: the count starts again
      await clearMark(connection, 'left')
      await handOverClasses(connection)
      await settleTeams(connection._id)
    } finally {
      await applyUnder13(connection)
      await setClassBands(connection)
    }
    const last = (await runs.find({ connectionId: connection._id }).toArray()).sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0]
    await runs.insertOne({ _id: io.newId(), connectionId: connection._id, trigger: 'confirm', startedAt: runAt, finishedAt: at(), ok: true, counts: { ...last?.counts, archived: plan.people.archive.length + plan.classes.archive.length } })
    await connections.updateOne({ _id: connection._id }, { $set: { lastOkAt: stopped.readAt, lastError: null, ...(stopped.full && { lastFullSyncAt: stopped.readAt }) } })
    await letGo(connection)
    await record({ action: 'roster.synced', actor: { kind: 'person', userId }, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { source: connection.source, mode: 'confirmed', count: stopped.people, outcome: 'ok' } })
    return connections.findOne({ _id: connection._id })
  }

  /**
   * Who has lost their place here and is still kept, in groups: those that went at the same moment, by one sync. waits: nobody
   * has said they may go (an uploaded file left them out, or they were archived with no word of who said so), so nothing
   * deletes them. deleting: a person said so, and their 30 days run. → [{ kind, on, people: [row], classes: [row] }], oldest first
   */
  async function goneGroups(connection) {
    if (connection.source === 'manual' || connection.status === 'deleted') return []
    const unknown = unsaid(connection)
    if (connection.status === 'disconnected' && !unknown) return []
    const groups = new Map()
    const put = (row, list, on) => {
      const kind = row.gone ? 'deleting' : 'waits'
      const name = `${kind} ${new Date(on).valueOf()} ${row.gone ? new Date(row.gone.at).valueOf() : ''}`
      if (!groups.has(name)) groups.set(name, { kind, on: new Date(on), people: [], classes: [] })
      groups.get(name)[list].push(row)
    }
    const people = await identityRows(connection._id)
    // a student somebody called new has a line of their own while that can be taken back (saidNew), and the account closed as
    // two were put together is nobody who left
    const apart = new Set([...(await afterAll.open(connection, people)).values()].map(({ left }) => left._id))
    for (const row of people) {
      if (row.source === 'manual' || row.tombstone || row.gone?.by === 'sync' || row.joined || apart.has(row._id)) continue
      // of a district nobody said has left, only those who went with it: who had gone before is asked once it is connected again
      if (unknown ? !row.archivedAt : row.archivedAt) put(row, 'people', row.archivedAt || connection.disconnectedAt)
    }
    for (const row of await classes.find({ connectionId: connection._id }).toArray()) {
      if (row.gone?.by === 'sync') continue
      const past = connection.source === 'csv' && row.readOnly && !row.putBack && row.deleteDueAt
      if (unknown && !(row.archivedAt && new Date(row.archivedAt) >= new Date(connection.disconnectedAt))) continue
      if (row.archivedAt || past) put(row, 'classes', unknown ? connection.disconnectedAt : row.archivedAt || past)
    }
    return [...groups.values()].sort((a, b) => a.on - b.on)
  }
  const goneKey = ({ people, classes: list }) => hashOf(io.codeKey, 'gone', [...people, ...list].map((row) => row._id).sort().join(' '))
  /** Whether what they had in the team beside their class still comes back with them (LEFT_DAYS): someone confirms while it does, or it is over. */
  const sharesBack = ({ on, people, classes: list }) => {
    const over = new Date(on).valueOf() + LEFT_DAYS * DAY_MS
    const confirmed = [...people, ...list][0].gone?.at
    return now() < (confirmed && new Date(confirmed) < over ? new Date(confirmed).valueOf() + LEFT_DAYS * DAY_MS : over)
  }
  /** What the Classes page says of them: { waiting?, deleting? }, lists of { key, on (gone since, or deleted from), peopleCount, people: [name], classCount, classes: [name] }. */
  async function goneView(connection) {
    const view = (group) => ({
      key: goneKey(group), on: (group.kind === 'waits' ? group.on : new Date(deletesAt([...group.people, ...group.classes][0], connection))).toISOString(),
      peopleCount: group.people.length, people: group.people.slice(0, STOPPED_SHOWN).map((row) => [row.first, row.last].filter(Boolean).join(' ')),
      sharesBack: sharesBack(group),
      classCount: group.classes.length, classes: group.classes.slice(0, STOPPED_SHOWN).map((row) => row.name),
    })
    const groups = await goneGroups(connection)
    const of = (kind) => groups.filter((group) => group.kind === kind).map(view)
    const [waiting, deleting] = [of('waits'), of('deleting')]
    return { ...(waiting.length && { waiting }), ...(deleting.length && { deleting }) }
  }
  /** One of those groups, exactly as it was shown, for someone who may answer. */
  async function answerGone(principal, connectionId, key, mode, fn) {
    await person(principal)
    const found = await connectionFor(principal, connectionId, { toAnswer: true })
    return oneAtATime(found, async (connection) => {
      const group = (await goneGroups(connection)).find((one) => goneKey(one) === key)
      if (!group) refuse(409, 'roster_changed', ROSTER_CHANGED)
      const more = await fn(connection, group)
      await record({ action: 'roster.synced', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { source: connection.source, mode, count: group.people.length + group.classes.length, outcome: 'ok' } })
      return { ...connectionView((await connections.findOne({ _id: connection._id })), null), ...more }
    })
  }
  /** They may go: their 30 days start now. */
  const confirmGone = (principal, connectionId, key) => answerGone(principal, connectionId, key, 'confirmed', async (connection, { people, classes: list }) => {
    const lists = new Set([...people.map((row) => row.externalId), ...list.flatMap((row) => [...(row.studentIds || []), ...(row.coTeacherIds || [])])])
    const orgIds = [...new Set((await classes.find({ connectionId: connection._id }).toArray()).map((row) => row.orgId).filter(Boolean))]
    const until = new Date(now() + LEFT_DAYS * DAY_MS)
    await inGroups([...(await userIdsOf(connection, [...lists])).values()].filter((row) => row.userId), (row) => io.extendLeft?.(row.userId, orgIds, until))
    if (unsaid(connection)) {
      await connections.updateOne({ _id: connection._id }, { $set: { disconnectedBy: 'person', disconnectedAt: at() } })
      return
    }
    const gone = { at: at(), by: 'person' }
    await inGroups(people, (row) => identities.updateOne({ _id: row._id }, { $set: { gone } }))
    await inGroups(list, (row) => classes.updateOne({ _id: row._id }, { $set: { gone } }))
  })
  /**
   * They went by mistake: their sign-in, places, roles and work again, now. A roster that still leaves them out takes nobody
   * of them out again by itself (putBack, stop.mjs). → { unplaced: [name] }: the students no class is known for, who wait for the roster to say.
   */
  const putBack = (principal, connectionId, key) => answerGone(principal, connectionId, key, 'putBack', async (was, { people, classes: list }) => {
    let connection = was
    if (unsaid(connection)) connection = await reconnect(connection, { kind: 'person', userId: principal.userId })
    await inGroups(people, (row) => identities.updateOne({ _id: row._id }, { $set: { putBack: true } }))
    await inGroups(list, (row) => classes.updateOne({ _id: row._id }, { $set: { putBack: true }, ...(!row.archivedAt && { $unset: { gone: '' } }) }))
    // the lists first, each marked, so whatever stops half way is finished by the next sync or sweep (unopened)
    const places = new Map()
    const unplaced = []
    const unsure = []
    const lists = new Set(list.flatMap((row) => row.studentIds || []))
    const nameOf = (row) => [row.first, row.last].filter(Boolean).join(' ')
    for (const row of people) {
      const mine = await placesOf(connection, row)
      if (!mine.length && row.role === 'student' && !lists.has(row.externalId)) unplaced.push(nameOf(row))
      else if (await mayHaveMore(connection, row, [...mine, ...list.filter((cls) => (cls.studentIds || []).includes(row.externalId))])) unsure.push(nameOf(row))
      for (const { externalId, as, noPlace } of mine) places.set(externalId, [...(places.get(externalId) || []), { id: row.externalId, as, noPlace }])
    }
    for (const [externalId, back] of places) {
      const row = await classes.findOne({ connectionId: connection._id, externalId })
      if (!row) continue
      const ids = (as, there = []) => [...there, ...back.filter((one) => one.as === as && !there.includes(one.id)).map((one) => one.id)]
      const seats = back.filter((one) => !one.noPlace).map((one) => one.id)
      await classes.updateOne({ _id: row._id }, { $set: {
        studentIds: ids('student', row.studentIds), coTeacherIds: ids('coteacher', row.coTeacherIds), putBack: true,
        ...(row.projectId && !row.archivedAt && { seating: seatingWith(row, seats) }),
        ...(row.archivedAt && Array.isArray(row.hadPlace) && { hadPlace: [...new Set([...row.hadPlace, ...seats])] }),
      } })
    }
    const none = { create: [], update: [], archive: [], blocked: [] }
    await applyClasses(connection, { classes: { ...none, restore: list.filter((row) => row.archivedAt).map((row) => row.externalId) } }, at())
    await applyPeople(connection, { people: { ...none, restore: people.filter((row) => row.archivedAt).map((row) => row.externalId) } }, { people: [], schools: [], terms: [] }, at(), { whole: false })
    try {
      for (const row of await unopened(connection)) await openClass(connection, row)
      await handOverClasses(connection)
      await settleTeams(connection._id)
    } finally {
      await applyUnder13(connection)
      await setClassBands(connection)
    }
    return { unplaced, unsure }
  })
  /** The open classes that list someone, and the ones they were in as they left: written on their row, or, on a row without them, the ones that hold work of theirs put aside. */
  async function placesOf(connection, row) {
    const listed = (await classes.find({ connectionId: connection._id, archivedAt: null, $or: [{ studentIds: row.externalId }, { coTeacherIds: row.externalId }] }).toArray())
      .map((cls) => ({ externalId: cls.externalId, as: (cls.studentIds || []).includes(row.externalId) ? 'student' : 'coteacher' }))
    const before = row.wasIn || (await classesOfWork(connection, row))
    return [...listed, ...before.filter((one) => !listed.some((other) => other.externalId === one.externalId))]
  }
  /** Whether a student nobody wrote the classes of (wasIn) may have been in another one: their teams have more of this roster's classes than were found. */
  async function mayHaveMore(connection, row, found) {
    if (row.wasIn || !row.archivedAt || !row.userId || row.role !== 'student') return false
    const user = await users.findOne({ _id: row.userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
    const orgIds = user ? membershipsOf(user).filter((m) => m.via === 'roster').map((m) => m.orgId) : []
    return (await classes.find({ connectionId: connection._id, orgId: { $in: orgIds } }).toArray()).some((cls) => !found.some((one) => one.externalId === cls.externalId))
  }
  async function classesOfWork(connection, row) {
    if (!row.archivedAt || !row.userId || row.role !== 'student') return []
    const holding = slates ? [...new Set((await slates.find({ userId: row.userId, projectId: { $ne: null } }, { projection: { projectId: 1 } }).toArray()).map((slate) => slate.projectId))] : []
    const aside = holding.length ? await projects.find({ _id: { $in: holding }, 'managedBy.key': LEFT_KEY }).toArray() : []
    const there = aside.length ? await classes.find({ connectionId: connection._id, projectId: { $in: aside.map((folder) => folder.rootId) } }).toArray() : []
    // a team the roster took them out of, with one class of this roster: that one. With more, nothing says which
    const user = await users.findOne({ _id: row.userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
    for (const { orgId } of user ? membershipsOf(user).filter((m) => m.disabled && m.via === 'roster') : []) {
      const its = await classes.find({ connectionId: connection._id, orgId }).toArray()
      if (its.length === 1 && !there.some((cls) => cls._id === its[0]._id)) there.push(its[0])
    }
    return there.map(({ externalId }) => ({ externalId, as: 'student' }))
  }

  async function run(connection, { roster = null, trigger = 'schedule', actor = { kind: 'system' } } = {}) {
    if (connection.status === 'disconnected') refuse(409, 'disconnected', 'This school connection is disconnected.')
    const runId = io.newId()
    const runAt = at()
    await runs.insertOne({ _id: runId, connectionId: connection._id, trigger, startedAt: runAt, ok: null })
    let read = roster
    let error = null
    try {
      if (!read) read = await readSource(connection)
    } catch (e) {
      error = e
    }
    if (error) {
      const code = error instanceof RosterError ? error.code : 'roster_failed'
      await runs.updateOne({ _id: runId }, { $set: { ok: false, finishedAt: at(), error: code } })
      await connections.updateOne({ _id: connection._id }, { $set: { lastRunAt: runAt, lastError: code } })
      if (code === 'clever_disconnected') await connections.updateOne({ _id: connection._id, status: { $ne: 'disconnected' } }, { $set: { status: 'lost' } })
      await record({ action: 'roster.synced', actor, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { source: connection.source, outcome: code } })
      return { runId, ok: false, error: code, changes: 0 }
    }
    try {
      return await oneAtATime(connection, (current) => {
        // disconnected while this run read the source or waited: nothing comes back
        if (current.status === 'disconnected') refuse(409, 'disconnected', 'This school connection is disconnected.')
        return apply(current, read, { runId, runAt, actor })
      })
    } catch (e) {
      if (['syncing', 'disconnected', 'not_found'].includes(e?.code)) await runs.updateOne({ _id: runId }, { $set: { ok: false, finishedAt: at(), error: e.code } })
      throw e
    }
  }

  /** What a run does with the roster it read, while no other run of this connection does. */
  async function apply(current, read, { runId, runAt, actor }) {
    let connection = current
    // the schools' age bands as they are now: one may have been set while the source was read
    const schoolBands = (await connections.findOne({ _id: connection._id }))?.schoolBands || {}
    const mapped = mapRoster(read, { districtId: connection.districtId, schoolBands, fullNames: connection.fullNames === true })
    if (connection.scope === 'teacher') ownClasses(mapped, connection)
    // a read that did not get a whole list of the source (its end never came, or the vendor answered 404) is partial: it adds
    // and changes, but removes nobody and is not a full sync. The next sync reads from the last one that was whole.
    const partial = Number(read.skipped) > 0
    const whole = !partial && mapped.mode !== 'delta'
    // a list with no students in any class is no word that anyone is gone (retention.mjs confirmedGone)
    const full = whole && mapped.classes.some((cls) => cls.studentIds.length > 0)
    // a confirmed change that stopped half way is finished before anything else
    if (connection.stopped?.confirmed) connection = await finishRemoval(connection)
    const held = { identities: await identityRows(connection._id), classes: await classes.find({ connectionId: connection._id }).toArray() }
    const waits = connection.stopped?.key || null
    let plan = reconcile({ mapped, ...held, ok: !partial })
    if (waits && !whole) plan = withHeld(plan, heldPlan(held, waits), mapped, held.classes, now())
    // too many people out at once: this sync takes nobody out, and what it left out waits for a person (confirmRemoval)
    const stop = stopOf({ plan, ...held, now: now(), held: waits })
    if (stop) plan = reconcile({ mapped, ...held, ok: !partial, hold: stop.removals })
    if (stop) connection = await holdBack(connection, stop, { runAt, full: whole ? full : connection.stopped?.full === true })
    else if (whole || waits) await letGo(connection)
    const gone = connection.source === 'csv' ? null : { at: runAt, by: 'sync' }
    try {
      await applyPeople(connection, plan, mapped, runAt, { whole: whole && !stop, gone })
      await applyClasses(connection, plan, runAt, { gone })
      for (const row of await classes.find({ connectionId: connection._id, readOnly: true, archivedAt: null }).toArray()) if (termCurrent(row.term, now())) await reopenTerm(row)
      for (const row of await unopened(connection)) await openClass(connection, row)
      await handOverClasses(connection)
      await settleTeams(connection._id)
    } finally {
      // a school set to under 13 while this ran is under 13 still, and even when a step above failed: a class code never
      // outlasts the grades it was made for
      await applyUnder13(connection)
      await setClassBands(connection)
    }
    const counts = {
      classes: mapped.classes.length, people: mapped.people.length, made: plan.people.create.length + plan.classes.create.length,
      changed: plan.people.update.length + plan.classes.update.length, archived: plan.people.archive.length + plan.classes.archive.length,
      restored: plan.people.restore.length + plan.classes.restore.length, blocked: plan.people.blocked.length, noTeacher: mapped.skipped.noTeacher, dropped: mapped.skipped.guardians,
    }
    if (stop) {
      // the numbers, with the people who came in meanwhile
      const seen = await heldNow(connection)
      if (seen && seen.key !== stop.key) await holdBack(connection, seen, { runAt, full: connection.stopped.full })
      // not a sync that went well: the next one reads from the last that did
      await runs.updateOne({ _id: runId }, { $set: { ok: false, finishedAt: at(), counts, error: STOPPED } })
      await connections.updateOne({ _id: connection._id }, { $set: { lastRunAt: runAt, lastError: STOPPED, status: 'active' }, ...(!partial && { $unset: { partialSince: '' } }) })
      await record({ action: 'roster.synced', actor, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { source: connection.source, mode: mapped.mode, count: plan.changes, outcome: STOPPED } })
      io.log?.(`roster ${connection._id}: a sync would take ${stop.people} of ${stop.of} people out of ${stop.classes.length} classes; it waits for whoever oversees the roster`)
      return { runId, ok: false, error: STOPPED, changes: plan.changes, counts }
    }
    await runs.updateOne({ _id: runId }, { $set: { ok: true, finishedAt: at(), counts, mode: partial ? 'partial' : mapped.mode } })
    await connections.updateOne({ _id: connection._id }, { $set: { lastRunAt: runAt, ...(!partial && { lastOkAt: runAt }), lastError: partial ? 'roster_partial' : null, ...(full && { lastFullSyncAt: runAt }), ...(partial && { partialSince: connection.partialSince || runAt }), status: 'active' }, ...(!partial && { $unset: { partialSince: '' } }) })
    await record({ action: 'roster.synced', actor, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { source: connection.source, mode: mapped.mode, count: plan.changes, outcome: 'ok' } })
    return { runId, ok: true, changes: plan.changes, counts }
  }

  // A teacher's own upload: the uploader is the primary teacher of every class in it; nobody else teaches there.
  // Only the students of those classes are kept: no other teacher's or admin's details.
  function ownClasses(mapped, connection) {
    mapped.classes = mapped.classes.slice(0, ROSTER_LIMITS.classesPerTeacher).map((cls) => ({ ...cls, primaryTeacherId: connection.ownerExternalId, coTeacherIds: [] }))
    const students = new Set(mapped.classes.flatMap((cls) => cls.studentIds))
    mapped.people = mapped.people.filter((p) => p.role === 'student' && students.has(p.externalId))
    return mapped
  }

  async function readSource(connection) {
    const secret = connection.secret && io.open ? io.open({ ownerType: 'roster', ownerId: connection._id, provider: connection.source }, connection.secret) : null
    if (connection.source === 'oneroster') {
      // a delta reads from the last run that finished (a failed run's time would skip what changed before it),
      // and a full read comes at least weekly: a record a server drops without marking it deleted only goes then
      const fullDue = !connection.lastFullSyncAt || new Date(connection.lastFullSyncAt).valueOf() + 7 * DAY_MS <= now()
      const since = connection.deltas && !fullDue ? connection.lastOkAt || connection.lastFullSyncAt : null
      return io.readers.oneroster(connection, secret).read({ since })
    }
    if (connection.source === 'clever') return io.readers.clever(connection, secret).read()
    if (connection.source === 'classlink') return io.readers.classlink(connection).read({})
    refuse(400, 'roster_upload', 'Upload the roster file again to update it.')
    return null
  }

  // ---------- connections ----------

  /** A district admin's OneRoster REST feed: probe it, seal the secret, run a full sync. */
  async function connectOneRoster(principal, { baseUrl, clientId, clientSecret, tokenUrl = null, auth = 'oauth2', name = '' }) {
    const user = await person(principal)
    if (user.classroom?.student) refuse(403, 'forbidden', 'Student accounts cannot connect a school.')
    await requireSchoolAdmin(user)
    if (!io.seal) refuse(503, 'unavailable', 'Set SLATEBOX_KEY_ENCRYPTION_KEY on this server to store school connection secrets.')
    if (!['oauth2', 'oauth1'].includes(auth)) refuse(400, 'invalid_request', 'auth is oauth2 or oauth1.')
    const own = await ownSignInProblem(user._id, [{ value: clientId, label: 'client id' }, { value: clientSecret, label: 'client secret' }])
    if (own) refuse(400, 'invalid_request', own)
    const probe = io.readers.oneroster({ credentials: { baseUrl, clientId, tokenUrl, auth } }, clientSecret)
    const version = await probe.probe()
    const _id = io.newId()
    const connection = {
      _id, source: 'oneroster', districtId: `or:${_id}`, name: titleOf(name) || 'School roster', scope: 'district', status: 'active',
      ownerUserId: user._id, adminUserIds: [], credentials: { baseUrl, clientId, tokenUrl, auth, version },
      secret: io.seal({ ownerType: 'roster', ownerId: _id, provider: 'oneroster' }, clientSecret),
      policy: { agents: [], groupWork: false, locked: true }, schoolBands: {}, retentionDays: RETENTION_DAYS, deltas: true,
      createdAt: at(), createdBy: user._id,
    }
    await connections.insertOne(connection)
    await record({ action: 'roster.connected', actor: { kind: 'person', userId: user._id }, target: { type: 'connection', id: _id, name: connection.name }, details: { source: 'oneroster', protocol: `oneroster-${version}` } })
    const result = await run(connection, { trigger: 'connect', actor: { kind: 'person', userId: user._id } })
    return { connectionId: _id, version, ...result }
  }

  /**
   * A OneRoster CSV zip: a district admin's (the whole district) or a teacher's (their own classes).
   *   connectionId  an existing CSV connection to update, or none to make one
   *   scope         'district' or 'teacher'
   */
  async function importCsv(principal, { bytes, connectionId = null, scope = 'teacher', name = '' }) {
    const user = await person(principal)
    // a student account makes no classes (and so no team) from a file either
    if (user.classroom?.student) refuse(403, 'forbidden', 'Student accounts cannot make classes.')
    const { roster } = io.readers.csv(bytes)
    let connection
    if (connectionId) {
      connection = await connectionFor(principal, connectionId)
      if (connection.source !== 'csv') refuse(400, 'invalid_request', 'That connection is not a file upload.')
      if ((connection.scope || 'district') !== 'teacher') await requireSchoolAdmin(user)
    } else {
      if (!['district', 'teacher'].includes(scope)) refuse(400, 'invalid_request', 'scope is district or teacher.')
      if (scope === 'district') await requireSchoolAdmin(user)
      const _id = io.newId()
      connection = {
        _id, source: 'csv', districtId: `csv:${_id}`, name: titleOf(name) || (scope === 'teacher' ? 'My roster file' : 'School roster file'), scope, status: 'active',
        ownerUserId: user._id, adminUserIds: [], policy: { agents: [], groupWork: false, locked: scope === 'district' }, schoolBands: {}, retentionDays: RETENTION_DAYS,
        createdAt: at(), createdBy: user._id,
      }
      if (scope === 'teacher') {
        // the uploader is the teacher of every class in the file
        connection.ownerExternalId = `teacher:${user._id}`
        await connections.insertOne(connection)
        // source 'manual': the uploader, never archived by a sync of their own file
        await identities.insertOne({ _id: io.newId(), connectionId: _id, source: 'manual', districtId: connection.districtId, externalId: connection.ownerExternalId, role: 'teacher', first: namePart(user?.profile?.firstName), last: namePart(user?.profile?.lastName), email: null, userId: user._id, createdByRoster: false, createdAt: at() })
      } else await connections.insertOne(connection)
      await record({ action: 'roster.connected', actor: { kind: 'person', userId: user._id }, target: { type: 'connection', id: _id, name: connection.name }, details: { source: 'csv', scope } })
    }
    const result = await run(connection, { roster, trigger: 'upload', actor: { kind: 'person', userId: user._id } })
    return { connectionId: connection._id, ...result }
  }

  /** Sync now (a person who oversees the connection). */
  async function syncNow(principal, connectionId) {
    const connection = await connectionFor(principal, connectionId)
    // a feed a person connected re-reads the district (and makes staff accounts): still a verified school admin's
    if (connection.source === 'oneroster' && (connection.scope || 'district') !== 'teacher') await requireSchoolAdmin(await person(principal))
    return run(connection, { trigger: 'now', actor: { kind: 'person', userId: principal.userId } })
  }

  function connectionView(row, lastRun) {
    return {
      connectionId: row._id,
      source: row.source,
      sourceLabel: SOURCE_LABELS[row.source],
      name: row.name || SOURCE_LABELS[row.source],
      scope: row.scope || 'district',
      status: row.status,
      schools: (row.schools || []).map((s) => ({ schoolId: s.externalId, name: s.name, band: row.schoolBands?.[schoolKey(s.externalId)]?.band || null })),
      lastRunAt: row.lastRunAt ? new Date(row.lastRunAt).toISOString() : null,
      lastError: row.lastError || null,
      lastRun: lastRun ? { ok: lastRun.ok === true, counts: lastRun.counts || null, error: lastRun.error || null, finishedAt: lastRun.finishedAt ? new Date(lastRun.finishedAt).toISOString() : null } : null,
      policy: { agents: row.policy?.agents || [], groupWork: row.policy?.groupWork === true, locked: row.policy?.locked !== false, studentSignIn: row.policy?.studentSignIn === true, certificateMoves: row.policy?.certificateMoves === true },
      retentionDays: row.retentionDays || RETENTION_DAYS,
      ...(row.stopped && row.status !== 'disconnected' && { stopped: { key: row.stopped.key, at: new Date(row.stopped.at).toISOString(), people: row.stopped.people, of: row.stopped.of, recent: row.stopped.recent || 0, classCount: row.stopped.classCount, classes: row.stopped.classes } }),
      ...(row.partialSince && row.status !== 'disconnected' && { partialSince: new Date(row.partialSince).toISOString() }),
      disconnectedAt: row.disconnectedAt ? new Date(row.disconnectedAt).toISOString() : null,
      deleteAfter: row.disconnectedAt && !unsaid(row) ? new Date(new Date(row.disconnectedAt).valueOf() + RETENTION_DAYS * DAY_MS).toISOString() : null,
    }
  }

  /** The school connections the person oversees, each with its last run (counts and error codes only). */
  async function status(principal, { connectionId = null } = {}) {
    await person(principal)
    const rows = connectionId
      ? [await connectionFor(principal, connectionId)]
      : await overseen(principal.userId)
    const out = []
    for (const row of rows) {
      const last = (await runs.find({ connectionId: row._id }).toArray()).sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0]
      const full = await identities.find({ connectionId: row._id, teamsFull: true }).toArray()
      out.push({ ...connectionView(row, last), ...(full.length && { teachersFull: full.map((p) => [p.first, p.last].filter(Boolean).join(' ')) }), ...(await goneView(row)), ...(await heldView(row)), ...(await namesView(row, principal.userId)), ...(await saidNewView(row)) })
    }
    return { connections: out }
  }

  /** For this server's administrator, on the Classes page: the rosters nobody oversees where something waits for an answer. Anyone else has none. */
  async function unattendedRosters(principal) {
    if (!principal?.userId || !(await io.isServerAdmin?.(principal.userId))) return []
    const out = []
    for (const row of await connections.find({ source: { $ne: 'manual' }, status: { $ne: 'deleted' } }).toArray()) {
      if ((await oversees(row, principal.userId)) || !(await unattended(row))) continue
      const view = { ...connectionView(row, null), ...(await goneView(row)), ...(await heldView(row)), ...(await namesView(row)) }
      if (view.stopped || view.waiting || view.unattendedClasses || view.renumbered || view.asks || view.staffRenumbered || view.staffAsks) out.push(view)
    }
    return out
  }

  /**
   * Disconnect: roster students lose access at once, deletion is scheduled 30 days later, and the
   * district can export everything until then. Teacher and admin accounts stay.
   */
  async function disconnect(principal, connectionId) {
    const connection = await connectionFor(principal, connectionId)
    return disconnectConnection(connection, { kind: 'person', userId: principal.userId })
  }

  const disconnectConnection = (connection, actor, still, by) => oneAtATime(connection, (current) => (still && !still(current) ? null : endConnection(current, actor, by)))

  /** Closes every class a disconnected roster still has open. Run again (the daily sweep does), it finishes one that stopped. */
  async function closeClasses(connection, when) {
    for (const row of await classes.find({ connectionId: connection._id, archivedAt: null }).toArray()) await closeClass(connection, row, when)
    await settleTeams(connection._id)
  }

  async function endConnection(connection, actor, by = actor.kind === 'person' ? 'person' : 'vendor') {
    if (connection.status === 'disconnected') return connectionView(connection, null)
    const when = at()
    for (const row of await identityRows(connection._id)) {
      if (row.role === 'student' && row.userId) {
        if (await updateStudentAccount(row, { $set: { 'classroom.archivedAt': when } })) await io.endSessions?.(row.userId)
      }
    }
    await closeClasses(connection, when)
    // the connection says so last: one that stops half way is done again
    await letGo(connection)
    await connections.updateOne({ _id: connection._id }, { $set: { status: 'disconnected', disconnectedAt: when, disconnectedBy: by }, $unset: { secret: '' } })
    await record({ action: 'roster.disconnected', actor, target: { type: 'connection', id: connection._id, name: connection.name }, details: { source: connection.source, retentionDays: RETENTION_DAYS } })
    return connectionView({ ...connection, status: 'disconnected', disconnectedAt: when }, null)
  }

  /** The classroom policy a district sets for its teachers' classes; locked means teachers cannot loosen it. */
  async function setPolicy(principal, connectionId, { agents, groupWork, locked, retentionDays, studentSignIn, certificateMoves }) {
    // certificate moves are a person's decision at the school, in the app (setCertificateMoves): nothing changes here
    if (certificateMoves !== undefined) refuse(403, 'app_only', 'Turn this on in the roster settings in Slatebox.')
    const connection = await connectionFor(principal, connectionId)
    const set = {}
    if (agents !== undefined) set['policy.agents'] = [...new Set(agents)].slice(0, 20)
    if (groupWork !== undefined) set['policy.groupWork'] = groupWork === true
    if (locked !== undefined) set['policy.locked'] = locked === true
    if (studentSignIn !== undefined) {
      // the district decides: a teacher's own roster (typed names, their own file) never turns it on
      if (studentSignIn === true && (connection.scope || 'district') !== 'district') refuse(403, 'district_only', 'Only a school district\'s roster can let students link Google or Microsoft sign-in.')
      set['policy.studentSignIn'] = studentSignIn === true
    }
    if (retentionDays !== undefined) {
      if (!Number.isInteger(retentionDays) || retentionDays < RETENTION_DAYS || retentionDays > 3650) refuse(400, 'invalid_request', `Retention is ${RETENTION_DAYS} to 3650 days.`)
      set.retentionDays = retentionDays
    }
    await connections.updateOne({ _id: connection._id }, { $set: set })
    // a student's account follows the district's switches: its agent features, and Google or Microsoft sign-in (13 and over)
    const follow = {
      ...(agents !== undefined && { 'classroom.agents': set['policy.agents'] }),
      ...(studentSignIn !== undefined && { 'classroom.signIn': set['policy.studentSignIn'] }),
    }
    if (Object.keys(follow).length) {
      for (const row of await identityRows(connection._id)) if (row.role === 'student' && row.userId) await updateStudentAccount(row, { $set: follow })
    }
    await record({ action: 'roster.policyChanged', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name }, details: { scope: 'classroom' } })
    return connectionView((await connections.findOne({ _id: connection._id })), null)
  }

  /**
   * The school's switch "Students 13 and older may move their certificates to a personal account" (off at first),
   * set by a person at the school in the app only (actions/learn-certificate-move.mjs rosters.setCertificateMoves): it
   * decides that student records may leave the school's control. A teacher's own roster has no school to decide it.
   * The move itself reads the roster's switch (learn/meteor.js schoolOf), so turning it off counts at once; the
   * students' accounts follow it for My learning. The log names who did it and which way, never a student.
   */
  async function setCertificateMoves(principal, connectionId, { on }) {
    if (typeof on !== 'boolean') refuse(400, 'invalid_request', 'on is true or false.')
    const connection = await connectionFor(principal, connectionId)
    if (on && (connection.scope || 'district') !== 'district') refuse(403, 'district_only', 'Only a school district\'s roster can let students move their certificates.')
    await connections.updateOne({ _id: connection._id }, { $set: { 'policy.certificateMoves': on } })
    for (const row of await identityRows(connection._id)) if (row.role === 'student' && row.userId) await updateStudentAccount(row, { $set: { 'classroom.moves': on } })
    await record({ action: 'roster.certificateMovesChanged', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name }, details: { mode: on ? 'on' : 'off' } })
    return connectionView((await connections.findOne({ _id: connection._id })), null)
  }

  /**
   * A school's age band, set by a district admin with a reason (audited). Under 13 applies at once: to the school's
   * students, their accounts and their classes, whose class codes stop. 13 and over, or back to grade levels, is worked
   * out by the next sync, which reads every grade.
   */
  async function setSchoolBand(principal, connectionId, { schoolId, band, reason }) {
    const connection = await connectionFor(principal, connectionId)
    if (!(connection.schools || []).some((s) => s.externalId === schoolId)) refuse(404, 'not_found', 'There is no such school in this connection.')
    if (band !== null && !['13-17', 'under13'].includes(band)) refuse(400, 'invalid_request', 'band is 13-17, under13 or null.')
    if (band !== null && (typeof reason !== 'string' || reason.trim().length < 3)) refuse(400, 'invalid_request', 'Say why (for the audit log).')
    const key = `schoolBands.${schoolKey(schoolId)}`
    if (band === null) await connections.updateOne({ _id: connection._id }, { $unset: { [key]: '' } })
    else await connections.updateOne({ _id: connection._id }, { $set: { [key]: { band, reason: reason.trim().slice(0, 120), setBy: principal.userId, setAt: at() } } })
    if (band === 'under13') {
      await applyUnder13(connection)
      await setClassBands(connection)
    }
    await record({ action: 'roster.ageBandSet', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name }, details: { to: band || 'by grade', reason: (reason || '').trim().slice(0, 120) } })
    return { schoolId, band }
  }

  /**
   * The roster's students for whoever oversees it, by name: the first 50 that match q, and how many match. A person
   * listed as a student whose account is their own (ownAccount) is left out: there is nothing here to delete.
   */
  async function studentsOf(principal, connectionId, { q = '' } = {}) {
    const connection = await connectionFor(principal, connectionId)
    const wanted = String(q).trim().toLowerCase()
    const named = (await identities.find({ connectionId: connection._id, role: 'student', tombstone: { $ne: true } }).toArray())
      .map((row) => ({ row, name: studentName(row) }))
      .filter(({ name }) => name.toLowerCase().includes(wanted))
    const own = await ownRows(named.map(({ row }) => row))
    // (an account that is another one's now goes with it: the student is listed once)
    const under = new Set(named.map(({ row }) => row.joining?.left).filter(Boolean))
    const found = named
      .filter(({ row }) => !own.has(row._id) && !row.joined && !under.has(row._id))
      .sort((a, b) => a.name.localeCompare(b.name) || String(a.row.externalId).localeCompare(String(b.row.externalId)))
    const shown = found.slice(0, STUDENTS_SHOWN)
    const list = shown.length ? await classes.find({ connectionId: connection._id, studentIds: { $in: shown.map(({ row }) => row.externalId) } }).toArray() : []
    // what goes with a student, said before they are deleted (deleteStudent): how many slates they own, and their accounts when
    // they have more than one
    const others = await afterAll.others(connection, shown.map(({ row }) => row))
    const accounts = new Map(shown.map(({ row }) => [row._id, [row.userId, ...(others.get(row._id) || [])].filter(Boolean)]))
    const owners = [...new Set([...accounts.values()].flat())]
    const owned = new Map(), ownerOf = await trashedOf(owners)
    if (slates && owners.length) for (const { userId, shareId } of await slates.find({ userId: { $in: owners } }, { projection: { _id: 0, userId: 1, shareId: 1 } }).toArray()) { owned.set(userId, (owned.get(userId) || 0) + 1); ownerOf.set(shareId, userId) }
    // and the presentations others made from them (a student's own are their work)
    const made = await presentationsMadeFrom(stores.presentations, [...ownerOf.keys()])
    const madeFor = (accountIds) => presentationsSaid(made.filter((one) => accountIds.includes(ownerOf.get(one.shareId)) && !accountIds.includes(one.userId)), principal.userId)
    return {
      total: found.length,
      students: shown.map(({ row, name }) => ({
        ...(accounts.get(row._id).length > 1 && { accounts: accounts.get(row._id).length }),
        ...(slates && { slates: accounts.get(row._id).reduce((sum, id) => sum + (owned.get(id) || 0), 0) }),
        ...(madeFor(accounts.get(row._id)) && { presentations: madeFor(accounts.get(row._id)) }),
        studentId: row.externalId, name, grade: row.grade || null, archived: Boolean(row.archivedAt),
        // they may move their certificates to a personal account before they are deleted (the school's switch, 13 and over)
        // (only one who can still sign in: not dropped, an account made)
        mayMove: connection.policy?.certificateMoves === true && ['13-17', 'adult'].includes(row.ageBand) && !row.archivedAt && Boolean(row.userId),
        classes: list.filter((cls) => !cls.archivedAt && (cls.studentIds || []).includes(row.externalId)).map((cls) => cls.name).sort(),
      })),
    }
  }

  /**
   * A district admin deletes one student now; a tombstone stops the next sync from making them again. A person's own account
   * is refused, and nothing changes. Under the roster's claim: two accounts of theirs being put together are one first.
   */
  async function deleteStudent(principal, connectionId, externalId) {
    return oneAtATime(await connectionFor(principal, connectionId), (connection) => deleteStudentNow(principal, connection, externalId), { waitMs: SIGN_IN_WAIT_MS })
  }
  async function deleteStudentNow(principal, connection, externalId) {
    const row = await identities.findOne({ connectionId: connection._id, externalId })
    if (!row || row.role !== 'student') refuse(404, 'not_found', 'There is no such student.')
    // pressed twice, or a list read before: nothing is left to do, and the activity log already says it
    if (row.tombstone) return { deleted: false, alreadyDeleted: true }
    if (await keepsAccount(row)) refuse(409, 'account_kept', ACCOUNT_KEPT)
    // the account from before, in a list read before it was given back: it goes with its student, under their name now
    if (row.joined || await identities.findOne({ connectionId: connection._id, 'joining.left': row._id })) refuse(409, 'roster_changed', 'The list has changed since. Read it again.')
    for (const cls of await classes.find({ connectionId: connection._id, studentIds: externalId }).toArray()) {
      await classes.updateOne({ _id: cls._id }, { $set: { studentIds: (cls.studentIds || []).filter((id) => id !== externalId) } })
      if (cls.projectId && row.userId) {
        await ungrant(cls.projectId, row.userId)
        await recheck(cls)
      }
    }
    await forgetRoles(connection, externalId)
    let account
    try {
      // the other account of a student who had two goes first (same-after-all.mjs): it is theirs, and never waits out its 30 days
      for (const one of [...(await afterAll.alsoTheirs(connection, row)), row]) {
        await late.note(connection, [one.userId, one.newAccountId])
        account = one.userId ? await io.deleteAccount?.(one.userId) : undefined
        if (account === 'kept') await late.forget(one.userId)
        if (one === row || account === 'kept') continue
        await identities.deleteOne({ _id: one._id })
        await forgetRoles(connection, one.externalId)
      }
    } catch (error) {
      // the account could not all go just now, whichever step stopped it: it is kept (and signs in no more), and pressing
      // Delete again finishes it
      io.log?.(`could not finish deleting the account of roster row ${row._id}: ${error?.message || error}`)
      // 409, not 5xx: only a 4xx refusal reaches the school in its own words (actions/errors.mjs toActionError)
      refuse(409, 'try_again', PARTS_LEFT_WORDS)
    }
    if (account === 'kept') refuse(409, 'account_kept', ACCOUNT_KEPT)
    // two at once: the one that marks the row records it, the other found it already deleted. Marked first, then
    // recorded, so there is never a second entry for one student; the marked row itself keeps when it was done
    const marked = await identities.updateOne({ _id: row._id, tombstone: { $ne: true } }, { $set: { tombstone: true, emptied: true, archivedAt: at(), ...NOBODY }, $unset: NAMES_GONE })
    if (!marked.matchedCount) return { deleted: false, alreadyDeleted: true }
    await record({ action: 'roster.studentDeleted', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name }, details: { count: 1 } })
    return { deleted: true }
  }

  /** Everything the district holds here, for its records: classes, people (no secrets), and each run. */
  async function exportAll(principal, connectionId) {
    const connection = await connectionFor(principal, connectionId)
    const people = (await identityRows(connection._id)).filter((row) => !row.tombstone).map((row) => ({ externalId: row.externalId, role: row.role, first: row.first, last: row.last, grade: row.grade || null, schoolIds: row.schoolIds || [], archived: Boolean(row.archivedAt) }))
    const list = (await classes.find({ connectionId: connection._id }).toArray()).map((row) => ({ externalId: row.externalId, name: row.name, term: row.term?.title || null, teacher: row.primaryTeacherId, coTeachers: row.coTeacherIds || [], students: row.studentIds || [], archived: Boolean(row.archivedAt) }))
    await record({ action: 'roster.exported', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name }, details: { count: people.length } })
    return { connection: connectionView(connection, null), classes: list, people, exportedAt: at().toISOString() }
  }

  // ---------- classes a teacher makes (roster photo, typed or pasted names) ----------

  /** The owner's own row on their list, with their name (manualConnection, and the sweep after a delete that stopped half way): made again where it is missing. */
  async function ownTeacherRow(connection, user) {
    if (!user || !connection.ownerExternalId || (await identities.findOne({ connectionId: connection._id, externalId: connection.ownerExternalId }))) return
    await identities.insertOne({ _id: io.newId(), connectionId: connection._id, source: 'manual', districtId: connection.districtId, externalId: connection.ownerExternalId, role: 'teacher', first: namePart(user?.profile?.firstName), last: namePart(user?.profile?.lastName), userId: user._id, createdByRoster: false, createdAt: at() })
  }

  /** The teacher's manual classes live under one connection per teacher (source 'manual'). */
  async function manualConnection(user) {
    const found = await connections.findOne({ source: 'manual', ownerUserId: user._id })
    if (found) {
      // a delete that stopped half way took their row and marked the list: theirs again before anything is added
      if (found.ownerLeftAt || found.ownerGoneAt) await ownerStayed(found)
      await ownTeacherRow(found, user)
      return (await connections.findOne({ _id: found._id })) || found
    }
    const _id = io.newId()
    const row = { _id, source: 'manual', districtId: `manual:${user._id}`, name: 'Added by you', scope: 'teacher', status: 'active', ownerUserId: user._id, adminUserIds: [], ownerExternalId: `teacher:${user._id}`, policy: { agents: [], groupWork: false, locked: false }, retentionDays: RETENTION_DAYS, createdAt: at() }
    await connections.insertOne(row)
    await identities.insertOne({ _id: io.newId(), connectionId: _id, source: 'manual', districtId: row.districtId, externalId: row.ownerExternalId, role: 'teacher', first: namePart(user?.profile?.firstName), last: namePart(user?.profile?.lastName), userId: user._id, createdByRoster: false, createdAt: at() })
    return row
  }

  /**
   * A class from a reviewed list of names. Nothing is saved before this.
   *   people     [{ first, last }] (only first names and last initials are kept)
   *   ages       'under13' | '13+' (unknown is under 13)
   *   attest     for under 13: the teacher ticks "My school has authorized using Slatebox for my class."
   */
  async function createClass(principal, { name, period = '', people = [], namesText = '', ages = 'under13', attest = false, groupWork = false }) {
    const user = await person(principal)
    if (user.classroom?.student) refuse(403, 'forbidden', 'Student accounts cannot make classes.')
    const title = titleOf(name)
    if (!title) refuse(400, 'invalid_request', 'Give the class a name.')
    const list = cleanPeople([...people, ...peopleFromText(namesText)], ROSTER_LIMITS.namesPerClass)
    if (!['under13', '13+'].includes(ages)) refuse(400, 'invalid_request', 'ages is under13 or 13+.')
    const band = ages === '13+' ? '13-17' : 'under13'
    if (treatedAsUnder13(band) && attest !== true) refuse(400, 'attestation_needed', `Tick "${ATTESTATION_TEXT}" to add students under 13.`)
    const connection = await manualConnection(user)
    if (await classes.countDocuments({ connectionId: connection._id, archivedAt: null }) >= ROSTER_LIMITS.classesPerTeacher) refuse(409, 'class_limit', `You have ${ROSTER_LIMITS.classesPerTeacher} classes. End one first.`)
    const classExternal = `class:${io.newId()}`
    const studentIds = []
    for (const p of list) {
      const externalId = `student:${io.newId()}`
      studentIds.push(externalId)
      await identities.insertOne({ _id: io.newId(), connectionId: connection._id, source: 'manual', districtId: connection.districtId, externalId, role: 'student', first: p.first, last: p.last, email: null, grade: null, ageBand: band, schoolIds: [], userId: null, createdByRoster: false, createdAt: at() })
    }
    const row = {
      _id: io.newId(), connectionId: connection._id, source: 'manual', externalId: classExternal, title, name: classProjectName({ title, period }), period: titleOf(period) || null,
      term: null, course: null, schoolId: null, primaryTeacherId: connection.ownerExternalId, coTeacherIds: [], studentIds, projectId: null, orgId: null,
      groupWork: groupWork === true, ageBand: band, createdAt: at(), archivedAt: null,
      ...(attest === true && { attestation: { by: user._id, at: at(), version: ATTESTATION_VERSION, text: ATTESTATION_TEXT } }),
    }
    await classes.insertOne(row)
    await materializeClass(connection, row)
    const made = await classes.findOne({ _id: row._id })
    await seatPeople(connection, made, { students: { add: studentIds, remove: [] } })
    await classes.updateOne({ _id: row._id }, { $unset: { seating: '' } })
    // the class code is the teacher's to make and see: a class an agent adds has none until they make one on the Classes page
    // (and an under-13 class has none at all: its students use cards)
    const code = principal.kind === 'agent' || treatedAsUnder13(band) ? {} : await rotateCodeOf(made)
    await record({ action: 'class.created', orgId: made.orgId, actor: { kind: 'person', userId: user._id }, target: { type: 'project', id: made.projectId, name: made.name }, details: { source: 'manual', count: studentIds.length } })
    return { ...(await classView(made._id, user._id)), ...code }
  }

  /** Reads a picture of a roster into a draft list (never saved; the picture is not kept). */
  async function readPhoto(principal, bytes) {
    const user = await person(principal)
    if (user.classroom?.student) refuse(403, 'forbidden', 'Student accounts cannot make classes.')
    return io.readPhoto(principal, bytes)
  }

  // last term's class (the rollover sweep set readOnly) or an archived one takes no new students, by any path (typed
  // names, the class code, a roster sync or file): 403 read_only, in the teacher's words or the student's
  const refuseIfPastTerm = (row, words = PAST_TERM_REFUSAL) => {
    if (row.readOnly === true || row.archivedAt) refuse(403, 'read_only', words)
  }

  async function classOf(principal, classId, { manage = true } = {}) {
    if (!isId(classId)) refuse(400, 'invalid_request', 'Name a class.')
    const row = await classes.findOne({ _id: classId })
    if (!row) refuse(404, 'not_found', 'There is no such class.')
    if (manage && row.teacherUserId !== principal.userId) {
      // a co-teacher manages the classes they co-teach
      const me = await identities.findOne({ connectionId: row.connectionId, userId: principal.userId })
      if (!me || me.archivedAt || me.tombstone || !(row.coTeacherIds || []).includes(me.externalId)) refuse(404, 'not_found', 'There is no such class.')
    }
    // off this school's roster: the class is not theirs any more, whatever its row says yet (departed.mjs)
    if (manage && (await departed.holds(principal.userId)).classIds.has(row._id)) refuse(404, 'not_found', 'There is no such class.')
    return row
  }

  /**
   * Whether this student's sign-in card was printed before the class came to its teacher now: by a teacher it moved from
   * (cardBy), or, for a card printed before cards said who printed them, before its last move. It works until a new one is
   * printed (cards, before).
   */
  function cardFromBefore(row, identity, leftBy = new Set()) {
    const moves = (row.movedFrom || []).filter((m) => m?.userId)
    const kept = row.cardsKept?.userId === row.teacherUserId ? new Date(row.cardsKept.at) : null
    const before = (by, when) => {
      // its teacher said the cards out now are safe (cardsSafe)
      if (kept && new Date(when || 0) <= kept) return false
      // printed by someone it moved from (who held it too), or by a co-teacher who left the roster
      if (by) return by !== row.teacherUserId && (moves.some((m) => m.userId === by) || leftBy.has(by))
      if (!moves.length) return false
      return new Date(when || 0).valueOf() < Math.max(...moves.map((m) => new Date(m.at).valueOf()))
    }
    // the card that works, or a new one waiting to be said printed: each works until a newer one is
    return Boolean(identity?.cardHash && before(identity.cardBy, identity.cardAt)) || waitingCards(identity).some((card) => card.by && before(card.by, card.at))
  }

  /**
   * The prints of new cards this person made in this class that nobody has said printed yet: each with the students whose
   * new card waits, and the ones whose card from it a newer print replaced (they need it printed again).
   */
  function openPrintsOf(row, people, viewerId) {
    const prints = new Map()
    const of = (printId, when) => {
      if (!prints.has(printId)) prints.set(printId, { printId, at: when, waiting: [], gone: [] })
      return prints.get(printId)
    }
    for (const p of people) {
      for (const card of waitingCards(p)) if (card.printId && card.by === viewerId && card.classId === row._id) of(card.printId, card.at).waiting.push({ studentId: p.externalId, name: firstNameOf(p) })
      for (const d of p.cardsDropped || []) if (d.by === viewerId && d.classId === row._id) of(d.printId, d.at).gone.push({ studentId: p.externalId, name: firstNameOf(p) })
    }
    const openPrints = [...prints.values()].sort((a, b) => new Date(a.at) - new Date(b.at))
    return openPrints.length ? { openPrints } : {}
  }

  /** Of the people who printed these cards, the ones who left this roster (departed.mjs), but its teacher now. */
  async function printersWhoLeft(connection, row, people) {
    const out = new Set()
    if (!connection) return out
    const printers = people.flatMap((p) => [p?.cardBy, ...waitingCards(p).map((card) => card.by)])
    for (const by of new Set(printers.filter((by) => by && by !== row.teacherUserId))) if (await departed.leftRoster(by, connection)) out.add(by)
    return out
  }

  /** The slates these accounts have in the trash, which go for good with them too: Map(share id → account). */
  async function trashedOf(userIds) {
    if (!slateTrash || !userIds.length) return new Map()
    return new Map((await slateTrash.find({ userId: { $in: userIds } }, { projection: { _id: 0, shareId: 1, userId: 1 } }).toArray()).map((one) => [one.shareId, one.userId]))
  }
  /** The presentations others made from each of these students' slates, as their teacher is told: Map(account → presentationsSaid), without those who have none. */
  async function madeFromStudents(people, viewerId) {
    const userIds = people.map((p) => p.userId), out = new Map()
    if (!slates || !stores.presentations || !userIds.length) return out
    const ownerOf = await trashedOf(userIds)
    for (const { shareId, userId } of await slates.find({ userId: { $in: userIds } }, { projection: { _id: 0, shareId: 1, userId: 1 } }).toArray()) ownerOf.set(shareId, userId)
    const made = await presentationsMadeFrom(stores.presentations, [...ownerOf.keys()])
    for (const id of userIds) {
      const said = presentationsSaid(made.filter((one) => ownerOf.get(one.shareId) === id && one.userId !== id), viewerId)
      if (said) out.set(id, said)
    }
    return out
  }

  /** Who made a class by hand, for whoever reads it: "Added by you" to that teacher alone, their name to the rest, or nothing. */
  async function addedBy(userId, viewerId) {
    if (userId && userId === viewerId) return SOURCE_LABELS.manual
    const teacher = userId ? await users.findOne({ _id: userId }, { projection: { profile: 1, emails: 1, username: 1 } }) : null
    const name = teacher ? shownName(teacher) : ''
    return name ? `Added by ${name}` : null
  }

  async function classView(classId, viewerId) {
    const row = await classes.findOne({ _id: classId })
    const connection = await connections.findOne({ _id: row.connectionId })
    const people = connection ? await userIdsOf(connection, row.studentIds || []) : new Map()
    const own = await ownRows([...people.values()])
    // those said to be new, while it can be taken back, and what was in both accounts of one who was put together
    const here = [...people.values()].filter((p) => p.role === 'student')
    const [newOnes, joined] = connection ? [await afterAll.open(connection, here), await afterAll.kept(connection, here)] : [new Map(), new Map()]
    // for its teacher, before they take a student out: the presentations others made from the student's slates go with them
    const made = row.source === 'manual' && row.teacherUserId === viewerId ? await madeFromStudents(here.filter((p) => p.userId && !own.has(p._id)), viewerId) : new Map()
    const titles = new Map()
    for (const { courses } of joined.values()) for (const { key } of courses) if (!titles.has(key)) titles.set(key, await courseTitle(key))
    // (nobody's name to say: no label at all)
    const label = row.source === 'manual' ? await addedBy(connection?.ownerUserId || row.teacherUserId, viewerId) : SOURCE_LABELS[row.source] || 'SIS'
    return {
      classId: row._id,
      projectId: row.projectId,
      name: row.name,
      title: row.title,
      period: row.period || null,
      term: row.term ? { title: row.term.title, start: row.term.start, end: row.term.end } : null,
      source: row.source,
      ...(label && { sourceLabel: label }),
      ageBand: row.ageBand || null,
      groupWork: row.groupWork === true,
      lastTerm: row.readOnly === true,
      archived: Boolean(row.archivedAt),
      // its teacher ended it (endClass): the day, and the day it is deleted
      ...(row.endedWith && row.archivedAt && { ended: { on: new Date(row.archivedAt).toISOString(), until: new Date(deletesAt(row, connection)).toISOString() } }),
      teacher: row.teacherUserId === viewerId,
      hasCode: Boolean(row.codeHash),
      students: (row.studentIds || []).map((id) => people.get(id)).filter((p) => p && !p.tombstone).map((p) => ({
        studentId: p.externalId, name: studentName(p), joined: Boolean(p.userId && p.claimedAt), hasCard: Boolean(p.cardHash) && !own.has(p._id), archived: Boolean(p.archivedAt),
        ...(own.has(p._id) && { ownAccount: true }),
        ...(made.has(p.userId) && { presentations: made.get(p.userId) }),
        // its printed card stopped with a name that changed, and no other is printed yet
        ...(p.cardStopped && !p.cardHash && !p.claimedAt && !own.has(p._id) && !p.archivedAt && { cardStopped: true }),
        ...(p.wasNamed && !p.archivedAt && { wasNamed: studentName(p.wasNamed) }),
        ...(p.joining && { joining: true }),
        ...(newOnes.has(p._id) && { saidNew: { was: studentName(newOnes.get(p._id).left), ...(newOnes.get(p._id).on && { on: newOnes.get(p._id).on.toISOString() }) } }),
        ...(joined.has(p._id) && { bothTook: { on: joined.get(p._id).on.toISOString(), courses: joined.get(p._id).courses.map(({ key, kept }) => ({ title: titles.get(key), kept })) } }),
      })),
      studentCount: (row.studentIds || []).length,
      // how many wait for whoever oversees the roster to say who they are (confirmRenamed)
      ...(!row.archivedAt && [...people.values()].some((p) => p.renamed && p.role === 'student' && !p.tombstone) && { namesWait: [...people.values()].filter((p) => p.renamed && p.role === 'student' && !p.tombstone).length }),
      // for whoever printed new cards here that nobody has said printed yet: the question stays until it is answered
      ...openPrintsOf(row, [...people.values()].filter((p) => !p.tombstone && !p.archivedAt), viewerId),
      // for its teacher: the cards still out from before the class came to them
      ...(row.teacherUserId === viewerId && await (async () => {
        const out = (row.studentIds || []).map((id) => people.get(id)).filter((p) => p && !p.tombstone && !p.archivedAt && !own.has(p._id))
        const leftBy = await printersWhoLeft(connection, row, out)
        // and the slates in it that the teacher before had shared publicly or by link (an invitation or a shared link): private now (held-slates.mjs)
        const tree = slates && row.projectId ? (await projects.find({ rootId: row.projectId }, { projection: { _id: 1 } }).toArray()).map((p) => p._id) : []
        // how many came from a teacher before who left the roster (held): theirs again if the roster puts them back
        const heldSlates = tree.length ? await slates.countDocuments({ projectId: { $in: tree }, 'held.classId': row._id, heldOwnerId: { $ne: null } }) : 0
        const madePrivate = tree.length ? (await slates.find({ projectId: { $in: tree }, 'held.classId': row._id, 'options.isPublic': { $ne: true }, 'options.isUnlisted': { $ne: true }, $or: [{ 'held.options.isPublic': true }, { 'held.options.isUnlisted': true }, { 'held.options.sharedLink': true }] }, { projection: { _id: 1 } }).toArray()).length : 0
        return { cardsBefore: out.filter((p) => cardFromBefore(row, p, leftBy)).length, ...(heldSlates && { heldSlates }), ...(madePrivate && { madePrivate }) }
      })()),
    }
  }

  /** A course's name, from what its rows say it is (join-accounts.mjs): the library's, or a project's. */
  async function courseTitle(key) {
    const item = key.startsWith('lib:') ? await stores.collection('libraryItems').findOne({ _id: key.slice(4) }, { projection: { title: 1 } }) : null
    const project = item || key.startsWith('lib:') || key.startsWith('slate:') ? null : await projects.findOne({ _id: key }, { projection: { name: 1 } })
    return item?.title || project?.name || 'A course'
  }

  /** The classes the person teaches (owns or co-teaches) and the classes they are a student in. */
  async function listClasses(principal) {
    const user = await person(principal)
    const held = await departed.holds(user._id)
    const teaching = (await classes.find({ teacherUserId: user._id }).toArray()).filter((row) => !held.classIds.has(row._id))
    const mine = await identities.find({ userId: user._id }).toArray()
    const coteaching = []
    const learning = []
    for (const id of mine) {
      if (waitsForAnswer(id, { before: true })) continue
      if (id.role === 'student') learning.push(...(await classes.find({ connectionId: id.connectionId, studentIds: id.externalId, archivedAt: null }).toArray()))
      else if (!id.archivedAt && !id.tombstone) coteaching.push(...(await classes.find({ connectionId: id.connectionId, coTeacherIds: id.externalId }).toArray()))
    }
    const out = []
    for (const row of [...teaching, ...coteaching]) out.push({ ...(await classView(row._id, user._id)), role: row.teacherUserId === user._id ? 'teacher' : 'coteacher' })
    for (const row of learning) {
      // A student sees how their class arrived, but never "Added by you" — they did not add it. For a hand-made class
      // (source 'manual') name the teacher when we can ("Added by <teacher>"), otherwise show nothing; the real roster
      // sources (Clever, ClassLink, SIS) keep their labels.
      let sourceLabel = SOURCE_LABELS[row.source]
      if (row.source === 'manual') sourceLabel = await addedBy(row.teacherUserId)
      out.push({ classId: row._id, projectId: row.projectId, name: row.name, ...(sourceLabel && { sourceLabel }), role: 'student', lastTerm: row.readOnly === true })
    }
    const seen = new Set()
    const teamsFull = mine.some((id) => id.teamsFull) && activeMemberships(user).length >= MAX_TEAMS
    return { classes: out.filter((c) => (seen.has(c.classId) ? false : seen.add(c.classId))), student: user.classroom?.student === true, ...(teamsFull && { teamsFull: TEAMS_FULL }), ...(principal.kind === 'person' && { moved: await movedClasses(user._id) }) }
  }

  /** The classes that went to another teacher, each with this person's own slates from it, until they close the line. */
  async function movedClasses(userId) {
    const out = []
    for (const row of await classes.find({ 'movedFrom.userId': userId }).toArray()) {
      if (!(row.movedFrom || []).some((m) => m.userId === userId && !m.held && !m.closedAt)) continue
      const tree = row.projectId ? await projects.find({ rootId: row.projectId }, { projection: { _id: 1 } }).toArray() : []
      const own = slates && tree.length ? await slates.find({ userId, projectId: { $in: tree.map((p) => p._id) } }, { projection: { shareId: 1, 'options.name': 1 } }).toArray() : []
      out.push({ classId: row._id, name: row.name, slates: own.map((slate) => ({ shareId: slate.shareId, name: slate.options?.name || 'Untitled slate' })) })
    }
    return out
  }

  /** The person closes the line about a class that went to another teacher. */
  async function closeMoved(principal, classId) {
    const user = await person(principal)
    if (!isId(classId)) refuse(400, 'invalid_request', 'Name a class.')
    // only the notice closes: whom it moved from stays (cardFromBefore reads it)
    const row = await classes.findOne({ _id: classId }, { projection: { movedFrom: 1 } })
    if (row && (row.movedFrom || []).some((m) => m.userId === user._id && !m.closedAt)) {
      await classes.updateOne({ _id: classId }, { $set: { movedFrom: row.movedFrom.map((m) => (m.userId === user._id && !m.closedAt ? { ...m, closedAt: at() } : m)) } })
    }
    return { classId }
  }

  /**
   * The person says a print came back: its new card works now for each student it was made for, and every card older
   * than it stops, with the sessions opened with them (its student signs in again with the new card). Newer waiting
   * cards still work. A student whose card from this print is gone (a newer print replaced it) keeps the card that works,
   * and is named in gone: their card is printed again. printId: the print (classes.cards); without it, each named
   * student's newest waiting card that this person printed (pages and agents from before prints had ids).
   */
  async function cardsPrinted(principal, classId, { printId = null, studentIds = [] } = {}) {
    const row = await classOf(principal, classId)
    if (printId !== null && (typeof printId !== 'string' || !printId)) refuse(400, 'invalid_request', 'Name a print.')
    const wanted = new Set((Array.isArray(studentIds) ? studentIds : []).filter((one) => typeof one === 'string' && one))
    if (!printId && !wanted.size) refuse(400, 'invalid_request', 'Name a print, or the students it was for.')
    const ids = (row.studentIds || []).filter((id) => !wanted.size || wanted.has(id))
    const connection = await connections.findOne({ _id: row.connectionId })
    const people = await userIdsOf(connection, ids)
    let replaced = 0
    const gone = []
    for (const [studentId, first] of people) {
      let identity = first
      for (let tries = 0; tries < 3 && identity; tries += 1) {
        const list = waitingCards(identity)
        // without a print id: the newest card this person printed for them (a page or agent from before prints had ids
        // says yes straight after its own print), never another person's
        const index = printId ? list.findIndex((card) => card.printId === printId) : list.findLastIndex((card) => card.by === principal.userId)
        if (index < 0) {
          if (printId && (identity.cardsDropped || []).some((d) => d.printId === printId)) gone.push({ studentId, name: firstNameOf(identity) })
          break
        }
        const card = list[index]
        // the cards older than this one stop: whoever printed them is told, at their question (openPrintsOf), but not
        // this person about their own older print in this class, which this one replaces
        const stopped = list.slice(0, index).filter((one) => one.printId && !(one.by === principal.userId && one.classId === row._id)).map((one) => ({ printId: one.printId, by: one.by, classId: one.classId, at: at() }))
        const done = await identities.updateOne(
          { _id: identity._id, ...(card.printId ? { 'cardsWaiting.printId': card.printId } : { 'cardNext.hash': card.hash }) },
          {
            $set: { cardHash: card.hash, cardAt: card.at, cardBy: card.by },
            $unset: { cardNext: '' },
            $pull: { cardsWaiting: { at: { $lte: card.at } } },
            ...(stopped.length && { $push: { cardsDropped: { $each: stopped, $slice: -CARDS_DROPPED_MAX } } }),
          },
        )
        if (done.modifiedCount) {
          replaced += 1
          if (identity.userId) await io.endSessions?.(identity.userId)
          break
        }
        // another answer came first: read the row again
        identity = await identities.findOne({ _id: identity._id })
      }
    }
    // answered: what this print says about cards newer prints replaced goes with it
    if (printId) await identities.updateMany({ _id: { $in: [...people.values()].map((p) => p._id) } }, { $pull: { cardsDropped: { printId } } })
    return { classId, replaced, ...(gone.length && { gone }) }
  }

  /**
   * The person says a print did not come back: its new cards stop, the old ones keep working, nothing else changes.
   * Only the person who printed it says so.
   */
  async function cardsNotPrinted(principal, classId, { printId } = {}) {
    const row = await classOf(principal, classId)
    if (typeof printId !== 'string' || !printId) refuse(400, 'invalid_request', 'Name a print.')
    const connection = await connections.findOne({ _id: row.connectionId })
    const people = await userIdsOf(connection, row.studentIds || [])
    let dropped = 0
    for (const identity of people.values()) {
      const done = await identities.updateOne({ _id: identity._id }, { $pull: { cardsWaiting: { printId, by: principal.userId }, cardsDropped: { printId, by: principal.userId } } })
      if (waitingCards(identity).some((card) => card.printId === printId && card.by === principal.userId) && done.modifiedCount) dropped += 1
    }
    return { classId, dropped }
  }

  /** Its teacher says the sign-in cards out now are safe: the offer to replace them goes, until the class moves again. */
  async function cardsSafe(principal, classId) {
    const row = await classOf(principal, classId)
    if (row.teacherUserId !== principal.userId) refuse(404, 'not_found', 'There is no such class.')
    await classes.updateOne({ _id: row._id }, { $set: { cardsKept: { userId: principal.userId, at: at() } } })
    return { classId }
  }

  async function rotateCodeOf(row) {
    const code = newClassCode()
    const secret = newSecret()
    // the band is read again as the code is written: a sync may have changed it since the class was read
    const made = await classes.updateOne({ _id: row._id, ageBand: { $in: AGE_BANDS.filter((band) => !treatedAsUnder13(band)) } }, { $set: { codeHash: hashOf(io.codeKey, 'class', code), qrHash: hashOf(io.codeKey, 'qr', `${code}:${secret}`), codeAt: at() } })
    if (!made.matchedCount) refuse(409, 'cards_only', CARDS_ONLY)
    return { code: showCode(code), link: classLink(io.origin(), code, secret) }
  }

  /** A new class code and QR link (the old one stops at once), for a class of 13 and over. Shown once: only its hash is kept. */
  async function rotateCode(principal, classId) {
    const row = await classOf(principal, classId)
    const out = await rotateCodeOf(row)
    await record({ action: 'class.codeRotated', orgId: row.orgId, actor: { kind: 'person', userId: principal.userId }, target: { type: 'project', id: row.projectId, name: row.name } })
    return out
  }

  /**
   * Sign-in cards for a class's students: each gets a new secret (old cards stop working), shown
   * once for printing. studentId: only that student's card. A person listed as a student who has their own account
   * gets none (skipped names them, and asking for theirs alone is refused): they sign in themselves. Neither does a student
   * whose new name waits for the school's admin (waits, the same way). A student whose
   * account is gone gets a new one with the card, in each of their classes.
   */
  async function cards(principal, classId, { studentId = null, before = false, answerFirst = false } = {}) {
    const row = await classOf(principal, classId)
    const connection = await connections.findOne({ _id: row.connectionId })
    let ids = studentId ? (row.studentIds || []).filter((id) => id === studentId) : row.studentIds || []
    // before: only the cards printed before the class came to its teacher now, which stop working as these are made
    if (before && !studentId) {
      const all = await userIdsOf(connection, ids)
      const leftBy = await printersWhoLeft(connection, row, [...all.values()])
      ids = ids.filter((id) => cardFromBefore(row, all.get(id), leftBy))
    }
    if (studentId && !ids.length) refuse(404, 'not_found', 'There is no such student in this class.')
    const people = await userIdsOf(connection, ids)
    const own = await ownRows([...people.values()])
    const there = new Set((await users.find({ _id: { $in: [...people.values()].map((one) => one.userId).filter(Boolean) } }, { projection: { _id: 1 } }).toArray()).map((user) => user._id))
    if (studentId && own.has(people.get(studentId)?._id)) refuse(409, 'own_account', OWN_ACCOUNT_CARD)
    const refuseWaiting = (one) => {
      if (one?.renamed) refuse(409, 'name_waits', CARD_WAITS)
      if (waitsForAnswer(one)) refuse(409, 'ask_teacher', SAY_WHO)
    }
    if (studentId) refuseWaiting(people.get(studentId))
    // one print at a time per class and person, for a page that asks the question (answerFirst): the one before is
    // answered first, and the refusal names it. A page open from before cannot answer: its print goes through, and the
    // cards waiting stay until the question, shown at its next load, is answered
    if (answerFirst) {
      const everyone = await userIdsOf(connection, row.studentIds || [])
      const open = [...everyone.values()].filter((p) => !p.tombstone && !p.archivedAt).flatMap((p) => waitingCards(p)).find((card) => card.printId && card.by === principal.userId && card.classId === row._id)
      // for an agent or API caller, what to call, with the print (in details too); the Classes page shows its own words
      if (open) refuse(409, 'print_open', `Say first whether your last print for this class came back: answer "Did the new cards print?" on the class, or call classes.cardsPrinted with printId ${open.printId} and answer yes or no.`, { printId: open.printId })
    }
    // a student with as many new cards waiting as they may have: the oldest stops, whoever printed it, and that
    // person is told at its question which students need a card (nobody is refused a print for it)
    const full = ids.map((id) => people.get(id)).filter((p) => p?.cardHash && !p.archivedAt && !p.tombstone && !waitsForAnswer(p) && !own.has(p._id) && waitingCards(p).length >= CARDS_WAITING_MAX)
    for (const p of full) {
      const oldest = waitingCards(p).slice(0, waitingCards(p).length - CARDS_WAITING_MAX + 1)
      for (const card of oldest) {
        if (card.printId) await identities.updateOne({ _id: p._id }, { $pull: { cardsWaiting: { printId: card.printId } }, $push: { cardsDropped: { $each: [{ printId: card.printId, by: card.by, classId: card.classId, at: at() }], $slice: -CARDS_DROPPED_MAX } } })
        else await identities.updateOne({ _id: p._id }, { $unset: { cardNext: '' } })
      }
    }
    const printId = newSecret().slice(0, 20)
    const out = []
    const skipped = []
    const waits = []
    // a sync may change a row while this prints: it is read once more then, and answered as it is now
    const again = new Set()
    const queue = [...ids]
    for (const id of queue) {
      const identity = people.get(id)
      if (!identity || identity.archivedAt || identity.tombstone) continue
      // no card before their teacher says who they are: the class card asks (sameStudent)
      if (identity.wasNamed) continue
      // nor while the school's admin says it for much of a class (confirmRenamed)
      if (identity.renamed) {
        waits.push({ studentId: id, name: studentName(identity) })
        continue
      }
      if (own.has(identity._id)) {
        skipped.push({ studentId: id, name: studentName(identity) })
        continue
      }
      const secret = newSecret()
      const card = { hash: hashOf(io.codeKey, 'card', `${identity._id}:${secret}`), at: at(), by: principal.userId }
      // a first card works at once; a new one for a card that is out works beside it, and beside other new ones, until
      // the person says this print came back (cardsPrinted), so a print that stops, is cancelled or is lost leaves
      // nobody without a working card. A row from before prints had ids moves its one waiting card into the list.
      // only where there is no card yet: of two first prints at once, one becomes the card and the other waits
      const asRead = { _id: identity._id, first: identity.first ?? null, last: identity.last ?? null, ...NOT_WAITING }
      const first = !identity.cardHash && (await identities.updateOne({ ...asRead, $or: [{ cardHash: { $exists: false } }, { cardHash: null }] }, { $set: { cardHash: card.hash, cardAt: card.at, cardBy: card.by }, $unset: { cardStopped: '' } })).modifiedCount === 1
      const replaces = !first
      if (replaces) {
        // a row from before keeps its waiting card under an id of its own, so a yes or the limit can reach it
        const before = identity.cardNext?.hash ? [{ printId: newSecret().slice(0, 20), classId: null, ...identity.cardNext }] : []
        const added = await identities.updateOne(asRead, { $push: { cardsWaiting: { $each: [...before, { printId, classId: row._id, ...card }] } }, $unset: { cardNext: '' } })
        if (added.matchedCount !== 1) {
          if (!again.has(id)) {
            again.add(id)
            people.set(id, await identities.findOne({ _id: identity._id }))
            queue.push(id)
          }
          continue
        }
      }
      if (identity.userId && !there.has(identity.userId) && identity.role === 'student' && !identity.linkedAt) {
        // Of two prints at once, only the one that clears the row seats.
        await seatAfter(connection, id, () => identities.updateOne({ _id: identity._id, userId: identity.userId }, { $set: { userId: null, claimedAt: null } }))
      }
      out.push({ studentId: id, name: studentName(identity), link: cardLink(io.origin(), identity._id, secret), ...(replaces && { replaces: true }) })
    }
    if (studentId && !out.length) refuseWaiting(people.get(studentId))
    await record({ action: 'class.cardsPrinted', orgId: row.orgId, actor: { kind: 'person', userId: principal.userId }, target: { type: 'project', id: row.projectId, name: row.name }, details: { count: out.length, ...(before && { mode: 'replaced' }) } })
    // asks: some of these replace a card that is out, so the page asks whether the print came back
    const asks = out.some((c) => c.replaces)
    return { className: row.name, cards: out, ...(asks && { printId, asks }), ...(skipped.length && { skipped }), ...(waits.length && { waits }) }
  }

  /**
   * A change of a student's row, then their account in every class that lists them. The classes are marked until it is, as
   * a class being opened is: one that stops half way is finished by the next sync (unopened). change() answers as
   * updateOne does; when it changed nothing, nobody is seated.
   */
  async function seatAfter(connection, externalId, change) {
    const seats = []
    for (const one of await classes.find({ connectionId: connection._id, studentIds: externalId, archivedAt: null, projectId: { $ne: null } }).toArray()) {
      if (!(await projectStands(one))) continue
      const marked = await classes.updateOne({ _id: one._id, seating: { $exists: false } }, { $set: { seating: [externalId] } })
      seats.push({ one, marked: marked.modifiedCount === 1 })
    }
    if ((await change()).modifiedCount !== 1) return
    for (const { one, marked } of seats) {
      await seatPeople(connection, one, { students: { add: [externalId], remove: [] } })
      if (marked) await classes.updateOne({ _id: one._id }, { $unset: { seating: '' } })
    }
  }

  /** The row an account moves to when its id went to a new student: one per account. */
  const leftRowId = (row) => `${row._id}-${row.userId}`
  /** The student with this id is the one the account was made for: it opens for them again, under the name they have now. */
  async function keepStudent(connection, row) {
    // (an answer "a new student" that stopped half way, and then this one: their account left nowhere)
    await identities.deleteOne({ _id: leftRowId(row) })
    await updateStudentAccount(row, { $set: { 'profile.firstName': row.first, 'profile.lastName': row.last, 'classroom.ageBand': row.ageBand } })
    await identities.updateOne({ _id: row._id, wasNamed: { $exists: true } }, { $set: { moving: true }, $unset: { wasNamed: '' } })
    await settleAccounts(connection)
  }

  /**
   * Gives a row nobody signed in as `set` and takes its cards away, in one write. One that had a card says so on its class
   * (cardStopped) until the next is printed. → whether it did: false when somebody has signed in as it.
   */
  async function endUnusedCards(who, set = {}) {
    const write = async (more, says) => (await identities.updateOne({ ...who, ...NEVER_USED, ...more }, { ...(Object.keys({ ...set, ...says }).length && { $set: { ...set, ...says } }), $unset: CARDS_GONE })).matchedCount === 1
    return (await write({ cardHash: { $ne: null } }, { cardStopped: true })) || write({}, {})
  }

  /**
   * The school gave the id to a new student: they get an account of their own. The one from before moves to a row of its own,
   * as someone who left: closed now, and deleted with its work after 30 days (retention.mjs).
   */
  async function newStudent(connection, row, { batch = null } = {}) {
    for (const one of await classes.find({ connectionId: connection._id, studentIds: row.externalId, archivedAt: null, projectId: { $ne: null } }).toArray()) {
      // (stopped half way, and then answered "the same student": their places are theirs again)
      await identities.updateOne({ _id: row._id }, { $addToSet: { placesWait: one._id } })
      if (await projectStands(one)) await seatPeople(connection, one, { students: { add: [], remove: [row.externalId] } })
    }
    await forgetRoles(connection, row.externalId)
    // written first, with an _id of its own, so an answer that stops half way is given again and makes no second one
    const left = leftRowId(row)
    if (!(await identities.findOne({ _id: left }))) {
      await identities.insertOne({
        _id: left, connectionId: connection._id, ...identityKey(connection, `left:${left}`), role: 'student', first: row.wasNamed.first, last: row.wasNamed.last,
        email: null, grade: null, ageBand: row.ageBand, schoolIds: row.schoolIds || [], userId: row.userId, createdByRoster: row.createdByRoster === true,
        ...(row.linkedAt && { linkedAt: row.linkedAt }), ...(row.sharesIn && { sharesIn: row.sharesIn }), claimedAt: row.claimedAt || null, createdAt: at(), archivedAt: at(), gone: { at: at(), by: 'person' }, moving: true, wasIn: [], ...(batch && { batch }),
      })
    }
    await endKeptShares(connection, [`left:${left}`])
    await settleAccounts(connection)
    await seatAfter(connection, row.externalId, () => identities.updateOne({ _id: row._id, userId: row.userId, wasNamed: { $exists: true } }, {
      $set: { userId: null, claimedAt: null, createdByRoster: false, ...(row.cardHash && { cardStopped: true }) }, $unset: { wasNamed: '', linkedAt: '', sharesIn: '', moving: '', placesWait: '', ...CARDS_GONE },
    }))
    await settleTeams(connection._id, { only: [row.userId], byHand: true })
  }

  /** Staff with this id are who the account was linked by: it opens for them again. */
  async function keepStaff(connection, row) {
    await identities.deleteOne({ _id: leftRowId(row) })
    await identities.updateOne({ _id: row._id, wasNamed: { $exists: true } }, { $set: { moving: true }, $unset: { wasNamed: '' } })
    await settleAccounts(connection)
  }

  /**
   * The school gave a staff id to a new person: they start without an account, or with the one they linked (to). The one from
   * before moves to a row of its own, as someone who left the roster: their account, and every slate in it, stays theirs, and
   * their classes wait for the teacher the roster names, as after any leave (handOverClasses). → whether it was done
   */
  async function newStaff(connection, row, { to = null } = {}) {
    if (row.takenFrom) await finishTakeOver(connection, row)
    for (const one of await classes.find({ connectionId: connection._id, coTeacherIds: row.externalId, archivedAt: null, projectId: { $ne: null } }).toArray()) {
      await identities.updateOne({ _id: row._id }, { $addToSet: { placesWait: one._id } })
      if (row.userId !== one.teacherUserId && await projectStands(one)) await seatPeople(connection, one, { coteachers: { add: [], remove: [row.externalId] } })
    }
    await forgetRoles(connection, row.externalId)
    const left = leftRowId(row)
    if (!(await identities.findOne({ _id: left }))) {
      await identities.insertOne({
        _id: left, connectionId: connection._id, ...identityKey(connection, `left:${left}`), role: row.role, first: row.wasNamed.first, last: row.wasNamed.last,
        email: row.wasNamed.email || null, grade: null, ageBand: row.ageBand, schoolIds: row.schoolIds || [], userId: row.userId, createdByRoster: row.createdByRoster === true,
        ...(row.linkedAt && { linkedAt: row.linkedAt }), ...(row.sharesIn && { sharesIn: row.sharesIn }), claimedAt: row.claimedAt || null, createdAt: at(), archivedAt: at(), gone: { at: at(), by: 'person' }, moving: true, wasIn: [],
      })
    }
    await endKeptShares(connection, [`left:${left}`])
    const { matchedCount } = await identities.updateOne({ _id: row._id, userId: row.userId, first: row.first ?? null, last: row.last ?? null, wasNamed: { $exists: true } }, {
      $set: { userId: to, claimedAt: null, createdByRoster: false, ...(to && { linkedAt: at() }) },
      $unset: { wasNamed: '', sharesIn: '', moving: '', placesWait: '', placed: '', teamsFull: '', newAccountId: '', ...(!to && { linkedAt: '' }) },
    })
    if (!matchedCount) return false
    await connections.updateOne({ _id: connection._id }, { $pull: { adminUserIds: row.userId } })
    await askAgainOf(connection, [`left:${left}`])
    await io.endSchoolSessions?.(row.userId)
    await settleAccounts(connection)
    await settleTeams(connection._id, { only: [row.userId], byHand: true })
    return true
  }

  /** Whether the account behind a staff row is one that was taken off it: the school gave the id to somebody else (newStaff). */
  const takenOff = async (row, userId) => Boolean(await identities.findOne({ _id: leftRowId({ _id: row._id, userId }) }, { projection: { _id: 1 } }))

  /** Whoever oversees a roster says whether a staff member whose id came with another name (reconcile.mjs ask) is the same person. */
  async function sameStaff(principal, connectionId, staffId, same) {
    await person(principal)
    const found = await connectionFor(principal, connectionId, { toAnswer: true })
    if (typeof same !== 'boolean') refuse(400, 'invalid_request', 'Say whether this is the same person.')
    return oneAtATime(found, async (connection) => {
      if (connection.status === 'disconnected') refuse(409, 'disconnected', 'This school connection is disconnected.')
      const identity = await identities.findOne({ connectionId: connection._id, externalId: staffId, role: { $ne: 'student' } })
      // (answered already, by another admin or by the person who linked their own account)
      if (identity?.wasNamed && !identity.archivedAt && !identity.tombstone) {
        // (that it is a new person, whoever it is about may say too: it only closes)
        if (same && identity.userId === principal.userId) refuse(403, 'not_yours', NOT_YOURS)
        await (same ? keepStaff(connection, identity) : newStaff(connection, identity))
        await record({ action: 'roster.staffConfirmed', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { count: 1, mode: answerMode(same) } })
      }
      const now = await connections.findOne({ _id: connection._id })
      return { ...connectionView(now, null), ...(await namesView(now, principal.userId)), ...(await saidNewView(now)) }
    }, { waitMs: SIGN_IN_WAIT_MS })
  }

  const renamedRows = async (connection) => (await identities.find({ connectionId: connection._id, renamed: { $exists: true } }).toArray()).filter((row) => !row.tombstone).sort((a, b) => (a.externalId < b.externalId ? -1 : 1))
  const renamedKey = (rows) => hashOf(io.codeKey, 'renamed', JSON.stringify(rows.map((row) => [row.externalId, row.renamed.first, row.renamed.last, ...(row.renamed.email ? [row.renamed.email] : [])])))
  const fullName = (one) => [one.first, one.last].filter(Boolean).join(' ')
  /** For whoever oversees the roster: the people whose names a sync would have changed many at once, students by class, and those it asks about one by one. */
  async function namesView(connection, viewerId = null) {
    if (connection.status === 'disconnected') return {}
    const [renamed, waitingRows] = [await renamedRows(connection), await identities.find({ connectionId: connection._id, wasNamed: { $exists: true } }).toArray()]
    if (!renamed.length && !waitingRows.length) return {}
    const [rows, asked] = [renamed, waitingRows].map((list) => list.filter((row) => row.role === 'student'))
    const staff = renamed.filter((row) => row.role !== 'student')
    const staffAsks = waitingRows.filter((row) => row.role !== 'student' && !row.archivedAt && !row.tombstone)
      .map((row) => ({ staffId: row.externalId, now: fullName(row), was: fullName(row.wasNamed), ...(row.userId === viewerId && { own: true }) }))
    const list = await classes.find({ connectionId: connection._id, archivedAt: null }).toArray()
    const waiting = new Set(rows.map((row) => row.externalId))
    const inClasses = list.map((cls) => ({ name: cls.name, people: (cls.studentIds || []).filter((id) => waiting.has(id)).length })).filter((one) => one.people).sort((a, b) => b.people - a.people)
    const asks = asked.filter((row) => !row.archivedAt && !row.tombstone).flatMap((row) => {
      const cls = list.find((one) => (one.studentIds || []).includes(row.externalId))
      return cls ? [{ classId: cls._id, name: cls.name, studentId: row.externalId, now: studentName(row), was: studentName(row.wasNamed) }] : []
    })
    return {
      ...(rows.length && { renumbered: { key: renamedKey(rows), people: rows.length, classCount: inClasses.length, classes: inClasses.slice(0, STOPPED_SHOWN) } }),
      ...(asks.length && { asks }),
      ...(staff.length && { staffRenumbered: { key: renamedKey(staff), people: staff.length } }),
      ...(staffAsks.length && { staffAsks }),
    }
  }

  /**
   * Whoever oversees the roster says whether the students, or the staff (key says which), of a sync that changed many names are
   * the same people (their new names are taken) or new ones (each gets an account of their own). What the school lists of them comes with the next sync.
   * One by one: an answer that stops half way leaves the rest to be asked about again.
   */
  async function confirmRenamed(principal, connectionId, key, same) {
    await person(principal)
    const found = await connectionFor(principal, connectionId, { toAnswer: true })
    if (typeof same !== 'boolean') refuse(400, 'invalid_request', 'Say whether they are the same students.')
    return oneAtATime(found, async (connection) => {
      if (connection.status === 'disconnected') refuse(409, 'disconnected', 'This school connection is disconnected.')
      const all = await renamedRows(connection)
      if (!all.length) refuse(409, 'nothing_waits', 'Nothing waits for you here any more.')
      const rows = [true, false].map((student) => all.filter((row) => (row.role === 'student') === student)).find((list) => list.length && renamedKey(list) === key)
      if (!rows) refuse(409, 'roster_changed', ROSTER_CHANGED)
      const staff = rows[0].role !== 'student'
      for (const row of rows) {
        const { at: _at, ...name } = row.renamed
        const { first, last } = name
        // (new students, and nobody signed in as this one: their card goes first, so nobody does from here on)
        const unusedNow = !same && !usedByStudent(row) && !usedByStaff(row) && await endUnusedCards({ _id: row._id })
        // (for themselves nobody says it is still them: that one is asked about apart, NOT_YOURS)
        const own = same && staff && usedByStaff(row) && row.userId === principal.userId
        if ((same && !own) || unusedNow) {
          if (row.userId) await updateStudentAccount(row, { $set: { 'profile.firstName': first, 'profile.lastName': last } })
          await identities.updateOne({ _id: row._id }, { $set: { ...name, ...(!row.archivedAt && { moving: true }) }, $unset: { renamed: '' } })
          if (unusedNow) await startsNew(row._id)
          continue
        }
        // stopped after this write, the student is one their teacher is asked about (sameStudent)
        await identities.updateOne({ _id: row._id }, { $set: { ...name, wasNamed: nameBefore(row, at()) }, $unset: { renamed: '' } })
        if (own) continue
        await (staff ? newStaff : newStudent)(connection, await identities.findOne({ _id: row._id }), { ...(!staff && rows.length > 1 && { batch: key }) })
      }
      await settleAccounts(connection)
      if (!staff) await settleAsked(connection)
      await record({ action: staff ? 'roster.staffConfirmed' : 'roster.studentsConfirmed', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { count: rows.length, mode: answerMode(same) } })
      const now = await connections.findOne({ _id: connection._id })
      return { ...connectionView(now, null), ...(await namesView(now, principal.userId)), ...(await saidNewView(now)) }
    })
  }

  /** A class's teacher says whether a student whose id came with another name (reconcile.mjs ask) is the same one. */
  async function sameStudent(principal, classId, studentId, same) {
    const row = await classOf(principal, classId, { manage: false })
    const connection = await connections.findOne({ _id: row.connectionId })
    // whoever oversees the school's roster answers as well
    const overseer = Boolean(connection) && Boolean(await connectionFor(principal, connection._id, { toAnswer: true }).catch(() => null))
    if (!overseer) await classOf(principal, classId)
    if (typeof same !== 'boolean' || !(row.studentIds || []).includes(studentId)) refuse(404, 'not_found', 'There is no such student in this class.')
    await oneAtATime(connection, async (current) => {
      const identity = await identities.findOne({ connectionId: current._id, externalId: studentId })
      // answered already, by a co-teacher or in another tab
      if (!identity?.wasNamed || identity.archivedAt || identity.tombstone) return
      await (same ? keepStudent(current, identity) : newStudent(current, identity))
      await settleAsked(current)
      await record({ action: 'class.studentConfirmed', orgId: row.orgId, actor: { kind: 'person', userId: principal.userId }, target: { type: 'project', id: row.projectId, name: row.name }, details: { count: 1, mode: answerMode(same) } })
    }, { waitMs: SIGN_IN_WAIT_MS })
    // the class itself only for who teaches it
    return (await classOf(principal, classId).catch(() => null)) ? classView(row._id, principal.userId) : null
  }

  /** A class's teacher, or whoever oversees its roster, says that a student somebody called new is the one from before after all. */
  async function sameAfterAll(principal, classId, studentId) {
    const row = await classOf(principal, classId, { manage: false })
    const connection = await connections.findOne({ _id: row.connectionId })
    const overseer = Boolean(connection) && Boolean(await connectionFor(principal, connection._id, { toAnswer: true }).catch(() => null))
    if (!overseer) await classOf(principal, classId)
    if (!(row.studentIds || []).includes(studentId)) refuse(404, 'not_found', 'There is no such student in this class.')
    await oneAtATime(connection, async (current) => {
      const [found] = (await afterAll.open(current, [await identities.findOne({ connectionId: current._id, externalId: studentId })].filter(Boolean))).values()
      // taken back already, in another tab or by a co-teacher, or the account from before is gone
      if (!found) return
      await afterAll.take(current, found)
      await record({ action: 'class.studentConfirmed', orgId: row.orgId, actor: { kind: 'person', userId: principal.userId }, target: { type: 'project', id: row.projectId, name: row.name }, details: { count: 1, mode: 'undone' } })
    }, { waitMs: SIGN_IN_WAIT_MS })
    return (await classOf(principal, classId).catch(() => null)) ? classView(row._id, principal.userId) : null
  }

  /** The students of a roster who were said to be new, while that can be taken back: those one answer was about together, any other alone. */
  async function saidNew(connection) {
    const groups = new Map()
    for (const one of (await afterAll.open(connection, await identities.find({ connectionId: connection._id, role: 'student', archivedAt: null }).toArray())).values()) {
      const name = one.left.batch || one.left._id
      groups.set(name, [...(groups.get(name) || []), one])
    }
    return [...groups.values()].map((list) => list.sort((a, b) => (studentName(a.row) < studentName(b.row) ? -1 : 1)))
      .map((list) => ({ list, key: hashOf(io.codeKey, 'saidNew', list.map(({ left }) => left._id).sort().join(' ')) }))
  }
  /** For whoever oversees the roster: { saidNew: [{ key, on, people: [{ now, was }] }] }, every name an answer would be about. */
  async function saidNewView(connection) {
    if (connection.status === 'disconnected') return {}
    const groups = await saidNew(connection)
    const first = (list) => list.map(({ on }) => on).filter(Boolean).sort((a, b) => a - b)[0]
    return groups.length ? { saidNew: groups.map(({ key, list }) => ({ key, ...(first(list) && { on: first(list).toISOString() }), people: list.map(({ row, left }) => ({ now: studentName(row), was: studentName(left) })) })) } : {}
  }
  /** Whoever oversees the roster says so of one of those groups, exactly as it was shown. */
  async function sameAfterAllOf(principal, connectionId, key) {
    await person(principal)
    const found = await connectionFor(principal, connectionId, { toAnswer: true })
    return oneAtATime(found, async (connection) => {
      const group = (await saidNew(connection)).find((one) => one.key === key)
      if (!group) refuse(409, 'roster_changed', ROSTER_CHANGED)
      const { list } = group
      const seen = list.length > 1 ? await afterAll.lookOnce(list) : null
      for (const one of list) await afterAll.take(connection, one, { seen })
      await record({ action: 'roster.studentsConfirmed', actor: { kind: 'person', userId: principal.userId }, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { count: list.length, mode: 'undone' } })
      const current = await connections.findOne({ _id: connection._id })
      return { ...connectionView(current, null), ...(await namesView(current, principal.userId)), ...(await saidNewView(current)) }
    })
  }

  /** Adds reviewed names to a class the teacher made. A class from a past term is a read-only archive: no one joins it. */
  async function addStudents(principal, classId, { people = [], namesText = '' }) {
    const row = await classOf(principal, classId)
    if (row.ending || row.endedWith) refuse(403, 'class_ended', ENDED_ADDS_NOBODY)
    refuseIfPastTerm(row)
    if (row.source !== 'manual') refuse(409, 'roster_managed', 'Your school\'s roster manages this class. Changes come from the next sync.')
    const list = cleanPeople([...people, ...peopleFromText(namesText)], ROSTER_LIMITS.namesPerClass)
    if ((row.studentIds || []).length + list.length > ROSTER_LIMITS.namesPerClass) refuse(409, 'class_full', `A class holds at most ${ROSTER_LIMITS.namesPerClass} students.`)
    const connection = await connections.findOne({ _id: row.connectionId })
    const added = []
    for (const p of list) {
      const externalId = `student:${io.newId()}`
      await identities.insertOne({ _id: io.newId(), connectionId: connection._id, source: 'manual', districtId: connection.districtId, externalId, role: 'student', first: p.first, last: p.last, email: null, grade: null, ageBand: row.ageBand || 'under13', schoolIds: [], userId: null, createdByRoster: false, createdAt: at() })
      added.push(externalId)
    }
    // into the class only while its teacher isn't ending it (endClass marks it in one write, on the list as it was read): one
    // added before that is part of what ends, and one after it is refused and leaves nothing here
    const inClass = await classes.updateOne({ _id: row._id, archivedAt: null, ending: { $exists: false } }, { $push: { studentIds: { $each: added } } })
    if (!inClass.matchedCount) {
      await identities.deleteMany({ connectionId: connection._id, externalId: { $in: added } })
      refuse(403, 'class_ended', ENDED_ADDS_NOBODY)
    }
    await seatPeople(connection, await classes.findOne({ _id: row._id }), { students: { add: added, remove: [] } })
    await record({ action: 'class.studentAdded', orgId: row.orgId, actor: { kind: 'person', userId: principal.userId }, target: { type: 'project', id: row.projectId, name: row.name }, details: { count: added.length } })
    return classView(row._id, principal.userId)
  }

  /** Removes a student from a class the teacher made: access ends at once, their copies wait 30 days. */
  /** A student a teacher takes out of a typed class: their access first, then their account, the class list and the team. */
  async function takeStudentOut(connection, row, studentId, by) {
    await seatPeople(connection, row, { students: { add: [], remove: [studentId] } })
    await identities.updateOne({ connectionId: connection._id, externalId: studentId, archivedAt: null }, { $set: { archivedAt: at() } })
    await identities.updateOne({ connectionId: connection._id, externalId: studentId }, { $unset: CARDS_GONE })
    const identity = await identities.findOne({ connectionId: connection._id, externalId: studentId })
    if (identity?.userId) {
      if (await updateStudentAccount(identity, { $set: { 'classroom.archivedAt': identity.archivedAt } })) await io.endSessions?.(identity.userId)
    }
    await classes.updateOne({ _id: row._id }, { $pull: { studentIds: studentId } })
    if (identity?.userId) {
      await settleTeams(connection._id, { only: [identity.userId], byHand: true })
      if (row.orgId && !(await hasClassIn(identity.userId, row.orgId))) await io.forgetLeft?.(identity.userId, row.orgId)
    }
    await record({ action: 'class.studentRemoved', orgId: row.orgId, actor: { kind: 'person', userId: by }, target: { type: 'project', id: row.projectId, name: row.name }, details: { count: 1 } })
    // the mark goes last, and only theirs
    const last = await classes.updateOne({ _id: row._id, removing: { $size: 1, $elemMatch: { id: studentId } } }, { $unset: { removing: '' } })
    if (!last.matchedCount) await classes.updateOne({ _id: row._id }, { $pull: { removing: { id: studentId } } })
  }

  async function removeStudent(principal, classId, studentId) {
    const row = await classOf(principal, classId)
    if (row.source !== 'manual') refuse(409, 'roster_managed', 'Your school\'s roster manages this class. Ask your school to change it there.')
    const begun = (row.removing || []).some((one) => one.id === studentId)
    if (!begun && !(row.studentIds || []).includes(studentId)) refuse(404, 'not_found', 'There is no such student in this class.')
    const connection = await connections.findOne({ _id: row.connectionId })
    // marked first: one that stops half way is finished when it is asked again, or by the daily sweep
    if (!begun) await classes.updateOne({ _id: row._id }, { $push: { removing: { id: studentId, by: principal.userId } } })
    await takeStudentOut(connection, row, studentId, principal.userId)
    return classView(row._id, principal.userId)
  }

  async function endable(principal, classId) {
    const row = await classOf(principal, classId)
    if (row.teacherUserId !== principal.userId) refuse(403, 'teacher_only', 'Only the class\'s teacher can end it.')
    if (row.source !== 'manual') refuse(409, 'roster_managed', 'Your school\'s roster manages this class. Ask your school to change it there.')
    return row
  }
  /** The teacher's own slates in a class's project and its folders. */
  async function teachersSlatesIn(row) {
    if (!slates || !row.projectId) return []
    const tree = [row.projectId, ...(await projects.find({ rootId: row.projectId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)]
    const theirs = await slates.find({ projectId: { $in: tree }, userId: row.teacherUserId }, { projection: { _id: 1, revision: 1, studentTouched: 1, 'options.name': 1 } }).toArray()
    // one order, so the same slates give the same key
    return theirs.sort((a, b) => (a._id < b._id ? -1 : 1))
  }
  /** What ends with a class now: its students, those with an account of their own, and the teacher's slates a student wrote on (or may have: unknown counts). */
  async function endingOf(row) {
    const people = [...(await userIdsOf(await connections.findOne({ _id: row.connectionId }), row.studentIds || [])).values()].filter((one) => !one.tombstone)
    const own = await ownRows(people)
    const goes = []
    for (const slate of await teachersSlatesIn(row)) if (!(await heldSlatesNow().noStudentWrote(slate._id, row.teacherUserId, slate.revision, slate.studentTouched === true))) goes.push(slate)
    const ids = goes.map((one) => one._id)
    const course = await keptCourse.survey(row, ids)
    const made = await presentationsGoing(row, ids, people.filter((one) => !own.has(one._id)).map((one) => one.userId).filter(Boolean))
    return {
      ids,
      key: hashOf(io.codeKey, 'end-class', JSON.stringify([row._id, [...(row.studentIds || [])].sort(), ids, ...(course ? [course.key] : []), ...(made.length ? [made.map((one) => [one.shareId, one.userId])] : [])])),
      students: people.length - own.size,
      ownAccounts: people.filter((one) => own.has(one._id)).map((one) => studentName(one)),
      slates: { count: goes.length, names: goes.map((one) => one.options?.name || 'Untitled slate') },
      ...(made.length && { presentations: presentationsSaid(made, row.teacherUserId) }),
      ...(course && { course: course.said }),
    }
  }
  /**
   * The presentations that go with the slates an ending class takes along: the teacher's that go (ids) and its students'. The
   * students' own are their work. A colleague's slate in its project goes back to them (projects/core.mjs driveDeletion),
   * and so do the presentations made from it.
   */
  async function presentationsGoing(row, ids, studentIds) {
    if (!slates) return []
    const going = await slates.find({ $or: [{ _id: { $in: ids } }, { userId: { $in: studentIds } }] }, { projection: { _id: 1, shareId: 1 } }).toArray()
    return presentationsMadeFrom(stores.presentations, [...going.map((one) => one.shareId), ...(await trashedOf(studentIds)).keys()], { notBy: studentIds })
  }
  /** What the teacher reads before they end a class (classes.ending). */
  async function classEnding(principal, classId) {
    const row = await endable(principal, classId)
    const { ids, ...said } = await endingOf(row)
    return { classId: row._id, name: row.name, ended: Boolean(row.archivedAt), ...said }
  }
  /**
   * The teacher's slates in a class they ended that they were not told would go with it (endedWith) leave its project and
   * stay theirs: as it ends, and again before the project is deleted, for one put in since. The course they made from its
   * project stays theirs with the slates its steps need, in that project; the class goes on in another (kept-course.mjs).
   * → the class as it is now
   */
  async function keepTeachersWork(row) {
    if (!Array.isArray(row.endedWith)) return row
    const steps = await keptCourse.stepSlates(row)
    for (const slate of await teachersSlatesIn(row)) {
      if (row.endedWith.includes(slate._id) || steps.has(slate._id)) continue
      await io.keepClassMark?.(slate._id)
      await slates.updateOne({ _id: slate._id, userId: row.teacherUserId }, { $set: { projectId: null }, $inc: { sharingRevision: 1 } })
    }
    return keptCourse.settle(row)
  }
  /** The slates in a class's project and its folders, whoever's. */
  async function slatesIn(row) {
    if (!slates || !row.projectId) return []
    const tree = [row.projectId, ...(await projects.find({ rootId: row.projectId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)]
    return (await slates.find({ projectId: { $in: tree } }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)
  }
  /**
   * Whether a slate in an ended class's project goes with the class: the teacher's own that the window named, a student's, and
   * one a student wrote on. Any other goes back to its owner. endedTrash: the teacher's that a student wrote on and that lay in
   * the trash as the class ended: brought back it is theirs again, and shared no more than those that go. slate: { _id, userId, revision, studentTouched }, or its row in the trash.
   */
  async function goesWith(row, slate, { trashed = false, ownerOf = (userId) => users.findOne({ _id: userId }, { projection: { classroom: 1 } }) } = {}) {
    if (!trashed && slate.userId === row.teacherUserId) return [...(row.endedWith || []), ...(row.endedTrash || [])].includes(slate._id)
    const owner = slate.userId ? await ownerOf(slate.userId) : null, { revision, studentTouched } = trashed ? slate.slate || {} : slate
    return !owner || isStudentAccount(owner) || !(await heldSlatesNow().noStudentWrote(slate._id, slate.userId, revision, studentTouched === true))
  }
  /**
   * Whether the slate goes with a class its teacher has ended, from the moment the end begins: nothing opens it to people
   * outside then (sharing/ended-class.mjs). Its own mark says so for good; before it has one, its project says whose class it is.
   */
  async function goesWithEndedClass(slateId) {
    const slate = slates && await slates.findOne({ _id: slateId }, { projection: { _id: 1, userId: 1, projectId: 1, revision: 1, studentTouched: 1, [WENT_WITH_CLASS]: 1 } })
    if (!slate) return false
    if (slate[WENT_WITH_CLASS]) return true
    const row = await endedClassAt(slate.projectId)
    return Boolean(row) && goesWith(row, slate)
  }
  /** The class its teacher ended, or is ending, that this project (or the one this folder is in) belongs to, or null. */
  async function endedClassAt(projectId) {
    const project = projectId && await projects.findOne({ _id: projectId }, { projection: { rootId: 1 } })
    const classId = project && (await projects.findOne({ _id: project.rootId || project._id }, { projection: { 'roster.classId': 1 } }))?.roster?.classId
    const row = classId ? await classes.findOne({ _id: classId }) : null
    return row && Array.isArray(row.endedWith) && (row.ending || row.archivedAt) ? row : null
  }
  /** The teacher's slates in the class's trash that a student wrote on: endedTrash of a class that ends now. */
  async function binnedThatGo(row) {
    if (!slateTrash || !row.projectId) return []
    const tree = [row.projectId, ...(await projects.find({ rootId: row.projectId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)]
    const ids = []
    for (const one of await slateTrash.find({ projectId: { $in: tree }, userId: row.teacherUserId }, { projection: { _id: 1, userId: 1, 'slate.revision': 1, 'slate.studentTouched': 1 } }).toArray()) if (await goesWith(row, one, { trashed: true })) ids.push(one._id)
    return ids
  }
  /**
   * What anybody can open of the slates that go with an ended class stops: their own link and public setting, their shared
   * links, whoever made them, and what was published from them (sharing/close-for-all-meteor.js). Those in the trash too: a
   * link opens by the slate's id, whatever project it is in. The teacher's own slates that stay theirs keep their links, a
   * slate no student wrote on of somebody with an account of their own does (it goes back to them when the project is
   * deleted), and so does a copy that is elsewhere. row: the class once the teacher's have left its project (keepTeachersWork).
   */
  async function endLinksOf(row) {
    if (!slates || !row.projectId) return
    const owners = new Map()
    const ownerOf = async (userId) => {
      if (!owners.has(userId)) owners.set(userId, await users.findOne({ _id: userId }, { projection: { classroom: 1 } }))
      return owners.get(userId)
    }
    const tree = [row.projectId, ...(await projects.find({ rootId: row.projectId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)]
    const ids = [...(row.endedWith || []), ...(row.endedTrash || [])]
    for (const stored of [slates, slateTrash]) {
      if (!stored) continue
      const fields = { _id: 1, userId: 1, ...(stored === slateTrash ? { 'slate.revision': 1, 'slate.studentTouched': 1 } : { revision: 1, studentTouched: 1 }) }
      for (const one of await stored.find({ projectId: { $in: tree } }, { projection: fields }).toArray()) if (await goesWith(row, one, { trashed: stored === slateTrash, ownerOf })) ids.push(one._id)
    }
    const going = [...new Set(ids)]
    if (!going.length) return
    await heldSlatesNow().shut(going, row._id)
    await io.endLinksOn?.(going)
    if (!io.endPublicOn) return
    const found = new Map()
    for (const stored of [slates, slateTrash, slates]) for (const one of stored ? await stored.find({ _id: { $in: going } }, { projection: { _id: 1, shareId: 1, userId: 1 } }).toArray() : []) found.set(one._id, one)
    // (what a colleague put in the library from their own slate is theirs)
    await io.endPublicOn([...found.values()].map(({ _id, shareId, userId }) => ({ slateId: _id, shareId, ownItemsOf: userId === row.teacherUserId ? null : userId ?? null })))
  }
  /**
   * A teacher ends a class they typed: everyone in it is out at once, as each would be by hand (takeStudentOut), and the
   * class is closed. Its 30 days start now (retention.mjs goneSince). Nothing opens it again: it does not say it went out
   * with its list (outWithList), so a list that goes on after all leaves it closed (bringBack). Marked first (ending): one
   * that stops half way is finished when it is asked again, or by the daily sweep. Asked again later, it changes nothing.
   */
  async function endClass(principal, { classId, name, key }) {
    const row = await endable(principal, classId)
    if (!row.ending && !row.archivedAt) {
      if (titleOf(name) !== titleOf(row.name)) refuse(400, 'name_needed', `Type the class's name, ${row.name}, to end it.`)
      // what the window said is what ends: a student added or a slate written on since then is shown first
      // (the trash first: a slate that comes out of it meanwhile is in one of the two)
      const endedTrash = await binnedThatGo(row)
      const now = await endingOf(row)
      if (now.key !== key) refuse(409, 'class_changed', 'The class has changed since. Read what ends now, then end it.')
      await classes.updateOne({ _id: row._id, archivedAt: null, ending: { $exists: false }, studentIds: row.studentIds || [] }, { $set: { ending: { by: principal.userId, at: at() }, endedWith: now.ids, ...(endedTrash.length && { endedTrash }) } })
      if (!(await classes.countDocuments({ _id: row._id, $or: [{ ending: { $exists: true } }, { archivedAt: { $ne: null } }] }))) refuse(409, 'class_changed', 'The class has changed since. Read what ends now, then end it.')
    }
    const marked = await classes.findOne({ _id: row._id })
    if (marked?.ending) await finishEnding(await connections.findOne({ _id: row.connectionId }), marked)
    return classView(row._id, principal.userId)
  }
  async function finishEnding(connection, row) {
    const { by, at: when } = row.ending
    const ids = row.studentIds || []
    // a phone's seat in a live room is no account: it ends with the room, asked for before any slate leaves the class
    await io.endRoomsOn?.(await slatesIn(row))
    // (one that comes out of the trash now leaves the class: marked first, or nothing would say so any more)
    if (row.endedTrash?.length) await heldSlatesNow().shut(row.endedTrash, row._id)
    // the project's link and the invitations nobody took stop, before whoever has a slate open is asked again. The link of a
    // course the teacher made from the project is the course's: the class's rest moves out from under it (kept-course.mjs)
    if (row.projectId && !(await keptCourse.holdsCourse(row))) await closeProjectLinks(row.projectId)
    // their places first, then the class says it is closed (a student being taken out by hand keeps that mark: the sweep
    // finishes it by itself)
    if (!row.archivedAt) await closeClass(connection, row, when)
    await classes.updateOne({ _id: row._id }, { $unset: { ...NO_CODE, hadPlace: '' } })
    const rest = await keepTeachersWork(row)
    const { projectId } = rest
    await endLinksOf(rest)
    const theirs = { connectionId: connection._id, externalId: { $in: ids }, role: 'student' }
    await identities.updateMany({ ...theirs, archivedAt: null }, { $set: { archivedAt: when } })
    // out by their teacher's press, not with the teacher's list (endStudents): a list that goes on brings none of them back
    await identities.updateMany(theirs, { $unset: { ...CARDS_GONE, outWithList: '' } })
    const people = (await identities.find(theirs).toArray()).filter((one) => one.userId)
    // (a person's own account is never written on: updateStudentAccount)
    for (const one of people) {
      if (!(await updateStudentAccount(one, { $set: { 'classroom.archivedAt': one.archivedAt } }))) continue
      await io.sessionsEndWith?.(one.userId, CLASS_ENDED)
      await io.endSessions?.(one.userId)
    }
    const userIds = people.map((one) => one.userId)
    if (userIds.length) await settleTeams(connection._id, { only: userIds, byHand: true })
    for (const userId of userIds) if (row.orgId && !(await hasClassIn(userId, row.orgId))) await io.forgetLeft?.(userId, row.orgId)
    // a link that was being made as the mark was set (whoever makes one asks for the mark once more themselves)
    await endLinksOf(rest)
    if (projectId && !(await keptCourse.holdsCourse(rest))) await closeProjectLinks(projectId)
    // the mark goes last, and whoever takes it off writes the log's one line (two presses at the same moment)
    const last = await classes.updateOne({ _id: row._id, ending: { $exists: true } }, { $unset: { ending: '', outWithList: '' } })
    if (last.matchedCount) await record({ action: 'class.ended', orgId: row.orgId, actor: { kind: 'person', userId: by }, target: { type: 'project', id: projectId, name: row.name }, details: { count: ids.length } })
  }

  /** Group work on or off for a class (classmates see each other's first name and last initial). A locked district policy wins. */
  async function setGroupWork(principal, classId, on) {
    const row = await classOf(principal, classId)
    const connection = await connections.findOne({ _id: row.connectionId })
    if (connection?.policy?.locked && on && connection.policy.groupWork !== true) refuse(403, 'policy_locked', 'Your school\'s policy keeps group work off.')
    await classes.updateOne({ _id: row._id }, { $set: { groupWork: on === true } })
    await record({ action: 'class.settingsChanged', orgId: row.orgId, actor: { kind: 'person', userId: principal.userId }, target: { type: 'project', id: row.projectId, name: row.name }, details: { mode: on === true ? 'group work on' : 'group work off' } })
    return classView(row._id, principal.userId)
  }

  /**
   * Copy forward: the teacher's slates in one class (last term's, usually) are copied into another class of theirs
   * (the new term's), folders as they were. Only the teacher's and co-teachers' slates: never a student's work, and
   * never the hidden "Left the class" folder. The source class is only read, so a read-only archive can be copied.
   * A class is copied into the same class once. → { classId, fromClassId, copied, folders }
   */
  async function copyForward(principal, { fromClassId, toClassId }) {
    const from = await classOf(principal, fromClassId)
    const to = await classOf(principal, toClassId)
    // the copies are the teacher's own slates in their own team: only the class's teacher copies, never a co-teacher
    if (from.teacherUserId !== principal.userId || to.teacherUserId !== principal.userId) refuse(403, 'teacher_only', 'Only the class\'s teacher can copy it forward.')
    if (from._id === to._id) refuse(400, 'invalid_request', 'Pick another class to copy into.')
    if (to.readOnly === true || to.archivedAt) refuse(409, 'read_only', 'That class is from a past term. Copy into this term\'s class.')
    if (!from.projectId || !to.projectId) refuse(409, 'not_ready', 'That class has no project yet. Try again after the next sync.')
    if ((to.copiedFrom || []).includes(from._id)) refuse(409, 'already_copied', `${from.name} is already copied into ${to.name}.`)
    if (!io.copySlate) refuse(503, 'unavailable', 'Copying classes is not available on this server.')
    const teacher = await users.findOne({ _id: principal.userId }, { projection: { _id: 1, orgId: 1, profile: 1 } })
    // the folders to copy: every one under the class, less the hidden ones (Left the class) and whatever is inside them
    const tree = await projects.find({ rootId: from.projectId }).toArray()
    const skipped = new Set(tree.filter((row) => row._id !== from.projectId && (row.hidden === true || row.managedBy?.key === LEFT_KEY)).map((row) => row._id))
    const kept = new Map([[from.projectId, to.projectId]])
    const folders = tree.filter((row) => row._id !== from.projectId).sort((a, b) => (a.depth || 0) - (b.depth || 0))
    const pending = []
    for (const row of folders) {
      if (skipped.has(row._id) || skipped.has(row.parentId) || !kept.has(row.parentId)) {
        skipped.add(row._id)
        continue
      }
      const _id = io.newId()
      kept.set(row._id, _id)
      pending.push({ _id, ownerId: teacher._id, orgId: to.orgId, rootId: to.projectId, parentId: kept.get(row.parentId), depth: row.depth || 1, name: row.name, description: row.description || '', color: row.color ?? null, created: at(), lastSaved: at(), sharingRevision: 0, recipesPaused: false })
    }
    // only the teacher's and the class's co-teachers' own slates are copied: never a student's, nor anyone else's
    // (a guest, a deleted account, someone the class was shared with), so a student account is never even looked up
    const coTeachers = (from.coTeacherIds || []).length
      ? (await identities.find({ connectionId: from.connectionId, externalId: { $in: from.coTeacherIds } }).toArray()).map((row) => row.userId).filter(Boolean)
      : []
    const staff = new Set([principal.userId, ...coTeachers])
    const notStudents = new Set((await users.find({ _id: { $in: [...staff] }, 'classroom.student': { $ne: true } }, { projection: { _id: 1 } }).toArray()).map((u) => u._id))
    const inside = await slates.find({ projectId: { $in: [...kept.keys()] } }).toArray()
    const copying = inside.filter((slate) => slate.userId && staff.has(slate.userId) && notStudents.has(slate.userId))
    if (copying.length + pending.length > COPY_FORWARD_MAX) refuse(409, 'too_many', `A class copies forward at most ${COPY_FORWARD_MAX} slates and folders at once.`)
    // marked first, so a second copy of the same class (a double click, a retry) is refused, not doubled
    const marked = await classes.updateOne({ _id: to._id, copiedFrom: { $ne: from._id } }, { $push: { copiedFrom: from._id } })
    if (!marked.matchedCount) refuse(409, 'already_copied', `${from.name} is already copied into ${to.name}.`)
    for (const folder of pending) await projects.insertOne(folder)
    let copied = 0
    for (const slate of copying) {
      await io.copySlate({ source: slate, owner: teacher, projectId: kept.get(slate.projectId), orgId: to.orgId })
      copied += 1
    }
    await record({ action: 'class.copiedForward', orgId: to.orgId, actor: { kind: 'person', userId: principal.userId }, target: { type: 'project', id: to.projectId, name: to.name }, details: { from: from.name, count: copied } })
    return { classId: to._id, fromClassId: from._id, copied, folders: pending.length }
  }

  // ---------- joining (students) ----------

  async function classByCode(code) {
    const normal = normalizeCode(code)
    if (!normal) return null
    const row = await classes.findOne({ codeHash: hashOf(io.codeKey, 'class', normal) })
    if (!row || row.archivedAt) return null
    // a class whose team was deleted: its code and its link open nothing and make no account (a card: signInWithCard)
    if (row.orgId && !(await teamHere(row.orgId))) return null
    return { row, code: normal }
  }

  /**
   * What a class link shows a student: the class name, and for a 13-and-over class the names still
   * to claim (first name, last initial). An under-13 class asks for a sign-in card instead.
   */
  async function lookupCode(code) {
    const found = await classByCode(code)
    if (!found) refuse(404, 'not_found', 'That class code does not work. Check it with your teacher.')
    const { row } = found
    const connection = await connections.findOne({ _id: row.connectionId })
    if (treatedAsUnder13(row.ageBand)) return { className: row.name, card: true, names: [] }
    const people = await userIdsOf(connection, row.studentIds || [])
    const own = await ownRows([...people.values()])
    const names = [...people.values()].filter((p) => p.role === 'student' && !own.has(p._id) && !p.claimedAt && !p.archivedAt && !p.tombstone).map((p) => ({ studentId: p.externalId, name: studentName(p) }))
    return { className: row.name, card: false, names }
  }

  /**
   * A student 13 or over claims their name with the class code (and the QR secret, when they
   * scanned it). → { userId } to sign in. Each name is claimed once; after that they use their
   * card or their school Google or Microsoft sign-in.
   */
  const LINK_GONE = 'That class link does not work. Ask your teacher for the new one.'
  const CODE_GONE = 'That class code does not work. Check it with your teacher.'
  async function claimSeat({ code, secret = null, studentId }) {
    const found = await classByCode(code)
    // a link skips the typed-code limits, so it never says which part was wrong: the code alone, or its secret
    if (secret && !(found && validSecret(secret) && sameHash(found.row.qrHash, hashOf(io.codeKey, 'qr', `${found.code}:${secret}`)))) refuse(404, 'not_found', LINK_GONE)
    if (!found) refuse(404, 'not_found', CODE_GONE)
    const { row } = found
    refuseIfPastTerm(row, PAST_TERM_JOIN_REFUSAL)
    if (treatedAsUnder13(row.ageBand)) refuse(403, 'card_needed', 'Use the sign-in card your teacher gave you.')
    if (!(row.studentIds || []).includes(studentId)) refuse(404, 'not_found', 'Pick your name from the list.')
    const connection = await connections.findOne({ _id: row.connectionId })
    const identity = await identities.findOne({ connectionId: connection._id, externalId: studentId })
    if (!identity || identity.role !== 'student' || identity.archivedAt || identity.tombstone) refuse(404, 'not_found', 'Pick your name from the list.')
    if (waitsForAnswer(identity)) refuse(409, 'ask_teacher', ASK_WHO)
    if (await keepsAccount(identity)) refuse(409, 'own_account', OWN_ACCOUNT_SIGN_IN)
    if (identity.claimedAt) refuse(409, 'taken', 'Someone already joined with that name. Ask your teacher.')
    const claimed = await identities.updateOne({ _id: identity._id, first: identity.first ?? null, last: identity.last ?? null, claimedAt: null, ...NOT_WAITING }, { $set: { claimedAt: at() } })
    if (!claimed.matchedCount) refuse(409, 'taken', 'Someone already joined with that name. Ask your teacher.')
    const userId = await classAccountOf(connection, identity)
    if ((await joinTeam(userId, row.orgId, 'student')) === null) {
      // the class is going with its team: said as for a class that is gone, and the name is free again
      await identities.updateOne({ _id: identity._id }, { $set: { claimedAt: null } })
      refuse(404, 'not_found', secret ? LINK_GONE : CODE_GONE)
    }
    if (row.projectId) await grant(row.projectId, userId, 'viewer', { learner: true })
    await record({ action: 'class.joined', orgId: row.orgId, actor: { kind: 'system' }, target: { type: 'project', id: row.projectId, name: row.name }, details: { method: 'code' } })
    return { userId, projectId: row.projectId }
  }

  /**
   * Whether a student is on at least one class list, archived ones included, and every one belongs to a team that was
   * deleted. No class, a class still waiting for its team, or any class of a team that is here: false.
   */
  async function onlyGoneTeams(identity) {
    const rows = await classes.find({ connectionId: identity.connectionId, studentIds: identity.externalId }, { projection: { orgId: 1 } }).toArray()
    if (!rows.length) return false
    for (const row of rows) if (!row.orgId || (await teamHere(row.orgId))) return false
    return true
  }

  // The checks a sign-in card must pass, shared by signInWithCard and cardName, so that both answer the same for every
  // card: the 192-bit secret, a live student identity, a connection that is there and not disconnected, and — when the
  // card already has an account — an account that is still there and still a student account the roster made
  // (account_gone / own_account, the same refusals signInWithCard gives). Read-only: no account is ever created, so a card never used still passes and gives
  // its name. → { identity, connection }, or a refusal.
  const CARD_BAD = 'That sign-in card does not work. Ask your teacher for a new one.'
  async function openCard({ cardId, secret }) {
    if (!isId(cardId) || !validSecret(secret)) refuse(404, 'not_found', CARD_BAD)
    const identity = await identities.findOne({ _id: cardId })
    const hash = hashOf(io.codeKey, 'card', `${identity?._id}:${secret}`)
    if (!identity || identity.role !== 'student' || identity.archivedAt || identity.tombstone || !(sameHash(identity.cardHash, hash) || waitingCards(identity).some((card) => sameHash(card.hash, hash))))
      refuse(404, 'not_found', CARD_BAD)
    const connection = await connections.findOne({ _id: identity.connectionId })
    if (!connection || connection.status === 'disconnected') refuse(404, 'not_found', CARD_BAD)
    // (no card is made while they wait, so this one is from before)
    if (waitsForAnswer(identity, { before: true })) refuse(409, 'ask_teacher', ASK_WHO)
    // a card never used, whose classes all belong to teams that were deleted, ends with them; its name is not
    // shown (an account made before keeps signing in with its card, as accounts stay; no class at all, as before)
    if (!identity.userId && (await onlyGoneTeams(identity))) refuse(404, 'not_found', CARD_BAD)
    // the account the card already has (if any): read-only, never created, so a fresh card still passes; the same
    // account_gone / own_account refusals classAccountOf gives, so cardName never names a card signInWithCard refuses
    if (identity.userId) {
      const user = await users.findOne({ _id: identity.userId }, { projection: CLASS_ACCOUNT_FIELDS })
      if (!user && !identity.linkedAt) refuse(409, 'account_gone', ACCOUNT_GONE)
      if (!classAccount(user)) refuse(409, 'own_account', OWN_ACCOUNT_SIGN_IN)
    }
    return { identity, connection, hash }
  }

  /** A sign-in card: → { userId } of that student, or a refusal. */
  async function signInWithCard({ cardId, secret }) {
    const { identity, connection, hash } = await openCard({ cardId, secret })
    // the account is asked each time, so a card printed before is refused as soon as the account is not a student's
    const userId = await classAccountOf(connection, identity, { before: true })
    // a first sign-in counts only while the card is still theirs: a sync may give the id to another student meanwhile
    if (!identity.claimedAt) {
      const theirs = { _id: identity._id, wasNamed: { $exists: false }, $or: [{ cardHash: hash }, { 'cardsWaiting.hash': hash }, { 'cardNext.hash': hash }] }
      if ((await identities.updateOne(theirs, { $set: { claimedAt: at() } })).matchedCount !== 1) refuse(404, 'not_found', CARD_BAD)
    }
    return { userId }
  }

  /**
   * The first name on a sign-in card, for a confirm before the card replaces whoever is signed in (ClassJoin). No
   * session is opened and nothing is claimed. The same validation as signInWithCard: a bad card gives the same refusal,
   * so this reveals a name only to a holder of the card's own 192-bit secret, who could already sign in as that student.
   * caller: the account signed in on the device. `mine` is true when the card is that same account, so ClassJoin can go
   * straight on without a sign-out or a confirm (a student scanning their own card again). It reads identity.userId,
   * which is set only once the card's account exists, so it never creates one.
   */
  async function cardName({ cardId, secret, caller = null }) {
    // the SAME checks as signInWithCard (openCard): a card this refuses to name is a card signInWithCard refuses to
    // use, so ClassJoin never asks "Sign in as <name>?" — and never signs the person out — for a card that cannot work
    const { identity } = await openCard({ cardId, secret })
    return { name: firstNameOf(identity), mine: Boolean(caller) && identity.userId === caller }
  }

  // ---------- Clever and ClassLink sign-in ----------

  /**
   * Whether an account the roster made for staff is linked by its person first (linkAccount): signed in with the school
   * address, which an emailed sign-in link confirms, they say yes once. An account with no address has nothing to
   * confirm, and neither does one on a server that sends no mail, unless an address of it is confirmed already.
   */
  function needsAddress(user) {
    const addresses = (user?.emails || []).filter((e) => e?.address)
    return addresses.length > 0 && (addresses.some((e) => e.verified === true) || (io.sendsMail ? io.sendsMail() : true))
  }

  /** Whether staff who wait for an answer may link an account of their own meanwhile: the school's address is a new one, which only they can confirm. */
  const linksOwn = (row) => row.role !== 'student' && Boolean(row.wasNamed) && !row.renamed && !row.archivedAt && Boolean(row.email) && row.email.toLowerCase() !== String(row.wasNamed.email || '').toLowerCase()

  /** Whether that address can be confirmed here: by a mail this server sends, or an account that has it confirmed already. */
  const confirmable = async (address) => !io.sendsMail || Boolean(io.sendsMail()) || Boolean(await users.findOne({ emails: { $elemMatch: { address, verified: true } } }, { projection: { _id: 1 } }))

  /** The roster row a school sign-in is for, when there is something to link: never a student account the roster made, nor a student with no account yet. */
  async function linkable(who) {
    const connection = await connections.findOne({ source: who?.source, districtId: who?.districtId, status: { $ne: 'disconnected' } })
    const identity = connection && await identities.findOne({ connectionId: connection._id, externalId: who.externalId })
    if (!identity || identity.archivedAt || identity.tombstone || (waitsForAnswer(identity) && !linksOwn(identity))) return null
    const account = identity.userId ? await portalAccount(identity.userId) : null
    // gone: the account the row was linked to was deleted, so its person may link another
    const gone = Boolean(identity.userId) && !account
    if (identity.role === 'student' && !(gone && identity.linkedAt) && (!account || classAccount(account))) return null
    return { connection, identity, account, gone }
  }

  /** The name of the school a link hand-off is for, for the question the person answers; null when there is nothing to link. */
  async function schoolOf(who) {
    const found = await linkable(who)
    return found && { name: titleOf(found.connection.name) || 'Your school', ...(found.identity.wasNamed && { renamed: true }) }
  }

  /** At a sign-in from the school portal: the person's classes that waited for them are made, and those that go to them come. */
  async function openClasses(connection, identity) {
    for (const row of await unopened(connection, { teacher: identity.externalId })) await openClass(connection, row)
    // and one whose teacher they became comes to them
    await handOverClasses(connection, { teacher: identity.externalId })
  }

  /**
   * Who a Clever or ClassLink launch is (clever.mjs cleverSignInOf, classlink.mjs classlinkSignInOf):
   * the roster identity's account, made now for a teacher or admin whose district has connected.
   * → { userId, roles, connectionId } or a refusal with a plain screen for the person.
   */
  async function signInRostered(who) {
    if (!who || !SOURCES.includes(who.source)) refuse(400, 'invalid_request', 'That sign-in is not from a school.')
    const connection = await connections.findOne({ source: who.source, districtId: who.districtId, status: { $ne: 'disconnected' } })
    const identity = connection && await identities.findOne({ connectionId: connection._id, externalId: who.externalId })
    if (!identity || identity.tombstone || (identity.archivedAt && !identity.renamed)) {
      if (who.types.includes('student')) refuse(403, 'not_rostered', 'Your school has not added you to a class in Slatebox yet. Ask your teacher.')
      refuse(403, 'district_not_connected', 'Your district has not connected its rosters to Slatebox yet. Send your IT team the note on this page.')
    }
    const staff = identity.role !== 'student'
    const [askCode, askWords] = staff ? ['ask_admin', ASK_ADMIN] : ['ask_teacher', ASK_WHO]
    if (linksOwn(identity) && (await confirmable(identity.email))) refuse(409, 'link_account', CONFIRM_ADDRESS)
    if (waitsForAnswer(identity)) refuse(403, askCode, askWords)
    if (identity.joining) await waitForJoin(connection)
    let userId = identity.userId
    if (!userId) {
      userId = await accountOf(connection, { ...identity, email: identity.role === 'student' ? null : identity.email })
      if (!userId) refuse(409, 'link_account', CONFIRM_ADDRESS)
    }
    const row = await identities.findOne({ _id: identity._id })
    const account = await portalAccount(userId)
    // a student's account that is gone: nothing to link, and their teacher's new card makes another (cards)
    if (!account && identity.role === 'student' && !identity.linkedAt) refuse(403, 'account_gone', ACCOUNT_GONE)
    if (row?.userId !== userId || !portalOpens(row, account)) refuse(409, 'link_account', CONFIRM_ADDRESS)
    // a first sign-in counts only while the row is as it was read, as with a card (signInWithCard)
    if (!identity.claimedAt) {
      const { matchedCount } = await identities.updateOne({ _id: identity._id, first: identity.first ?? null, last: identity.last ?? null, ...NOT_WAITING }, { $set: { claimedAt: at() } })
      if (matchedCount !== 1) {
        if (staff) await startsNew(identity._id)
        // (an account made meanwhile goes by the name the row has now)
        const changed = await identities.findOne({ _id: identity._id })
        if (changed && !waitsForAnswer(changed)) await updateStudentAccount(changed, { $set: { 'profile.firstName': changed.first, 'profile.lastName': changed.last } })
        refuse(403, askCode, askWords)
      }
    }
    // only someone with a class to make or to move waits for a sync that is running: never a student, nor anyone else
    try {
      if (await classesWait(connection, row)) await oneAtATime(connection, (current) => current.status !== 'disconnected' && openClasses(connection, row), { waitMs: SIGN_IN_WAIT_MS, gone: () => null })
    } catch (error) {
      // a sync that is running gives them their classes (handOverClasses), or their next sign-in does
      if (error?.code !== 'syncing') throw error
    }
    if (identity.role === 'admin' && !(connection.adminUserIds || []).includes(userId)) await connections.updateOne({ _id: connection._id }, { $set: { adminUserIds: [...(connection.adminUserIds || []), userId] } })
    return { userId, role: identity.role, roles: [...new Set([identity.role, ...who.types])], connectionId: connection._id }
  }

  /**
   * Links a roster row to the signed-in account (explicit): the person proved the roster side (a Clever or ClassLink
   * launch carried in `who`) and is signed in to this account. For staff, only the account that holds the roster's school
   * address, confirmed. While nobody has linked the row, that account takes over from the one the roster made (the roster
   * may have corrected the address since): the row and its classes move, and the other account is kept with its slates.
   * The account the row already has links with any confirmed address of its own, and so does a person the roster lists as a
   * student. When the linked account was deleted, its person links another.
   */
  async function linkAccount(principal, who) {
    const user = await person(principal)
    if (user.classroom?.student) refuse(403, 'forbidden', 'Student accounts cannot link a school.')
    const found = await linkable(who)
    if (!found) refuse(404, 'not_found', 'There is no school roster to link.')
    const { connection, identity, account, gone } = found
    if (await takenOff(identity, user._id) || (identity.wasNamed && identity.userId === user._id)) refuse(403, 'ask_admin', ASK_ADMIN)
    const other = Boolean(identity.userId) && identity.userId !== user._id
    const own = identity.userId === user._id
    // a student's account (the roster now lists them as staff) is never left behind
    if (other && !gone && !identity.wasNamed && (identity.linkedAt || identity.role === 'student' || classAccount(account))) refuse(409, 'linked', 'Another account is already linked to this roster.')
    const emails = (user.emails || []).filter((e) => e?.address)
    // the account the row already has: any confirmed address of it will do, whatever address the roster gives now. Another
    // one must hold the roster's school address: a hand-off opened by anyone else links nothing
    const school = emails.find((e) => e.address.toLowerCase() === String(identity.email || '').toLowerCase())
    const held = own || identity.role === 'student' ? emails.find((e) => e.verified === true) || school || emails[0] : school
    if (!held) refuse(403, 'wrong_account', 'Sign in to the Slatebox account that uses your school address, then try again.')
    if (held.verified !== true) refuse(403, 'confirm_address', 'Confirm your address first: sign out, then sign in with the link we email you.')
    // somebody else's id before: theirs from here on, and the account from before is nobody's to take over
    if (identity.wasNamed) {
      const done = await oneAtATime(connection, async (current) => {
        const row = await identities.findOne({ _id: identity._id })
        return Boolean(row?.wasNamed) && linksOwn(row) && row.userId === identity.userId && row.email === identity.email && newStaff(current, row, { to: user._id })
      }, { waitMs: SIGN_IN_WAIT_MS })
      if (!done) refuse(403, 'ask_admin', ASK_ADMIN)
      await record({ action: 'roster.linked', actor: { kind: 'person', userId: user._id }, target: { type: 'connection', id: connection._id, name: connection.name || 'School roster' }, details: { source: connection.source } })
      return signInRostered(who)
    }
    const taken = other ? { takenFrom: identity.userId } : null
    const moving = taken ? await classes.countDocuments({ connectionId: connection._id, teacherUserId: identity.userId }) : 0
    // only while the row is as it was read: two people never link it at once, nor one a row that went to another
    const { matchedCount } = await identities.updateOne({ _id: identity._id, first: identity.first ?? null, last: identity.last ?? null, ...NOT_WAITING, userId: identity.userId || null, linkedAt: identity.linkedAt || null }, { $set: { userId: user._id, linkedAt: at(), createdByRoster: false, ...taken } })
    if (!matchedCount) refuse(409, 'linked', 'Another account is already linked to this roster.')
    await record({ action: 'roster.linked', actor: { kind: 'person', userId: user._id }, target: { type: 'connection', id: connection._id, name: connection.name || 'School roster' }, details: { source: connection.source, ...(taken && { mode: 'replaced', count: moving }) } })
    return signInRostered(who)
  }

  /** Records a district a vendor lists (a Clever district-app token, a ClassLink tenant): made or updated, waiting for its first sync. */
  async function upsertVendorDistrict({ source, districtId, name, token = null }) {
    const found = await connections.findOne({ source, districtId })
    const set = { name: titleOf(name) || SOURCE_LABELS[source], seenAt: at() }
    if (found) {
      if (token && io.seal) set.secret = io.seal({ ownerType: 'roster', ownerId: found._id, provider: source }, token)
      if (found.status === 'lost') set.status = 'active'
      await connections.updateOne({ _id: found._id }, { $set: set, $unset: { missingSince: '' } })
      if (found.disconnectedBy === 'vendor' && ['disconnected', 'deleted'].includes(found.status)) await listedAgain(found)
      return found._id
    }
    const _id = io.newId()
    if (token && io.seal) set.secret = io.seal({ ownerType: 'roster', ownerId: _id, provider: source }, token)
    await connections.insertOne({ _id, source, districtId, scope: 'district', status: 'active', ownerUserId: null, adminUserIds: [], policy: { agents: [], groupWork: false, locked: true }, schoolBands: {}, retentionDays: RETENTION_DAYS, createdAt: at(), ...set })
    await record({ action: 'roster.connected', actor: { kind: 'system' }, target: { type: 'connection', id: _id, name: set.name }, details: { source } })
    return _id
  }

  /** A disconnected district is connected again: its students sign in, and a whole sync is due. → the connection */
  async function reconnect(connection, actor) {
    // an account the disconnect archived signs in again, also when the delete that followed stopped partway; one the school
    // is deleting now (not archived) stays as it is
    for (const row of await identityRows(connection._id)) if (!row.archivedAt && !row.tombstone && !waitsForAnswer(row, { before: true })) await updateStudentAccount(row, { $unset: { 'classroom.archivedAt': '', 'classroom.deletingAt': '' } }, { 'classroom.archivedAt': { $exists: true } })
    await connections.updateOne({ _id: connection._id }, { $set: { status: 'active' }, $unset: { disconnectedAt: '', disconnectedBy: '', deletedAt: '', missingSince: '', lastRunAt: '', lastOkAt: '', lastFullSyncAt: '' } })
    await record({ action: 'roster.connected', actor, target: { type: 'connection', id: connection._id, name: connection.name }, details: { source: connection.source } })
    return connections.findOne({ _id: connection._id })
  }

  /** A district its vendor stopped listing, and lists again: connected, its people as they were, and a whole sync due. One its own admin disconnected stays so. */
  async function listedAgain(found) {
    await oneAtATime(found, async (connection) => {
      if (connection.disconnectedBy !== 'vendor' || !['disconnected', 'deleted'].includes(connection.status)) return
      await reconnect(connection, { kind: 'system' })
    })
  }

  /** The districts a vendor has not listed for VENDOR_MISSING_MS, and whether a person confirms them first: too many at once, or every one. */
  async function goneFrom(source) {
    const rows = await connections.find({ source, status: { $nin: ['disconnected', 'deleted'] } }).toArray()
    const lost = rows.filter((row) => row.missingSince && new Date(row.missingSince).valueOf() + VENDOR_MISSING_MS <= now()).sort((a, b) => (a._id < b._id ? -1 : 1))
    return { lost, of: rows.length, waits: tooMany(lost.length, rows.length) || (lost.length > 0 && lost.length === rows.length), key: hashOf(io.codeKey, 'districts', lost.map((row) => row._id).join(' ')) }
  }
  async function dropDistricts(rows, actor) {
    const out = []
    for (const row of rows) {
      try {
        if (!(await disconnectConnection(row, actor, (current) => Boolean(current.missingSince), 'vendor'))) continue
        out.push(row._id)
      } catch (error) {
        // a long sync has it: the next check disconnects it
        if (error?.code !== 'syncing') throw error
        io.log?.(`could not disconnect roster ${row._id} yet: a sync is running`)
      }
    }
    return out
  }
  /**
   * The districts their vendor does not list (keep: the ones it does). One missing from every list for VENDOR_MISSING_MS
   * removed Slatebox: disconnected, as if its admin had. Many at once, or every one of them, wait for this server's
   * administrator (confirmDistricts), and an empty list disconnects none by itself.
   */
  async function vendorDropped({ source, keep = [] }) {
    await connections.updateMany({ source, status: { $nin: ['disconnected', 'deleted'] }, districtId: { $nin: keep }, missingSince: { $exists: false } }, { $set: { missingSince: at() } })
    const { lost, of, waits } = await goneFrom(source)
    if (!lost.length) return []
    if (waits || !keep.length) {
      io.log?.(`${source} no longer lists ${lost.length} of ${of} districts: they wait for this server's administrator`)
      return []
    }
    return dropDistricts(lost, { kind: 'system' })
  }
  /** For this server's administrator, on the Classes page: the districts that wait. Anyone else has none. */
  async function missingDistricts(principal) {
    if (!principal?.userId || !(await io.isServerAdmin?.(principal.userId))) return []
    const out = []
    for (const source of VENDOR_SOURCES) {
      const { lost, of, waits, key } = await goneFrom(source)
      if (waits) out.push({ source, sourceLabel: SOURCE_LABELS[source], key, of, count: lost.length, names: lost.slice(0, STOPPED_SHOWN).map((row) => row.name || row.districtId) })
    }
    return out
  }
  /** This server's administrator says those districts did leave: exactly the ones shown are disconnected. */
  async function confirmDistricts(principal, source, key) {
    if (!(await missingDistricts(principal)).some((one) => one.source === source)) refuse(404, 'nothing_waits', 'Nothing waits for you here any more.')
    const { lost, key: same } = await goneFrom(source)
    if (same !== key) refuse(409, 'roster_changed', 'The list has changed since. Read it again.')
    return { disconnected: (await dropDistricts(lost, { kind: 'person', userId: principal.userId })).length }
  }

  // ---------- a teacher's account ends ----------
  //
  // A list a teacher made themselves (ownRoster: typed or pasted names, a photo, their own roster file) is theirs.
  //   - When their account is to end (the accountRemoved hook, which runs before the account is removed): their own row,
  //     with their name, goes at once, and the list is marked (ownerLeftAt). Nothing else: only the daily sweep ends a list.
  //   - The daily sweep looks only at marked lists (settleOwnList). The owner's account still here (a delete that stopped
  //     half way): the mark goes, their row comes back, nothing ends. Gone, and a co-teacher still runs a class: it waits,
  //     marked. Gone, and nobody runs it: its students are out as by hand (endStudents); the sweep deletes them 30 days
  //     later by its own rule, then the list and its classes (endOwnList). Before anything of it is deleted, the owner's
  //     account and a co-teacher's are asked for again (listGoesOn): one is there, so nothing goes, and the list goes on.
  //   - A ceiling (OWN_LISTS_CEILING), for several teachers at once: one teacher's list always ends, whatever its size. When
  //     more than one list is due and they are more lists, or more students, than the ceiling, none ends: this server's
  //     administrator is told once for that set (a bell notice) and says "These may end" on the Classes page for exactly
  //     those lists (heldOwnLists / confirmOwnLists, as confirmDistricts). Inside a sweep the ceiling holds too: lists
  //     that fall due while it runs wait for the next one. Every sweep writes one line of counts, never a name.
  // A school's roster keeps its rows: they are the school's.

  /** How long a fresh mark waits before the sweep settles it (settleOwnList). */
  const MARK_SETTLES = 60 * 60 * 1000
  /** The most teachers' own lists, and students, one sweep may end when several are due; past it none ends until this server's administrator says so. */
  const OWN_LISTS_CEILING = { lists: 5, students: 200 }
  const DAY_MS = 24 * 60 * 60 * 1000

  /** Whether the owner's account is still here. A read that fails throws: the sweep does nothing for the list today. */
  const ownerHere = async (connection) => Boolean(isId(connection.ownerUserId) && (await users.findOne({ _id: connection.ownerUserId }, { projection: { _id: 1 } })))

  /**
   * Whether someone other than this person still runs a class of the list: a co-teacher of an open class, or of one that
   * closed only as the list ended (outWithList; its coTeacherIds, as classOf checks) whose row and account are still here. Nobody else can open a teacher's own class, a team's admin
   * neither. (No code puts a co-teacher on a teacher's own list today: this keeps such a list once one does.)
   */
  async function someoneElseRuns(connection, userId = null) {
    const ids = new Set((await classes.find({ connectionId: connection._id, $or: [{ archivedAt: null }, { outWithList: true }] }).toArray()).flatMap((row) => row.coTeacherIds || []))
    if (!ids.size) return false
    const staff = await identities.find({ connectionId: connection._id, externalId: { $in: [...ids] }, role: { $ne: 'student' }, userId: { $nin: [null, userId] }, archivedAt: null, tombstone: { $ne: true } }).toArray()
    for (const row of staff) if (await users.findOne({ _id: row.userId }, { projection: { _id: 1 } })) return true
    return false
  }

  /** The open classes that end with this person's account: those of their own lists nobody else runs (the delete dialogs). */
  async function classesEndingWith(userId) {
    if (!isId(userId)) return 0
    let count = 0
    for (const connection of await connections.find({ ownerUserId: userId }).toArray()) {
      if (!ownRoster(connection) || connection.ownerGoneAt || (await someoneElseRuns(connection, userId))) continue
      count += await classes.countDocuments({ connectionId: connection._id, archivedAt: null })
    }
    return count
  }

  /** A teacher's own list whose owner is gone and nobody else runs: it says so, and every student is out, as by hand. */
  // The list's mark that it ended (ownerGoneAt) is written last: a sweep that stopped half way leaves the list as it was
  // marked, and the next sweep does it all again (each step done twice changes nothing: a row out stays out, and the
  // sessions end only with the write that marks the account out). Who and what goes out here, and not by hand before, says so
  // (outWithList): only they come back when the list goes on after all (bringBack).
  async function endStudents(connection) {
    const when = connection.ownerGoneAt || at()
    for (const row of await identities.find({ connectionId: connection._id, role: 'student', tombstone: { $ne: true } }).toArray()) {
      if (!row.archivedAt) await identities.updateOne({ _id: row._id, archivedAt: null }, { $set: { archivedAt: when, outWithList: true } })
      if (row.cardHash || row.cardNext || row.cardsWaiting || row.cardsDropped) await identities.updateOne({ _id: row._id }, { $unset: CARDS_GONE })
      // the sessions end with the write that marks the account out, and again while it still has any (an earlier try that
      // stopped after the mark): ending them twice only empties an empty list, missing them leaves a student signed in
      const out = { $or: [{ 'classroom.archivedAt': null }, { 'services.resume.loginTokens.0': { $exists: true } }] }
      if (row.userId && (await updateStudentAccount(row, { $set: { 'classroom.archivedAt': row.archivedAt || when } }, out))) await io.endSessions?.(row.userId)
    }
    // who has a place in each class now: only they have it again when the list goes on after all (bringBack), as closeClass keeps it
    // (one its teacher was ending is closed by that end, which the sweep finishes: finishEnding)
    for (const row of await classes.find({ connectionId: connection._id, archivedAt: null, ending: { $exists: false } }).toArray()) {
      const hadPlace = row.projectId ? await placedIn(connection, row) : null
      // and the role each student had there, written down as closing a class does (seatPeople)
      const students = row.projectId ? await userIdsOf(connection, row.studentIds || []) : new Map()
      for (const one of students.values()) if (one.userId && !(await keepsAccount(one))) await rememberRole(row, one.externalId, one.userId, 'student')
      await classes.updateOne({ _id: row._id, archivedAt: null }, { $set: { archivedAt: when, outWithList: true, ...(hadPlace && { hadPlace }) } })
    }
    if (!connection.ownerGoneAt) await connections.updateOne({ _id: connection._id, ownerGoneAt: null }, { $set: { ownerGoneAt: when } })
  }

  /**
   * The accountRemoved hook, every way an account ends (their own delete, a member removed, a team deleted, a roster
   * student's delete, an empty account a social sign-in replaces, and the daily job that finishes what one left). It runs
   * before the account is removed. Safe to run again. → { rows } (how many rows of theirs went)
   */
  async function teacherGone(userId) {
    if (!isId(userId)) return { rows: 0 }
    const listed = await identities.find({ userId, role: { $ne: 'student' } }).toArray()
    const own = await connections.find({ ownerUserId: userId }).toArray()
    let rows = 0
    for (const connectionId of new Set([...own.map((row) => row._id), ...listed.map((row) => row.connectionId)])) {
      const connection = await connections.findOne({ _id: connectionId })
      if (!connection || !ownRoster(connection)) continue
      const mine = connection.ownerUserId === userId
      const theirs = [...new Set([...listed.filter((row) => row.connectionId === connectionId).map((row) => row.externalId), ...(mine && connection.ownerExternalId ? [connection.ownerExternalId] : [])])]
      // the mark first: a delete that stops half way is found by the sweep (settleOwnList)
      if (mine && !connection.ownerLeftAt && !connection.ownerGoneAt) await connections.updateOne({ _id: connectionId }, { $set: { ownerLeftAt: at() } })
      if (!mine) for (const externalId of theirs) await classes.updateMany({ connectionId, coTeacherIds: externalId }, { $pull: { coTeacherIds: externalId } })
      const removed = await identities.deleteMany({ connectionId, role: { $ne: 'student' }, $or: [{ userId }, { externalId: { $in: theirs } }] })
      rows += removed.deletedCount || 0
    }
    return { rows }
  }

  /** The owner is still here. Their list is theirs again: who went out with it back in, their row back, marks off. Nothing ends. */
  async function ownerStayed(connection) {
    await bringBack(connection)
    await ownTeacherRow(connection, await users.findOne({ _id: connection.ownerUserId }, { projection: { profile: 1 } }))
    await connections.updateOne({ _id: connection._id }, { $unset: { ownerLeftAt: '', ownerGoneAt: '' } })
  }

  /** The students and classes that went out as the list ended are in again (endStudents); their cards stay ended. The list's marks go after it, so one that stops half way is done again. */
  // Their places in the team and the classes ended with the list too (settleTeams), so each class is marked as one a roster
  // opens again is (applyClasses) and its people are seated: now, or by the next sweep if this stops.
  async function bringBack(connection) {
    const people = (await identities.find({ connectionId: connection._id }).toArray()).filter((one) => one.userId)
    const accounts = new Map((await users.find({ _id: { $in: people.map((one) => one.userId) } }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1, classroom: 1 } }).toArray()).map((user) => [user._id, user]))
    // whose account was deleted meanwhile does not come back: their row stays out, and the sweep takes it
    const gone = people.filter((one) => !accounts.has(one.userId))
    // nor does anyone who left meanwhile. The list only turned a class account's membership off: one with no membership of the
    // team left it. It took nothing from a person's own account: a place they no longer have is one they gave up
    const left = (one, orgId) => {
      const user = accounts.get(one.userId)
      return !user || ownAccount(one, user) || !membershipsOf(user).some((m) => m.orgId === orgId)
    }
    for (const row of await classes.find({ connectionId: connection._id, outWithList: true }).toArray()) {
      const out = new Set(people.filter((one) => left(one, row.orgId)).map((one) => one.externalId))
      const had = Array.isArray(row.hadPlace) ? row.hadPlace : [...(row.studentIds || []), ...(row.coTeacherIds || [])]
      await classes.updateOne({ _id: row._id }, { $set: { archivedAt: null, ...(row.projectId && { seating: had.filter((id) => !out.has(id)) }) }, $unset: { outWithList: '', gone: '', hadPlace: '' } })
    }
    // nor the students of a class their teacher ended, or was ending
    const ended = (await classes.find({ connectionId: connection._id, endedWith: { $exists: true } }, { projection: { studentIds: 1 } }).toArray()).flatMap((row) => row.studentIds || [])
    const back = await identities.updateMany({ connectionId: connection._id, outWithList: true, tombstone: { $ne: true }, _id: { $nin: gone.map((one) => one._id) }, externalId: { $nin: ended } }, { $set: { moving: true }, $unset: { archivedAt: '', gone: '', outWithList: '' } })
    if (back.modifiedCount || (await identities.countDocuments({ connectionId: connection._id, moving: true }))) await settleAccounts(connection)
    for (const row of await unopened(connection)) if (row.seating) await openClass(connection, row)
  }

  /**
   * Asked right before anything of an ended list is deleted, which nothing can undo: whether its owner's account is here
   * after all, or another teacher of it. Then nothing goes, and the list goes on as before: the end mark off, one line in the
   * activity log. A read that fails throws: nothing goes, and the next sweep asks again.
   */
  async function listGoesOn(connection) {
    if (!ownRoster(connection) || !connection.ownerGoneAt) return false
    const current = await connections.findOne({ _id: connection._id })
    if (!current) return false
    if (!current.ownerGoneAt) return true // (found a moment ago)
    if (await ownerHere(current)) await ownerStayed(current)
    else if (await someoneElseRuns(current)) {
      await bringBack(current)
      // (its owner is gone: that mark stays, and the list waits for as long as someone else runs it)
      await connections.updateOne({ _id: current._id }, { $unset: { ownerGoneAt: '' } })
    } else return false
    await record({ action: 'roster.listKept', actor: { kind: 'system' }, target: { type: 'connection', id: current._id, name: current.name || SOURCE_LABELS[current.source] }, details: { source: current.source } })
    return true
  }

  /** The daily sweep, a marked list only: the owner's account asked first. → whether it changed anything */
  /** A marked list's state for the sweep: 'wait' (fresh mark, or a co-teacher runs it), 'owner' (still here), or 'end'. */
  async function ownListState(connection) {
    if (!ownRoster(connection) || !connection.ownerLeftAt || connection.ownerGoneAt) return 'none'
    // not within the hour the mark was made: the account may still be on its way out (the hook runs before its removal), and
    // a mark taken off then would never be looked at again. A delete that really stopped is settled by the next day's sweep.
    if (now() - new Date(connection.ownerLeftAt).getTime() < MARK_SETTLES) return 'wait'
    if (await ownerHere(connection)) return 'owner'
    return (await someoneElseRuns(connection)) ? 'wait' : 'end'
  }
  const studentsLeftOn = (connection) => identities.countDocuments({ connectionId: connection._id, role: 'student', archivedAt: null, tombstone: { $ne: true } })

  /** The lists due to end now, in one order, with their students: → { due: [{ connection, students }], lists, students, key } */
  async function ownListsDue() {
    const due = []
    for (const connection of await connections.find({ ownerLeftAt: { $ne: null }, ownerGoneAt: null }).toArray()) {
      if ((await ownListState(connection)) !== 'end') continue
      due.push({ connection, students: await studentsLeftOn(connection) })
    }
    due.sort((a, b) => (a.connection._id < b.connection._id ? -1 : 1))
    const students = due.reduce((sum, one) => sum + one.students, 0)
    return { due, lists: due.length, students, key: hashOf(io.codeKey, 'own-lists', due.map((one) => one.connection._id).join(',')) }
  }
  /** One teacher's list always ends; several at once over the ceiling wait for this server's administrator. */
  const overCeiling = ({ lists, students }) => lists > 1 && (lists > OWN_LISTS_CEILING.lists || students > OWN_LISTS_CEILING.students)

  /** Before a sweep ends any list: how many would end, and how many students would go. A read that fails: none ends today. */
  async function ownListsCheck() {
    const found = await ownListsDue()
    return { ...found, held: overCeiling(found) }
  }

  /** A held set: this server's administrators hear once for it (a bell notice), not every day; a new set is told again. */
  async function tellHeld({ due, lists, students, key }) {
    if (due.every(({ connection }) => connection.heldNotice === key)) return
    await io.alertAdmins?.({
      key: `own-lists-held:${key}`,
      text: `${lists} teachers' own class lists with ${students} students wait for you before they end.`,
      details: 'Their teachers deleted their accounts. Nothing ends until you say so, on the Classes page.',
      url: '/classes',
    })
    await connections.updateMany({ _id: { $in: due.map(({ connection }) => connection._id) } }, { $set: { heldNotice: key } })
  }

  /** For this server's administrator, on the Classes page: the lists that wait, counts and the days their teachers went, never a name. */
  async function heldOwnLists(principal) {
    if (!principal?.userId || !(await io.isServerAdmin?.(principal.userId))) return []
    const found = await ownListsDue()
    if (!overCeiling(found)) return []
    const since = found.due.map(({ connection }) => new Date(connection.ownerLeftAt).toISOString().slice(0, 10)).sort()
    return [{ key: found.key, lists: found.lists, students: found.students, since }]
  }
  /** This server's administrator says "These may end": exactly the lists shown end, as the sweep ends one. */
  async function confirmOwnLists(principal, key) {
    if (!(await heldOwnLists(principal)).length) refuse(404, 'nothing_waits', 'Nothing waits for you here any more.')
    const found = await ownListsDue()
    if (found.key !== key) refuse(409, 'roster_changed', 'The list has changed since. Read it again.')
    let ended = 0
    let students = 0
    for (const { connection, students: count } of found.due) {
      await endStudents(connection)
      ended += 1
      students += count
    }
    io.log?.(`teachers' own lists: this server's administrator let ${ended} end, ${students} students out`)
    return { ended, students }
  }

  /** The daily sweep, a marked list only: the owner's account asked first. → whether it changed anything */
  async function settleOwnList(connection, out = {}) {
    const state = await ownListState(connection)
    if (state === 'owner') {
      await ownerStayed(connection)
      return true
    }
    if (state !== 'end' || out.ownHeld !== false) return false
    const students = await studentsLeftOn(connection)
    // the ceiling holds inside the sweep too: marks that fell due while it ran wait for tomorrow's count (the first list of a
    // sweep always ends: one teacher's list, whatever its size)
    const ended = out.ownListsEnded || 0
    if (ended > 0 && (ended + 1 > OWN_LISTS_CEILING.lists || (out.ownStudentsOut || 0) + students > OWN_LISTS_CEILING.students)) {
      out.ownDeferred = (out.ownDeferred || 0) + 1
      return false
    }
    await endStudents(connection)
    out.ownListsEnded = (out.ownListsEnded || 0) + 1
    out.ownStudentsOut = (out.ownStudentsOut || 0) + students
    return true
  }

  /** The sweep's one line about teachers' own lists: counts and dates, never a name. */
  async function ownListsLine(out) {
    const ended = await connections.find({ ownerGoneAt: { $ne: null } }).toArray()
    let waiting = 0
    let next = null
    for (const connection of ended) {
      for (const row of await identities.find({ connectionId: connection._id, role: 'student', tombstone: { $ne: true }, archivedAt: { $ne: null } }).toArray()) {
        waiting += 1
        // the day the sweep deletes it, by the same rule (retention.mjs: from when the teacher went, if that came later)
        const ms = deletesAt(row, connection)
        const due = ms ? new Date(ms) : null
        if (due && (!next || due < next)) next = due
      }
    }
    const held = out.ownHeld ? ` HELD: ${out.ownWouldEnd} lists with ${out.ownWouldGo} students would end, over the ceiling (${OWN_LISTS_CEILING.lists} lists, ${OWN_LISTS_CEILING.students} students): nothing ended; this server's administrator decides on the Classes page.` : ''
    const deferred = out.ownDeferred ? ` ${out.ownDeferred} more fell due during the sweep and wait for the next one.` : ''
    io.log?.(`roster sweep, teachers' own lists: ${out.ownListsEnded || 0} ended, ${out.ownStudentsOut || 0} students out; ${out.ownListsDeleted || 0} lists deleted; ${waiting} students still to go${next ? `, the next on ${next.toISOString().slice(0, 10)}` : ''}.${held}${deferred}`)
  }

  /**
   * Whether a class's project may go with a teacher's own list: only while it is still that teacher's (theirs went with their
   * account). One that is someone else's by now keeps its slates, theirs. A school's roster: as always.
   */
  async function ownersProject(connection, projectId) {
    if (!projectId) return false
    if (!ownRoster(connection)) return true
    const project = await projects.findOne({ _id: projectId }, { projection: { ownerId: 1 } })
    return Boolean(project && project.ownerId === connection.ownerUserId)
  }

  /** The daily sweep: a teacher's own list whose owner is gone goes, with its classes, once its last student's row has. */
  async function endOwnList(connection) {
    if (!ownRoster(connection) || !connection.ownerGoneAt) return false
    // never while its owner or another teacher of it is here
    if (await listGoesOn(connection)) return false
    if (await identities.countDocuments({ connectionId: connection._id, role: 'student', tombstone: { $ne: true } })) return false
    // the classes first, then the rows left (a student's tombstone names nobody), the list itself last: one that stops half
    // way is found again tomorrow
    for (const row of await classes.find({ connectionId: connection._id }).toArray()) {
      if (await ownersProject(connection, row.projectId)) {
        await heldSlatesNow().beforeClassDeleted(row.projectId)
        await io.deleteProject?.(row.projectId)
      }
      await classes.deleteOne({ _id: row._id })
    }
    await identities.deleteMany({ connectionId: connection._id })
    await connections.deleteOne({ _id: connection._id })
    return true
  }

  // ---------- the daily jobs ----------

  /** Every active district connection whose last full sync is older than a day. */
  async function dueForSync({ every = DAY_MS } = {}) {
    const rows = await connections.find({ status: 'active', source: { $in: ['oneroster', 'clever', 'classlink'] } }).toArray()
    return rows.filter((row) => !row.lastRunAt || new Date(row.lastRunAt).valueOf() + every <= now())
  }

  /**
   * One roster row whose 30 days are over, read again now: the student may have come back, or been deleted, since the
   * sweep began. The account goes first and the row after it, so a row that failed is tried again tomorrow.
   * → 'deleted' (a student's account), 'unlinked' (an account that is kept), or null
   */
  async function sweepIdentity(connectionId, rowId, marked = new Set()) {
    const row = await identities.findOne({ _id: rowId })
    const connection = await connections.findOne({ _id: connectionId })
    if (!row || !connection) return null
    const due = sweepDue({ identities: [row], connection, now: now() })
    if (!due.deleteIdentities.length) return null
    // a teacher's own list that ended: its teacher asked for once more, now
    if (await listGoesOn(connection)) return null
    if (await afterAll.underWay(row)) return null
    await afterAll.lastLook(row)
    // an account another row (not a tombstone) still names is never deleted with this one (a roster makes one account per row, so this
    // is only a guard: the deletion cannot be undone)
    const named = due.deleteAccounts.length && row.userId && (await identities.findOne({ _id: { $ne: row._id }, userId: row.userId, tombstone: { $ne: true } }, { projection: { _id: 1 } }))
    const goes = due.deleteAccounts.length > 0 && !named && !(await keepsAccount(row))
    if (goes) await late.note(connection, [row.userId, row.newAccountId])
    const kept = !goes || (await io.deleteAccount?.(row.userId, { marked: marked.has(row.userId) })) === 'kept'
    if (kept && goes) await late.forget(row.userId)
    // staff the roster dropped oversee it no more: written before their row goes, so a deleted row never gives it back
    if (row.role !== 'student' && row.userId) {
      if ((connection.adminUserIds || []).includes(row.userId)) await connections.updateOne({ _id: connection._id }, { $pull: { adminUserIds: row.userId } })
      if (connection.ownerUserId === row.userId) await connections.updateOne({ _id: connection._id, ownerUserId: row.userId }, { $set: { ownerUserId: null } })
    }
    // what they took as this school's student stays the school's: after this nothing else says that they were one (team-export/export-core.mjs)
    if (kept && row.role === 'student' && row.userId && !row.tombstone) await io.markSchoolWork?.(row.userId)
    const removed = await identities.deleteOne({ _id: row._id })
    await forgetRoles(connection, row.externalId)
    // a row already gone was recorded by whoever took it, and a tombstone's student when they were deleted
    if (!removed.deletedCount || row.tombstone || !row.userId) return null
    if (kept) return 'unlinked'
    await record({ action: 'roster.studentDeleted', actor: { kind: 'system' }, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { count: 1 } })
    return 'deleted'
  }

  /**
   * Rollover (last term's classes turn read-only) and the 30-day deletes. A delete that fails is counted and logged,
   * the others go on, and the next run tries it again; a disconnected connection is finished once none is left.
   */
  async function sweep() {
    // rows from before that held a name still (emptyRows), for the log alone
    const before = { names: 0 }
    const out = { rolledOver: 0, deletedAccounts: 0, deletedClasses: 0, unlinked: 0, finished: 0, failed: 0, waiting: 0 }
    try {
      await io.expireLeft?.()
    } catch (error) {
      out.failed += 1
      io.log?.(`could not end what former members had: ${error?.message || error}`)
    }
    // teachers' own lists: counted before any ends (the ceiling); a count that fails ends none today
    try {
      const check = await ownListsCheck()
      Object.assign(out, { ownHeld: check.held, ownWouldEnd: check.lists, ownWouldGo: check.students })
      if (check.held) await tellHeld(check).catch((error) => io.log?.(`could not tell this server's administrator about the lists that wait: ${error?.message || error}`))
    } catch (error) {
      out.failed += 1
      out.ownHeld = null
      io.log?.(`could not count teachers' own lists to end: ${error?.message || error}`)
    }
    for (const connection of await connections.find({}).toArray()) {
      // a roster that cannot be read today waits for tomorrow; the others go on
      try {
        await sweepConnection(connection, out, before)
      } catch (error) {
        // another server holds the list now (it sweeps or syncs it): that is no failure, it is done there or tomorrow
        if (error?.code === 'syncing') {
          out.busy = (out.busy || 0) + 1
          continue
        }
        out.failed += 1
        io.log?.(`could not sweep roster ${connection._id}: ${error?.message || error}`)
      }
    }
    if (before.names) io.log?.(`cleared the names in ${before.names} ${before.names === 1 ? 'row' : 'rows'} of deleted students`)
    try {
      out.failed += await late.finish()
    } catch (error) {
      out.failed += 1
      io.log?.(`could not look once more after deleted accounts: ${error?.message || error}`)
    }
    try {
      await ownListsLine(out)
    } catch (error) {
      io.log?.(`could not count teachers' own lists: ${error?.message || error}`)
    }
    return out
  }

  async function sweepConnection(connection, out, before) {
    // ended by another server's sweep since this one read the lists: nothing is left to do
    return oneAtATime(connection, async () => {
      before.names += await emptyRows(connection)
      return sweepRows(connection, out)
    }, { gone: () => null })
  }
  /**
   * The rows of deleted students (tombstone) hold no name. One deleted by this version (emptied) is emptied whole again if a
   * write came after; one from before gives up its names, and nothing else of it changes. → how many of those from before
   */
  async function emptyRows(connection) {
    const rows = { connectionId: connection._id, tombstone: true }
    const says = (empty, gone) => ({ $or: [...Object.keys(empty).map((field) => ({ [field]: { $nin: ['', null] } })), ...Object.keys(gone).map((field) => ({ [field]: { $exists: true } }))] })
    await identities.updateMany({ ...rows, emptied: true, ...says(NOBODY, NAMES_GONE) }, { $set: NOBODY, $unset: NAMES_GONE })
    const names = [{ first: '', last: '' }, { wasNamed: '', renamed: '' }]
    return (await identities.updateMany({ ...rows, emptied: { $ne: true }, ...says(...names) }, { $set: names[0], $unset: names[1] })).modifiedCount
  }

  async function sweepRows(current, out) {
    let connection = current
    // a teacher's own list marked when its owner's account was to end: settled, the owner's account asked first
    if (await settleOwnList(connection, out)) connection = (await connections.findOne({ _id: connection._id })) || connection
    // one that ended, and whose teacher is here after all, goes on: nothing of it is deleted today, by any rule
    if (await listGoesOn(connection)) return
    // whatever stopped half way is finished here too: a sync may be a day away, and an uploaded file has none
    if (connection.status !== 'disconnected') {
      if (connection.stopped?.confirmed) connection = await finishRemoval(connection)
      await settleAccounts(connection)
      for (const row of await unopened(connection)) if (row.seating) await openClass(connection, row)
      for (const row of await classes.find({ connectionId: connection._id, removing: { $exists: true } }).toArray()) for (const { id, by } of row.removing) await takeStudentOut(connection, row, id, by)
      for (const row of await classes.find({ connectionId: connection._id, ending: { $exists: true } }).toArray()) await finishEnding(connection, row)
      // a class goes to the teacher the roster names once they can take it, an uploaded file's too, which has no sync to
      // come: not while a stop waits for a person (the list may not be whole), and never a teacher's own classes
      if (!connection.stopped?.key && !ownRoster(connection)) {
        await handOverClasses(connection)
      }
      await settleTeams(connection._id)
    } else await closeClasses(connection, connection.disconnectedAt || at())
    await setClassBands(connection)
    for (const row of await classes.find({ connectionId: connection._id, readOnly: true, archivedAt: null }).toArray()) if (termCurrent(row.term, now())) await reopenTerm(row)
    // a class that turned read-only before the date was kept: its 30 days start now
    await classes.updateMany({ connectionId: connection._id, readOnly: true, readOnlyAt: null }, { $set: { readOnlyAt: at() } })
    const rows = await classes.find({ connectionId: connection._id }).toArray()
    for (const externalId of rolloverDue(rows, now())) {
      const row = rows.find((r) => r.externalId === externalId)
      await classes.updateOne({ _id: row._id }, { $set: { readOnly: true, readOnlyAt: at() } })
      Object.assign(row, { readOnly: true, readOnlyAt: at() })
      out.rolledOver += 1
    }
    // its project says so last: one that stopped half way has no mark yet, and is finished here
    const closed = rows.filter((row) => row.readOnly && row.projectId && !row.archivedAt)
    const open = new Set((closed.length ? await projects.find({ _id: { $in: closed.map((row) => row.projectId) }, lastTerm: { $ne: true } }, { projection: { _id: 1 } }).toArray() : []).map((project) => project._id))
    for (const { projectId } of closed.filter((row) => open.has(row.projectId))) {
      // last term's class: co-teachers and students may open it, no longer change it
      for (const role of CHANGES) await projectAccess.updateMany({ projectId, role }, { $set: { role: 'commenter', roleBefore: role } })
      await projects.updateOne({ _id: projectId }, { $set: { lastTerm: true } })
    }
    // the day a class's dates first say it may go is ours, and starts its last 30 days; dates put right take it off
    for (const row of rows) {
      const isDue = pastDue(row, connection.terms || [], keepsDays(connection), now())
      if (isDue === Boolean(row.deleteDueAt)) continue
      row.deleteDueAt = isDue ? at() : null
      await classes.updateOne({ _id: row._id }, isDue ? { $set: { deleteDueAt: row.deleteDueAt } } : { $unset: { deleteDueAt: '', ...(!row.archivedAt && { gone: '' }) } })
    }
    // a waiting or closing class: what a student touched of what its teacher who left made is written down while the names
    // on it are still there (they end with the class and go before it: held-slates.mjs markTouched)
    for (const row of rows) if (row.projectId && (row.teacherLeft || row.archivedAt || row.deleteDueAt)) await heldSlatesNow().markTouched(row.projectId)
    const people = await identityRows(connection._id)
    const due = sweepDue({ identities: people, classes: rows, connection, terms: connection.terms || [], now: now() })
    out.waiting += due.waiting
    const before = { ...out }
    const attempt = async (what, id, step) => {
      try {
        await step()
      } catch (error) {
        out.failed += 1
        io.log?.(`could not delete ${what} ${id}: ${error?.message || error}`)
      }
    }
    for (const dueProject of due.deleteClasses) {
      await attempt('class project', dueProject, async () => {
        if (await listGoesOn(connection)) return
        let projectId = dueProject
        // what a teacher who left made alone in it goes to their own trash with it; the rest goes with the class (held-slates.mjs);
        // a teacher's own class whose project is someone else's by now: the class goes, the project stays (ownersProject)
        if (await ownersProject(connection, projectId)) {
          for (const row of rows.filter((one) => one.projectId === dueProject)) projectId = (await keepTeachersWork(row)).projectId
          await heldSlatesNow().beforeClassDeleted(projectId)
          await io.deleteProject?.(projectId)
        }
        await classes.deleteMany({ projectId })
        out.deletedClasses += 1
      })
    }
    // a class that could not go keeps its people's rows too, until it has gone: nothing after a failed step runs
    const leaving = out.failed !== before.failed ? [] : people.filter((p) => due.deleteIdentities.includes(p.externalId))
    // what the students whose accounts go today touched of others' is marked for them all at once, one read a collection
    // (student-marks.mjs), before any of them goes; each account's delete then skips its own. A failure stops them all
    const goes = leaving.filter((row) => row.userId && due.deleteAccounts.includes(row.userId))
    const own = goes.length ? await ownRows(goes) : new Set()
    const marked = new Set(goes.filter((row) => !own.has(row._id)).map((row) => row.userId))
    if (marked.size && io.markTouchedBy) await attempt('marks of students', connection._id, () => io.markTouchedBy([...marked]))
    else marked.clear()
    const stuck = out.failed !== before.failed
    for (const row of stuck ? [] : leaving) {
      await attempt('roster row', row._id, async () => {
        const done = await sweepIdentity(connection._id, row._id, marked)
        if (done === 'deleted') out.deletedAccounts += 1
        if (done === 'unlinked') out.unlinked += 1
      })
    }
    const finished = due.finished.length > 0 && out.failed === before.failed
    if (finished) {
      await classes.deleteMany({ connectionId: connection._id })
      await connections.updateOne({ _id: connection._id }, { $set: { status: 'deleted', deletedAt: at() } })
      out.finished += 1
    }
    if (finished || connection.status === 'disconnected') await attempt('holder account', holderIdOf(connection._id), () => dropHolder(connection))
    // a teacher's own list whose owner is gone: it goes once its last student has (teacherGone)
    if (out.failed === before.failed) await attempt('teacher\'s own list', connection._id, async () => { if (await endOwnList(connection)) out.ownListsDeleted = (out.ownListsDeleted || 0) + 1 })
    // the run's total for the connection; each student has an entry of their own (sweepIdentity)
    const count = out.deletedAccounts - before.deletedAccounts + out.deletedClasses - before.deletedClasses
    if (count || finished) {
      await record({ action: 'roster.deleted', actor: { kind: 'system' }, target: { type: 'connection', id: connection._id, name: connection.name || SOURCE_LABELS[connection.source] }, details: { count, retentionDays: RETENTION_DAYS } })
    }
  }

  /** The deletion confirmation a district admin downloads after a disconnect has run its course. */
  async function deletionConfirmation(principal, connectionId) {
    const connection = await connectionFor(principal, connectionId)
    if (connection.status !== 'deleted') refuse(409, 'not_yet', 'The data is deleted 30 days after you disconnect. The confirmation is ready then.')
    return {
      connectionId: connection._id,
      district: connection.name,
      disconnectedAt: new Date(connection.disconnectedAt).toISOString(),
      deletedAt: new Date(connection.deletedAt).toISOString(),
      statement: 'Slatebox deleted every student account, class, slate and knowledge-check attempt it held for this connection, and the roster records it was made from. Teacher accounts were unlinked from the roster and kept.',
    }
  }

  return Object.freeze({
    teacherGone, classesEndingWith,
    run, connectOneRoster, importCsv, syncNow, status, opensFromPortal, disconnect, setPolicy, setCertificateMoves, setSchoolBand, studentsOf, deleteStudent, exportAll, deletionConfirmation,
    createClass, classEnding, endClass, goesWithEndedClass, ofEndedClass: async (projectId) => Boolean(await endedClassAt(projectId)), readPhoto, listClasses, closeMoved, sameStudent, sameAfterAll, sameAfterAllOf, sameStaff, confirmRenamed, cardsPrinted, cardsNotPrinted, cardsSafe, confirmRemoval, confirmGone, putBack, unattendedRosters, missingDistricts, confirmDistricts, heldOwnLists, confirmOwnLists, rotateCode, cards, addStudents, removeStudent, setGroupWork, copyForward,
    lookupCode, claimSeat, signInWithCard, cardName, signInRostered, linkAccount, schoolOf, upsertVendorDistrict, vendorDropped,
    dueForSync, sweep, teacherTeam,
    classView: (principal, classId) => classOf(principal, classId).then((row) => classView(row._id, principal.userId)),
  })
}

export { initialOf, cleanName }
