// Who the Share dialog offers (slateAccess.recipients) and the dialog's first-open link setup, for a student account
// (Slatebox Classes, parity w1b). A student sees only their teachers and co-teachers, and classmates by first name and
// last initial where the class allows group work, as the roster says (imports/api/common/classroom.mjs studentSees);
// never the rest of the teacher's team. Everyone else sees their teammates as before.
// Run: node --test scripts/share-recipients.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createShareRecipients, studentClasses } from '../web/app/server/sharing/share-recipients.mjs'
import { isMemberOf } from '../web/app/server/teams/memberships.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const STUDENT = { student: true, ageBand: '13-17', source: 'roster' }
const person = (_id, firstName, lastName, extra = {}) => ({ _id, orgId: 'org1', profile: { firstName, lastName }, ...extra })

function world() {
  const people = [
    person('olga', 'Olga', 'Owens', { isOrgOwner: true }),
    person('tom', 'Tom', 'Teach'),
    person('cora', 'Cora', 'Cotaught', { teams: [{ orgId: 'org1', role: 'coteacher' }] }),
    person('sam', 'Sam', 'Student', { classroom: STUDENT, teams: [{ orgId: 'org1', role: 'student' }] }),
    person('ann', 'Ann', 'Lopez', { classroom: STUDENT, teams: [{ orgId: 'org1', role: 'student' }] }),
    person('ben', 'Ben', 'Nguyen', { classroom: STUDENT, teams: [{ orgId: 'org1', role: 'student' }] }),
    person('zed', 'Zed', 'Zimmer'),
    // in Sam's class on the roster, but not a member of this team: never offered
    { _id: 'away', orgId: 'org9', profile: { firstName: 'Away', lastName: 'Elsewhere' } },
  ]
  const usersRows = libraryCollection(people)
  // the members selector is an $or with $elemMatch (memberships.mjs): answered here by the same rule, isMemberOf
  const users = {
    ...usersRows,
    findOne: usersRows.findOne,
    find(selector, options) {
      if (!selector.$and) return usersRows.find(selector, options)
      const orgId = selector.$and[0].$or[0].orgId
      const not = selector.$and[1]._id.$ne
      const sent = new Set(['_id', ...Object.keys(options.projection).map((path) => path.split('.')[0])]) // the fields asked for, as MongoDB sends them
      const noHolder = '$exists' in (selector.$and[1].rosterHolder || {})
      return { toArray: async () => usersRows.docs.filter((u) => u._id !== not && isMemberOf(u, orgId) && !(noHolder && u.rosterHolder)).map((u) => Object.fromEntries(Object.entries(structuredClone(u)).filter(([key]) => sent.has(key)))) }
    },
  }
  const slates = libraryCollection([
    { _id: 's-sam', userId: 'sam', orgId: 'org1' },
    { _id: 's-olga', userId: 'olga', orgId: 'org1' },
  ])
  const identities = libraryCollection([
    { _id: 'i1', connectionId: 'c1', externalId: 'x-sam', userId: 'sam', role: 'student' },
    { _id: 'i2', connectionId: 'c1', externalId: 'x-ann', userId: 'ann', role: 'student' },
    { _id: 'i3', connectionId: 'c1', externalId: 'x-ben', userId: 'ben', role: 'student' },
    { _id: 'i4', connectionId: 'c1', externalId: 'x-cora', userId: 'cora', role: 'teacher' },
    { _id: 'i5', connectionId: 'c1', externalId: 'x-away', userId: 'away', role: 'student' },
  ])
  const classes = libraryCollection([
    // group work: classmates see each other by first name and last initial
    { _id: 'A', connectionId: 'c1', teacherUserId: 'olga', coTeacherIds: ['x-cora'], studentIds: ['x-sam', 'x-ann', 'x-away'], groupWork: true, archivedAt: null },
    // no group work: Sam sees the teacher, not Ben
    { _id: 'B', connectionId: 'c1', teacherUserId: 'tom', coTeacherIds: [], studentIds: ['x-sam', 'x-ben'], groupWork: false, archivedAt: null },
    // an archived class is not one Sam sits in now
    { _id: 'C', connectionId: 'c1', teacherUserId: 'zed', coTeacherIds: [], studentIds: ['x-sam'], groupWork: true, archivedAt: new Date('2026-06-01') },
  ])
  return { users, slates, identities, classes, recipients: createShareRecipients({ users, slates, identities, classes }) }
}

const names = (rows) => rows.map((r) => `${r.profile.firstName} ${r.profile.lastName}`.trim()).sort()

test('a student sees only their teachers, co-teachers and group-work classmates (first name, last initial)', async () => {
  const w = world()
  const rows = await w.recipients('sam', 's-sam')
  assert.deepEqual(names(rows), ['Ann L.', 'Cora Cotaught', 'Olga Owens', 'Tom Teach'])
  assert.ok(!rows.some((r) => ['ben', 'zed', 'away', 'sam'].includes(r._id)), 'not a classmate without group work, not the rest of the team, not outside the team')
  for (const row of rows) assert.deepEqual(Object.keys(row).sort(), ['_id', 'profile'], 'nothing but a name is sent')
})

test('a teacher sees every teammate as before', async () => {
  const w = world()
  const rows = await w.recipients('olga', 's-olga')
  assert.deepEqual(rows.map((r) => r._id).sort(), ['ann', 'ben', 'cora', 'sam', 'tom', 'zed'])
})

test('nobody sees recipients for a slate that is not theirs, or without a team', async () => {
  const w = world()
  assert.deepEqual(await w.recipients('sam', 's-olga'), [])
  assert.deepEqual(await w.recipients(null, 's-sam'), [])
  assert.deepEqual(await w.recipients('away', 's-sam'), [])
  // a student with no roster stores to read sees nobody (never the whole team)
  const bare = createShareRecipients({ users: w.users, slates: w.slates })
  assert.deepEqual(await bare('sam', 's-sam'), [])
})

test('studentClasses: the roster classes in account ids, an archived class left out', async () => {
  const w = world()
  const mine = await studentClasses(w, 'sam')
  assert.equal(mine.length, 2)
  assert.deepEqual(mine[0], { teacherIds: ['olga'], coTeacherIds: ['cora'], studentIds: ['sam', 'ann', 'away'], groupWork: true })
  assert.deepEqual(mine[1], { teacherIds: ['tom'], coTeacherIds: [], studentIds: ['sam'], groupWork: false })
})

test('the Meteor method answers through the one recipients rule (no team-wide list of its own)', () => {
  const access = read('server/methods/slateAccess.js')
  const method = access.slice(access.indexOf('method[CONSTANTS.methods.slateAccess.recipients]'), access.indexOf('// The activity log'))
  assert.match(method, /return shareRecipients\(this\.userId, slateId\)/)
  assert.doesNotMatch(method, /withMembers/)
  assert.match(access, /createShareRecipients\(\{\s*users: Meteor\.users\.rawCollection\(\),\s*slates: Slates\.rawCollection\(\),\s*get identities\(\) \{ return rosterCollection\('rosterIdentities'\) \},\s*get classes\(\) \{ return rosterCollection\('rosterClasses'\) \},/)
})

test('configureLink initialize: where the sharing rule refuses the person, the first-open setup writes nothing and hands back no key', () => {
  const access = read('server/methods/slateAccess.js')
  const method = access.slice(access.indexOf('method[CONSTANTS.methods.slateAccess.configureLink]'), access.indexOf('method[CONSTANTS.methods.slateAccess.configureMember]'))
  const guard = method.indexOf("if (initialize && type !== 'private' && await sharingRefusalFor(slateId, this.userId, type === 'public' ? 'publish' : 'publicLink')) return undefined")
  assert.ok(guard > 0, 'initialize asks the sharing rule')
  assert.ok(guard < method.indexOf('await changeSharing('), 'before anything is written')
  assert.match(method, /if \(!initialize && type !== 'private'\) await refuseSharing\(slateId, this\.userId, type === 'public' \? 'publish' : 'publicLink'\)/, 'a person\'s change is refused as before')
  assert.match(access.slice(access.indexOf('async function sharingRefusalFor'), access.indexOf('async function changeSharing')), /sharingRefusal\(\{ user, board, inArchive: Boolean\(board\?\.projectId\) && await slateInArchive\(board\), endedClass: Boolean\(board\) && await goesWithEndedClass\(board\._id\), kind \}\)/)
})

test('a roster\'s holder account, in the team its classes wait in, is offered to nobody', async () => {
  const w = world()
  const before = (await w.recipients('olga', 's-olga')).map((u) => u._id)
  w.users.docs.push({ _id: 'rosterholder-c1', profile: { firstName: 'Unattended', lastName: 'classes' }, emails: [], rosterHolder: { connectionId: 'c1' }, teams: [{ orgId: 'org1', owner: true }] })
  assert.deepEqual((await w.recipients('olga', 's-olga')).map((u) => u._id), before)
})

test('a teammate without a name is told by what the person sharing already reads of them, and two are never the same', async () => {
  const w = world()
  const bare = (_id, address, extra = {}) => ({ _id, orgId: 'org1', profile: {}, emails: [{ address }], ...extra })
  w.users.docs.push(bare('n1', 'ben@print.example'), bare('n2', 'ben@press.example'), bare('n3', 'eve@print.example'), { _id: 'n4', orgId: 'org1' },
    bare('n5', 'pupil.name@school.example', { classroom: STUDENT, teams: [{ orgId: 'org1', role: 'student' }] }))
  w.slates.docs.push({ _id: 's-zed', userId: 'zed', orgId: 'org1' }, { _id: 's-cora', userId: 'cora', orgId: 'org1' })
  const { users, slates, identities, classes } = w
  const asked = []
  const recipients = createShareRecipients({ users, slates, identities, classes, seesAddresses: async (id, orgId) => { asked.push([id, orgId]); return id === 'olga' } })
  const labels = async (userId, slateId) => Object.fromEntries((await recipients(userId, slateId)).filter((row) => 'label' in row).map((row) => [row._id, row.label]))
  // someone the team page shows the addresses
  assert.deepEqual(await labels('olga', 's-olga'), { n1: 'ben@print.example', n2: 'ben@press.example', n3: 'eve@print.example', n4: 'Teammate', n5: 'pupil.name@school.example' })
  // a member it does not: the first part, as on every slate of the team; nothing of a student's address
  assert.deepEqual(await labels('zed', 's-zed'), { n1: 'ben 1', n2: 'ben 2', n3: 'eve', n4: 'Teammate 1', n5: 'Teammate 2' })
  // a co-teacher of one class has no list of the team: nothing of an address
  assert.deepEqual(await labels('cora', 's-cora'), { n1: 'Teammate 1', n2: 'Teammate 2', n3: 'Teammate 3', n4: 'Teammate 4', n5: 'Teammate 5' })
  assert.deepEqual(asked, [['olga', 'org1'], ['zed', 'org1'], ['cora', 'org1']], 'the right is asked for in the team the slate is in')
  for (const row of await recipients('zed', 's-zed')) assert.ok(!('emails' in row) && !('classroom' in row), 'only the word is sent')
})

test('a student never reads an address: a teacher without a name is a teammate', async () => {
  const w = world()
  delete w.users.docs.find((u) => u._id === 'tom').profile
  w.users.docs.find((u) => u._id === 'tom').emails = [{ address: 'tom@school.example' }]
  const { users, slates, identities, classes } = w
  const rows = await createShareRecipients({ users, slates, identities, classes, seesAddresses: async () => true })('sam', 's-sam')
  assert.equal(rows.find((row) => row._id === 'tom').label, 'Teammate')
  assert.doesNotMatch(JSON.stringify(rows), /@|tom@/)
})
