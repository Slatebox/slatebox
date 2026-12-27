// A school's database as it sits in MongoDB (school-starts.json), opened with today's server code, for
// scripts/roster-who-opens.test.mjs. The wiring is what server/roster/meteor.js, projects/access-meteor.js and
// trash/meteor.js do with the same modules: when one of them changes how it joins them, change it here too.
import { readFileSync } from 'node:fs'
import { createRosterService } from '../../../web/app/server/roster/service.mjs'
import { createDepartedHolds } from '../../../web/app/server/roster/departed.mjs'
import { createStaffReach } from '../../../web/app/server/roster/staff-reach.mjs'
import { createStudentRemoval } from '../../../web/app/server/roster/student-removal.mjs'
import { createStudentMarks } from '../../../web/app/server/roster/student-marks.mjs'
import { createProjectAccess } from '../../../web/app/server/projects/project-access.mjs'
import { createProjectsCore } from '../../../web/app/server/projects/core.mjs'
import { expireLeft, extendLeft, forgetLeft } from '../../../web/app/server/projects/left-shares.mjs'
import { ENDED, createNamedAccess, standingGrants } from '../../../web/app/server/sharing/named-access.mjs'
import { isClassesTeam } from '../../../web/app/server/teams/classes-team.mjs'
import { activeMemberships, isMemberOf } from '../../../web/app/server/teams/memberships.mjs'
import { createTrash } from '../../../web/app/server/trash/core.mjs'
import { createDeletedSlates } from '../../../web/app/server/deleted-slates/core.mjs'
import { createUploadRemoval, referencedKeys, uploadKeysOfSlates, uploadKeysOfTrash } from '../../../web/app/server/common/upload-removal.mjs'
import { isReference } from '../../../web/app/server/common/file-keys.mjs'
import { SNAPSHOT_TTL_SECONDS } from '../../../web/app/server/indexes/sweeps.mjs'
import { createLiveRecheck } from '../../../web/app/server/link-protection/live-recheck.mjs'
import { relayAccess } from '../../../web/app/server/common/relay-access.mjs'
import { createSeatPrints } from '../../../web/app/server/common/relay-seat-prints.mjs'
import { createRelaySeats } from '../../../web/app/server/common/relay-seats.mjs'
import { resolveSlateRole } from '../../../web/app/server/methods/slate-role.mjs'
import { openSlateRole } from '../../../web/app/server/common/slate-open-role.mjs'
import { canEditNativeSlate } from '../../../web/app/server/methods/native-slate-save.mjs'

const DAY = 86_400_000
// (until the pass is built, the case of a lost notice fails)
const { createRegularPass: regularPass = null } = await import('../../../web/app/server/link-protection/regular-pass.mjs').catch((error) => { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; return {} })
// ROSTER_WITHOUT_DEPARTED=1: the doors ask only the roster rule (staff-reach.mjs), without the older check of departed.mjs
const NEW_RULE_ALONE = process.env.ROSTER_WITHOUT_DEPARTED === '1'
const ADMIN = { kind: 'person', userId: 'district-admin' }
const dated = (key, value) => (value && typeof value === 'object' && typeof value.$date === 'string' ? new Date(value.$date) : value)
/** The school: { roster, starts: { name: rows }, sequences: { name: { from, steps: [{ do, opens }], left?, goesTo? } } }. */
export const RECORD = JSON.parse(readFileSync(new URL('./school-starts.json', import.meta.url), 'utf8'), dated)

/** What each role is worth; SEES: in the person's own Trash list. */
export const RANK = { SEES: 1, READ: 1, COMMENT: 2, EDIT: 3 }
/** 'Eli READ, Maya EDIT' as { Eli: 'READ', Maya: 'EDIT' }. */
export const rolesOf = (text = '') => Object.fromEntries(text.split(', ').filter(Boolean).map((one) => one.split(' ')))

/** What the school's feed lists, with these changes: '-u5' (gone), '-class:k-club', and the ones named below. */
function feed(changes) {
  const roster = structuredClone(RECORD.roster)
  const without = (id) => {
    roster.users = roster.users.filter((one) => one.externalId !== id)
    roster.enrollments = roster.enrollments.filter((one) => one.userId !== id)
  }
  const withoutClass = (id) => {
    roster.classes = roster.classes.filter((one) => one.externalId !== id)
    roster.enrollments = roster.enrollments.filter((one) => one.classId !== id)
  }
  const seat = (classId, userId, role = 'student') => roster.enrollments.push({ externalId: `x-${classId}-${userId}`, classId, userId, role, primary: role === 'teacher', status: 'active' })
  const teacher = (externalId, first, last) => roster.users.push({ externalId, role: 'teacher', first, last, email: `${externalId}@mvsd.example`, grades: [], orgIds: ['s2'], status: 'active' })
  const named = {
    // Jordan (t1) is gone and Sam (t9) has Biology
    sam() { without('t1'); withoutClass('k-sum'); teacher('t9', 'Sam', 'Ortiz'); seat('k-bio-3', 't9', 'teacher') },
    // a second class, Geology, with Eli and Liam: Ada's (t2)
    'geo-ada'() {
      roster.classes.push({ externalId: 'k-geo', title: 'Geology', courseId: null, schoolId: 's2', termIds: ['fall'], period: null, status: 'active' })
      seat('k-geo', 't2', 'teacher'); seat('k-geo', 'u5'); seat('k-geo', 'u4')
    },
    // Jordan and Ada are gone: Biology and Science 7 are Rob's (t8), Chemistry is Sam's
    cross() {
      without('t1'); without('t2'); withoutClass('k-sum'); teacher('t9', 'Sam', 'Ortiz'); teacher('t8', 'Rob', 'Pike')
      seat('k-chem', 't9', 'teacher'); seat('k-bio-3', 't8', 'teacher'); seat('k-sci7-1', 't8', 'teacher')
    },
    // Biology is Ada's and Chemistry is Jordan's
    swap() { for (const one of roster.enrollments) if (one.classId === 'k-bio-3' && one.userId === 't1') one.userId = 't2'; else if (one.classId === 'k-chem' && one.userId === 't2') one.userId = 't1' },
    // Biology is listed with its students and names nobody: Jordan is gone, and Min only helps in Summer Bio
    nobody() { without('t1'); roster.enrollments = roster.enrollments.filter((one) => !(one.classId === 'k-bio-3' && one.userId === 'a1')) },
    // Noah, who had already left, is listed again
    '+u2'() {},
    // the same, with neither of them among the people it lists
    'swap-gone'() { named.swap(); roster.users = roster.users.filter((one) => !['t1', 't2'].includes(one.externalId)) },
  }
  // Noah (u2) and Old Club had already left
  for (const change of [...(changes.includes('+u2') ? [] : ['-u2']), '-class:k-club', ...changes]) {
    if (change.startsWith('-class:')) withoutClass(change.slice(7))
    else if (change.startsWith('-')) without(change.slice(1))
    else named[change]()
  }
  return roster
}

/** What a second district's feed lists: Jordan's (j1) Art with Nia in it; '-j1': he is gone from it. */
function artFeed(changes) {
  const roster = structuredClone(RECORD.roster)
  const gone = changes.includes('-j1')
  const person = (externalId, role, first) => ({ externalId, role, first, last: 'Vale', email: `${externalId}@art.example`, grades: role === 'student' ? ['10'] : [], orgIds: ['s2'], status: 'active' })
  roster.users = [...(gone ? [person('j2', 'teacher', 'Kim')] : [person('j1', 'teacher', 'Jordan')]), person('n1', 'student', 'Nia')]
  roster.classes = [{ externalId: 'k-art', title: 'Art', courseId: null, schoolId: 's2', termIds: ['fall'], period: null, status: 'active' }]
  roster.enrollments = [[gone ? 'j2' : 'j1', 'teacher'], ['n1', 'student']].map(([userId, role]) => ({ externalId: `x-art-${userId}`, classId: 'k-art', userId, role, primary: role === 'teacher', status: 'active' }))
  return roster
}

/** The school in this empty database (a replica set's), and the steps a test takes on it. from: a start in the record. */
export async function openSchool({ client, db, from }) {
  const { clock: [state], ...collections } = structuredClone(RECORD.starts[from])
  for (const [name, rows] of Object.entries(collections)) await db.collection(name).insertMany(rows)
  await db.collection('rosterIdentities').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  await db.collection('rosterClasses').createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
  let { clock, ids } = state
  let listed = null
  // while who may open a slate is asked: the person, as they are with this team as their current one
  let acting = null
  const now = () => clock
  const newId = () => `n${(ids += 1)}`
  const withTransaction = (fn) => client.withSession((session) => session.withTransaction(() => fn(session)))
  const names = { connections: 'rosterConnections', identities: 'rosterIdentities', classes: 'rosterClasses', runs: 'rosterRuns', presentations: 'slatePresentations' }
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'slateTrash', 'slateAccess', 'slateEvents', 'comments', ...Object.keys(names)].map((key) => [key, db.collection(names[key] || key)]))
  const { users, organizations, permissions, projects, slates, slateTrash, slateAccess, identities, classes, connections } = stores
  const departed = NEW_RULE_ALONE ? { heldTeam: async () => false, heldDrives: async () => null, holds: async () => ({ orgIds: new Set() }) } : createDepartedHolds({ identities, classes, projects, connections, organizations })
  const isTeamAdmin = async (userId) => {
    const orgId = acting?.userId === userId ? acting.orgId : (await users.findOne({ _id: userId }))?.orgId
    if (!orgId || (await departed.heldTeam(userId, orgId))) return false
    return Boolean(await permissions.findOne({ userId, orgId, claimId: 'admin-claim' }))
  }
  // asked afresh each time: what a door keeps for a few seconds is not what this test is about
  const reach = () => createStaffReach({ identities, classes, users, projects, now })
  const access = createProjectAccess({ projects, projectAccess: stores.projectAccess, users, isTeamAdmin, heldDrives: (userId) => departed.heldDrives(userId), driveRight: (userId, drive) => reach().driveRight(userId, drive), slateReach: (userId, slate) => reach().slateReach(userId, slate) })
  const slateAdmin = async (user, slate) => reach().slateAdmin(user, slate, { teamAdmin: Boolean(user.orgId && user.orgId === slate.orgId && (await isTeamAdmin(user._id))) })
  // the uploaded files: { key: who uploaded it }, and the app's own removal of them (server/upload-removal.js)
  const files = new Map()
  const queued = db.collection('uploadRemovals')
  const uploads = createUploadRemoval({
    now,
    queue: {
      put: ({ _id, ...item }) => queued.updateOne({ _id }, { $set: item }, { upsert: true }),
      claim: ({ at }) => queued.find({ dueAt: { $lte: at } }).toArray(),
      done: (item) => queued.deleteOne({ _id: item._id }),
      later: (_item, { failure }) => { throw new Error(`an uploaded file was not removed: ${JSON.stringify(failure)}`) },
    },
    files: { listUploadsOf: async (userId) => [...files].filter(([, by]) => by === userId).map(([key]) => key), remove: async (key) => files.delete(key) },
    async isUsed(keys) {
      const used = new Set()
      for (const { name } of await db.listCollections().toArray()) if (isReference(name)) for (const key of await referencedKeys(db.collection(name).find({}), keys)) used.add(key)
      return used
    },
  })
  const deleted = createDeletedSlates({ deleted: db.collection('deletedSlates'), now, parts: (name) => db.collection(name) })
  const trash = createTrash({
    recordDeleted: (rows) => deleted.record(rows),
    // as trash/meteor.js: a group of slates, each with the files its trash row names
    async onPurge(rows) {
      await uploads.released([...await uploadKeysOfTrash(slateTrash, rows)])
      await deleted.removeParts(rows)
    },
    slates, trash: slateTrash, withTransaction, now,
    projectRoleOf: (board, user, { token }) => access.slateProjectRole(board, user, { token }),
    projectExists: async (id) => Boolean(await projects.findOne({ _id: id })),
    ownedProjectIds: async (id) => {
      const own = await projects.find({ ownerId: id, parentId: null }).toArray()
      return (await projects.find({ rootId: { $in: own.map((one) => one._id) } }).toArray()).map((one) => one._id)
    },
    inTeam: async (id, orgId) => isMemberOf(await users.findOne({ _id: id }), orgId),
    teamExists: async (id) => Boolean(await organizations.findOne({ _id: id })),
    classesTeam: (id) => isClassesTeam({ organizations, ltiPlatforms: db.collection('ltiPlatforms') }, id),
    teamsOwnedBy: async (id) => {
      const held = (await departed.holds(id)).orgIds
      return activeMemberships(await users.findOne({ _id: id })).filter((one) => one.owner && !held.has(one.orgId)).map((one) => one.orgId)
    },
  })
  const core = createProjectsCore({
    stores, access, newId, generateKey: newId, withTransaction, now: () => new Date(clock), hasClaim: isTeamAdmin,
    deleteOwnedSlate: async (slate) => trash.put(await slates.findOne({ _id: slate._id }), { by: 'project deleted' }),
  })
  const named = createNamedAccess({ slateAccess, slates, slateTrash, users, now, forgetProjects: (userId, orgId) => forgetLeft(projects, userId, orgId) })
  const nothing = async () => {}
  const marks = createStudentMarks({ slates, slateTrash, events: stores.slateEvents, comments: stores.comments, slateAccess })
  const service = createRosterService({
    stores: { collection: (name) => db.collection(name), ...stores },
    io: {
      newId, now, audit: nothing, log: () => {}, adminClaim: 'admin-claim', codeKey: 'k', origin: () => 'https://app.example.test',
      isServerAdmin: async (userId) => userId === ADMIN.userId, endSessions: nothing, membersChanged: nothing, sendsMail: () => true,
      seal: (_owner, text) => ({ sealed: String(text) }), open: (_owner, cipher) => cipher.sealed,
      async createAccount({ first, last, email, classroom }) {
        const _id = `acct-${newId()}`
        await users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], ...(classroom && { classroom }), createdByRoster: true })
        return _id
      },
      readers: { oneroster: () => ({ probe: async () => '1.2', read: async () => structuredClone(listed) }) },
      handOverProject: (projectId, to) => core.handOver(projectId, to),
      deleteProject: (projectId) => core.removeClassDrive(projectId),
      leftTeam: (userId, orgId, { until = null } = {}) => core.personLeftTeam(userId, orgId, { keepDrives: true, keepUntil: until }),
      endNamedAccess: (userId, orgId, { until = null, studentsKeep = false } = {}) => named.membershipEnded(userId, orgId, ENDED.roster, { until, studentsKeep }),
      ownerLeft: (userId, orgId, { until = null } = {}) => named.ownerLeft(userId, orgId, ENDED.roster, { until }),
      membershipStarting: named.membershipStarting,
      forgetLeft: named.forgetLeft,
      returned: async (userId, orgId) => { await core.returnedToTeam(userId, orgId); await named.returned(userId, orgId) },
      extendLeft: async (userId, orgIds, until) => { await extendLeft(projects, userId, orgIds, until, new Date(clock)); await named.extendLeft(userId, orgIds, until) },
      expireLeft: async () => { await expireLeft(projects, new Date(clock)); await named.expireLeft() },
      markTouchedBy: marks,
      deleteAccount: createStudentRemoval({
        // the same steps on the same collections as server/roster/meteor.js; what a school's data has none of does nothing
        findUser: (id) => users.findOne({ _id: id }),
        markTouchedBy: marks,
        releaseUploadsOfSlates: async (which) => uploads.released((await uploadKeysOfSlates({ slates, suggestions: db.collection('agentSuggestions') }, which)).keys),
        deleteSlatesForGood: (which) => deleted.removeForGood(slates, which),
        removeSnapshots: (which) => db.collection('slateSnapshots').deleteMany(which),
        personGone: (id) => core.personGone(id),
        purgeTrashOf: (id) => trash.purgeOf(id),
        removeMessages: (which) => db.collection('messages').deleteMany(which),
        removeAccountRows: (id) => named.accountGone(id),
        removeUploadsOfAccount: (user) => uploads.accountRemoved({ userId: user._id, createdAt: user.createdAt }),
        removeUser: (id) => users.deleteOne({ _id: id }),
        removeIntegrationsOfAccount: nothing, removeSuggestionsOfSlates: nothing, removePersonalData: nothing, forgetGrowthOf: nothing, removeAttempts: nothing, eraseCertificatesOf: nothing,
      }),
    },
  })
  const connection = () => connections.findOne({ _id: { $ne: 'art' } })
  const idOf = async (first) => (await users.findOne({ 'profile.firstName': first }))._id
  const signsIn = async (externalId, first) => {
    const _id = `${first.toLowerCase()}Acct`
    await users.insertOne({ _id, profile: { firstName: first }, emails: [{ address: `${first.toLowerCase()}@mvsd.example`, verified: true }] })
    await identities.updateOne({ externalId }, { $set: { userId: _id, linkedAt: new Date(clock), claimedAt: new Date(clock) } })
  }
  const steps = {
    async sync(changes) {
      clock += DAY
      listed = feed(changes ? changes.split(',') : [])
      const { ok, error } = await service.run(await connection(), { trigger: 'schedule' })
      if (!ok && error !== 'roster_stopped') throw new Error(`the sync failed: ${error}`)
    },
    async sweeps(days) { for (let i = 0; i < Number(days); i += 1) { clock += DAY; await service.sweep() } },
    /** Days with every clean-up the server runs: the roster's, the Trash's, the versions' and the uploaded files'. */
    async cleanups(days) {
      for (let i = 0; i < Number(days); i += 1) {
        clock += DAY
        await service.sweep()
        while (await trash.sweep(50) === 50);
        await db.collection('slateSnapshots').deleteMany({ created: { $lt: new Date(clock - SNAPSHOT_TTL_SECONDS * 1000) } })
        await uploads.sweep()
      }
    },
    samSignsIn: () => signsIn('t9', 'Sam'),
    robSignsIn: () => signsIn('t8', 'Rob'),
    /** The people and classes that wait for a person's word are said to be gone: their 30 days start. */
    async confirmGone() {
      const { _id } = await connection()
      for (const { key } of (await service.status(ADMIN, { connectionId: _id })).connections[0].waiting || []) await service.confirmGone(ADMIN, _id, key)
    },
    /** A second district's roster, which names Jordan too. */
    async artSync(changes) {
      if (!(await connections.findOne({ _id: 'art' }))) {
        const { _id, stopped: _stopped, ...like } = await connection()
        await connections.insertOne({ ...like, _id: 'art', districtId: 'or:art', name: 'Art district' })
        await identities.insertOne({ _id: 'art-j1', connectionId: 'art', source: 'oneroster', districtId: 'or:art', externalId: 'j1', role: 'teacher', first: 'Jordan', last: 'Vale', email: 'j1@art.example', userId: await idOf('Jordan'), linkedAt: new Date(clock), claimedAt: new Date(clock), archivedAt: null })
      }
      clock += DAY
      listed = artFeed(changes ? changes.split(',') : [])
      const { ok, error } = await service.run(await connections.findOne({ _id: 'art' }), { trigger: 'schedule' })
      if (!ok) throw new Error(`the sync failed: ${error}`)
    },
    /** A person confirms what the last sync would take away, if it asked (a class that only waits is not taken away). */
    async confirm() { const row = await connection(); if (row.stopped) await service.confirmRemoval(ADMIN, row._id, row.stopped.key) },
    async disconnect() { clock += DAY / 24; await service.disconnect(ADMIN, (await connection())._id) },
  }

  const nameOf = (user) => (user._id === ADMIN.userId ? 'Admin' : user.profile?.firstName || user._id)
  /** Everyone who can sign in: not the roster's own placeholder account (roster/meteor.js refuses it), and not History's twelve students, Kid1 to Kid12, who share nothing with the others. */
  const people = async () => (await users.find({}).toArray()).filter((user) => !user.classroom?.archivedAt && !user.rosterHolder && !/^Kid\d/.test(nameOf(user)))

  /**
   * The highest role this person has on a slate, whichever of their teams is their current one: what the canvas opens it as
   * (openSlateRole). Saving it (canEditNativeSlate) has to say the same.
   */
  async function roleOn(user, board, rows) {
    let best = null
    for (const orgId of new Set([user.orgId, ...activeMemberships(user).map((one) => one.orgId)])) {
      acting = { userId: user._id, orgId }
      const here = { ...user, orgId }
      const projectRoleOf = (slate, person) => access.slateProjectRole(slate, person, { token: false })
      const opened = await openSlateRole({ findSlate: async () => board, findGrant: async () => null, listGrants: async () => rows, slateAdmin, projectRoleOf, now }, board.shareId || board._id, here)
      const role = opened?.accessLevel || null
      const edits = await canEditNativeSlate({ access: slateAccess, guestViews: null, slateAdmin, projectRoleOf, now: now() }, here, board, null, board.shareId || board._id)
      if (edits !== (role === 'EDIT')) throw new Error(`${nameOf(user)} opens ${board._id} as ${role || 'nothing'}, and saving it is ${edits ? 'allowed' : 'refused'}`)
      if ((RANK[role] || 0) > (RANK[best] || 0)) best = role
    }
    acting = null
    return best
  }

  return {
    async step(text) {
      const [name, value] = text.split('=')
      await steps[name](value)
    },
    /** Every student's slate, and 'trash <slate>' for one in a Trash: { roles: { name: role }, classOf: the roster's id of the class whose project it is in }. */
    async opens() {
      const all = await users.find({}).toArray()
      const students = new Set(all.filter((user) => user.classroom?.student).map((user) => user._id))
      const able = await people()
      const out = {}
      for (const board of await slates.find({}).toArray()) {
        if (!students.has(board.userId)) continue
        const project = board.projectId && await projects.findOne({ _id: board.projectId })
        const row = project && await classes.findOne({ projectId: project.rootId })
        const rows = await slateAccess.find({ slateId: board._id }).toArray()
        const roles = {}
        for (const user of able) { const role = await roleOn(user, board, rows); if (role) roles[nameOf(user)] = role }
        out[board._id] = { roles, classOf: row?.externalId || null }
      }
      for (const user of able) {
        for (const { shareId } of (await trash.list({ kind: 'person', userId: user._id })).slates) {
          const row = await slateTrash.findOne({ shareId })
          if (!students.has(row?.userId)) continue
          out[`trash ${shareId}`] ||= { roles: {}, classOf: null }
          out[`trash ${shareId}`].roles[nameOf(user)] = 'SEES'
        }
      }
      return out
    },
    /**
     * Who may open a student's slate at most, worked out here from the roster's own rows and what the student shared, never
     * with the server's code: { slate: Set of the names of people who are not students }.
     *   in a class's project   its teacher and co-teachers, while they are on the roster and the class is theirs
     *   anywhere else          staff on a roster that lists the student, or did until their 30 days are over
     *   both                   someone it, or the student's own project, names
     */
    async staffWhoMay() {
      const people = new Map((await users.find({}).toArray()).map((user) => [user._id, user]))
      const all = (await identities.find({}).toArray()).filter((row) => row.userId)
      const rows = all.filter((row) => !row.archivedAt && !row.tombstone)
      const out = {}
      for (const board of await slates.find({}).toArray()) {
        const may = new Set((await slateAccess.find({ slateId: board._id, endedAt: null }).toArray()).map((one) => one.userId))
        const project = board.projectId && (await projects.findOne({ _id: board.projectId }))
        const root = project && (await projects.findOne({ _id: project.rootId }))
        const cls = root && (await classes.findOne({ projectId: root._id }))
        if (root?.ownerId === board.userId) for (const one of await stores.projectAccess.find({ projectId: root._id }).toArray()) may.add(one.userId)
        if (cls) for (const row of rows) { if (row.connectionId === cls.connectionId && row.role !== 'student' && (row.userId === cls.teacherUserId || cls.coTeacherIds.includes(row.externalId))) may.add(row.userId) }
        else {
          const on = new Set(all.filter((row) => row.userId === board.userId && row.role === 'student').map((row) => row.connectionId))
          for (const row of rows) if (row.role !== 'student' && on.has(row.connectionId)) may.add(row.userId)
        }
        out[board._id] = new Set([...may].filter((id) => people.has(id)).map((id) => nameOf(people.get(id))))
      }
      // in a Trash: the student's own, and staff on their roster
      for (const row of await slateTrash.find({}).toArray()) {
        const on = new Set(all.filter((one) => one.userId === row.userId && one.role === 'student').map((one) => one.connectionId))
        out[`trash ${row.shareId}`] = new Set(rows.filter((one) => one.role !== 'student' && on.has(one.connectionId) && people.has(one.userId)).map((one) => nameOf(people.get(one.userId))))
      }
      return out
    },
    /** The names of the students with an account. */
    async students() { return new Set((await users.find({ 'classroom.student': true }).toArray()).map(nameOf)) },
    /**
     * A slate added to the school. where: 'k-bio-3' (that class's project), a project's id, or null; names: { Eli: 'EDIT' }.
     * saves: who saved it after it was made, each a name, or { visitor } for a guest; null: the log of its saves is gone.
     * file: an uploaded file it shows.
     */
    async addSlate(_id, owner, where = null, names = {}, { saves = [], file = null } = {}) {
      const user = await users.findOne({ 'profile.firstName': owner })
      const cls = where && (await classes.findOne({ externalId: where }))
      const project = where && (await projects.findOne({ _id: cls?.projectId || where }))
      const orgId = project?.orgId || user.orgId
      await slates.insertOne({ _id, shareId: _id, userId: user._id, orgId, ...(project && { projectId: project._id }), options: { name: _id, isPrivate: true, isPublic: false, isUnlisted: false }, nodes: { nodes: file ? [{ options: { id: 'n1', image: `https://cdn.example.test/${file}` } }] : [] }, revision: 1 + (saves?.length ?? 6), created: clock, lastSaved: clock })
      if (file) files.set(file, user._id)
      const by = [owner, ...(saves || [])]
      if (saves) for (const [i, one] of by.entries()) await stores.slateEvents.insertOne({ _id: `${_id}:${i + 1}`, slateId: _id, revision: i + 1, at: new Date(clock), source: 'canvas', actor: one.visitor ? { kind: 'guest', userId: null, visitor: one.visitor } : { kind: 'person', userId: await idOf(one) }, notes: ['n1'], properties: 1, fields: [] })
      for (const [name, role] of Object.entries(names)) await slateAccess.insertOne({ _id: `private_${name}_${_id}`, slateId: _id, type: 'private', userId: await idOf(name), slateAccessPermissionId: role, owningUserId: user._id, orgId, accessKey: `key-${name}-${_id}` })
    },
    idOf,
    /** What people leave on a slate: a comment, a line in its chat, a transcript, and a version of it (who: a name). */
    async leaveOn(slateId, who) {
      const userId = await idOf(who)
      const { shareId } = await slates.findOne({ _id: slateId })
      const board = await slates.findOne({ _id: slateId })
      await stores.comments.insertOne({ _id: `comment-${who}-${slateId}`, slateId, nodeId: 'n1', createdByUserId: userId, createdByUserName: who, text: 'Look here', timestamp: clock })
      await db.collection('messages').insertMany([{ _id: `chat-${who}-${slateId}`, slateShareId: shareId, userId, text: 'Hello' }, { _id: `told-${who}-${slateId}`, slateId, userId: board.userId, text: 'New comment' }])
      await db.collection('transcripts').insertOne({ _id: `talk-${who}-${slateId}`, slateShareId: shareId, text: 'We said' })
      await db.collection('slateSnapshots').insertOne({ _id: `version-${who}-${slateId}`, slateId, userId, snapshot: JSON.stringify(board), created: new Date(clock) })
    },
    async commentOn(slateId, who) { await stores.comments.insertOne({ _id: `comment-${who}-${slateId}`, slateId, nodeId: 'n1', createdByUserId: await idOf(who), createdByUserName: who, text: 'Look here', timestamp: clock }) },
    /** The uploaded files still stored. */
    files: () => [...files.keys()].sort(),
    /**
     * Another of the app's servers, with what it keeps in memory of its own, on the real clock. asks(name, slateId): what it
     * answers now. follow(name, slateId): an open canvas there, as { comments: its comments still come, writes and reads: the
     * canvas's own seat and a read-only one still stand }, looked at until look() has nothing left to end.
     * lost: what never arrives there. 'notice': that something changed, so only the regular pass can find it (its clock runs a
     * minute for every look); 'relay': the first two messages to the relay.
     */
    otherServer() {
      const kept = createStaffReach({ identities, classes, users, projects })
      const right = async (user, slate) => kept.slateAdmin(user, slate, { teamAdmin: Boolean(user.orgId && user.orgId === slate.orgId && (await permissions.findOne({ userId: user._id, orgId: slate.orgId, claimId: 'admin-claim' })) && !(await departed.heldTeam(user._id, slate.orgId))) })
      const doors = createProjectAccess({ projects, projectAccess: stores.projectAccess, users, heldDrives: (id) => departed.heldDrives(id), driveRight: (id, drive) => kept.driveRight(id, drive), slateReach: (id, slate) => kept.slateReach(id, slate),
        isTeamAdmin: async (id) => { const { orgId } = await users.findOne({ _id: id }); return Boolean(orgId && (await permissions.findOne({ userId: id, orgId, claimId: 'admin-claim' })) && !(await departed.heldTeam(id, orgId))) } })
      const open = {
        findSlate: (query) => slates.findOne(query), findGrant: (query) => slateAccess.findOne(query), listGrants: (query) => slateAccess.find(query).toArray(),
        slateAdmin: right, projectRoleOf: (board, user) => doors.slateProjectRole(board, user, { token: false }), access: slateAccess, guestViews: db.collection('guestViews'),
      }
      const asks = async (name, slateId) => (await openSlateRole(open, slateId, await users.findOne({ 'profile.firstName': name })))?.accessLevel || null
      return {
        asks,
        async follow(name, slateId, { lost = null } = {}) {
          let ahead = 0
          let drops = lost === 'relay' ? 2 : 0
          const clockThere = () => Date.now() + ahead
          const userId = await idOf(name)
          const state = { comments: true, writes: true, reads: true }
          // only the slate's own mark is heard here (polled), so what is found is what the mark or the regular pass brings
          const live = createLiveRecheck({
            async open(key, tell) {
              if (lost === 'notice' || !key.startsWith('slate:')) return { stop() {} }
              let last = JSON.stringify((await slates.findOne({ _id: slateId }))?.sharingRevision)
              const timer = setInterval(async () => { const next = JSON.stringify((await slates.findOne({ _id: slateId }))?.sharingRevision); if (next !== last) { last = next; tell({ when: 'mark' }) } }, 25)
              return { stop: () => clearInterval(timer) }
            },
            readSlate: (id) => slates.findOne({ _id: id }),
            driveIdOf: async (projectId) => (await doors.driveOf(projectId))?._id ?? null,
          })
          const watcher = live.keep({ slateId, userId, name: 'reads', ask: async () => Boolean(await asks(name, slateId)), end: () => { state.comments = false } })
          await watcher.ready
          const check = async (ask) => relayAccess(open, { ...ask, user: await users.findOne({ _id: ask.userId }) })
          // a lost notice: the mark the roster's change puts on slates and projects never shows here
          const unmarked = (collection) => (lost !== 'notice' ? collection : { findOne: (...args) => collection.findOne(...args), find: (query, options) => ({ toArray: async () => (await collection.find(query, options).toArray()).map(({ sharingRevision, ...row }) => row) }) }) // eslint-disable-line no-unused-vars
          const printsOf = createSeatPrints({ slates: unmarked(slates), slateAccess, projects: unmarked(projects), projectAccess: stores.projectAccess, users, permissions, apiTokens: db.collection('slateApiTokens'), identities, classes })
          const seats = createRelaySeats({
            check, onError: (error) => { throw error }, now: clockThere, post: async ({ ends = [] }) => { if (ends.length && drops > 0) { drops -= 1; return 'away' } for (const { n, role } of ends) { if (role === 'none') state[n] = false } return 'ok' },
            prints: printsOf,
          })
          const exp = Math.floor(Date.now() / 1000) + 3600
          for (const [n, readOnly] of [['writes', false], ['reads', true]]) { const ask = { userId, shareId: slateId, readOnly }; seats.issued(ask, await check(ask), { n, exp, soft: null }) }
          await seats.look()
          // the server's one regular pass over what is open on class slates (link-protection/regular-pass.mjs)
          const board = await slates.findOne({ _id: slateId })
          const pass = regularPass?.({ prints: printsOf, slates: unmarked(slates), projects: unmarked(projects), users, identities, classes, now: clockThere })
          await pass?.add({ slate: board, userId }, watcher.check)
          return { state, look: () => { if (lost) ahead += lost === 'notice' ? 60_000 : 15_000; return Promise.all([seats.look(), pass?.look()]) }, stop: () => { watcher.leave(); pass?.stop() } }
        },
      }
    },
    /** The students' slates a list or an export of this person's teams holds for them as a team admin (staff-reach.mjs teamListExclusion). */
    async listed(name) {
      const user = await users.findOne({ 'profile.firstName': name })
      const students = new Set((await users.find({ 'classroom.student': true }).toArray()).map((one) => one._id))
      const out = []
      for (const orgId of new Set([user.orgId, ...activeMemberships(user).map((one) => one.orgId)].filter(Boolean))) {
        if (!(await permissions.findOne({ userId: user._id, orgId, claimId: 'admin-claim' }))) continue
        const without = await reach().teamListExclusion(user._id, orgId)
        for (const row of await slates.find({ $and: [{ orgId }, ...(without ? [without] : [])] }).toArray()) if (students.has(row.userId)) out.push(row._id)
      }
      return out.sort()
    },
    /** Another account has this student's roster row from now on: theirs is a student account no roster knows. */
    async rowTaken(name) { await identities.updateOne({ userId: await idOf(name) }, { $set: { userId: 'someone-else' } }) },
    /** The class's row, and whether its project is there: { row, project }, both null when it is deleted. */
    async classNamed(externalId) {
      const row = await classes.findOne({ externalId })
      return { row, project: row?.projectId ? await projects.findOne({ _id: row.projectId }) : null }
    },
    /** What this person's Trash lists, as slate ids. */
    slateRow: (id) => db.collection('slates').findOne({ _id: id }, { projection: { 'options.name': 0, nodes: 0, shareId: 0, _id: 0 } }),
    userOf: (id) => db.collection('users').findOne({ _id: id }),
    async trashOf(name) { return (await trash.list({ kind: 'person', userId: await idOf(name) })).slates.map((one) => one.shareId) },
    /** Where one of these ids is still written: ['slates noah-own', ...]. */
    async leftOf(ids) {
      const out = []
      for (const { name } of await db.listCollections().toArray()) {
        for (const row of await db.collection(name).find({}).toArray()) {
          const text = JSON.stringify(row)
          if (ids.some((id) => text.includes(`"${id}"`))) out.push(`${name} ${row._id}`)
        }
      }
      return out.sort()
    },
    /** The door rule itself, for a caller that works a team admin's right out on its own and passes a plain true. */
    async plainTrue(name, slateId) {
      const [user, board] = [await users.findOne({ 'profile.firstName': name }), await slates.findOne({ _id: slateId })]
      return resolveSlateRole(board, { ...user, orgId: board.orgId }, true, [])
    },
    /** The name of the teacher the roster names for each class, where they are on it and really have the class: { externalId: name }. */
    async teachers() {
      const out = {}
      for (const row of await classes.find({}).toArray()) {
        const identity = await identities.findOne({ connectionId: row.connectionId, externalId: row.primaryTeacherId })
        if (!identity?.userId || identity.archivedAt || identity.userId !== row.teacherUserId) continue
        out[row.externalId] = nameOf(await users.findOne({ _id: identity.userId }))
      }
      return out
    },
    /** The names of the staff on the roster now (someone who left has no row at all after 30 days). */
    async staff() {
      const rows = await identities.find({ role: { $ne: 'student' }, archivedAt: null }).toArray()
      return new Set((await users.find({ _id: { $in: rows.map((row) => row.userId).filter(Boolean) } }).toArray()).map(nameOf))
    },
  }
}
