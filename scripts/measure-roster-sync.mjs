// Times a large roster's syncs over a real MongoDB, with people signing in by school portal and by card meanwhile.
//   node --import ./scripts/one-engine.mjs scripts/measure-roster-sync.mjs [students] [classes]
// The defaults are one large district: 20,000 students and 2,000 classes, five classes each. Made-up names, a database of
// its own that is dropped at the end. Run by hand: it is no test, and the first sync takes minutes.
import { randomUUID } from 'node:crypto'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { createRosterService } from '../web/app/server/roster/service.mjs'
import { readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { createProjectAccess } from '../web/app/server/projects/project-access.mjs'
import { createProjectsCore } from '../web/app/server/projects/core.mjs'
import { openReplicaSet } from './mongo-replset.mjs'
import { CLASSES, csv, sampleZip } from './fixtures/roster/oneroster-sample.mjs'

const STUDENTS = Number(process.argv[2]) || 20_000
const COUNT = Number(process.argv[3]) || 2_000
const TEACHERS = Math.ceil(COUNT / 4)
const EACH = 5
const admin = { kind: 'person', userId: 'admin' }
const log = (line) => console.log(line) // eslint-disable-line no-console

function file({ moved = false } = {}) {
  const at = '2026-08-01T00:00:00Z'
  const user = (id, role, grade, email) => [id, 'active', at, 'true', 's2', role, id, '', `First${id}`, `Last${id}`, '', id, email, '', '', '', grade, '']
  const seat = (cls, id, role) => [`e-${cls}-${id}`, 'active', '', `k${cls}`, 's2', id, role, String(role === 'teacher'), '', '']
  const header = CLASSES.split('\r\n')[0].split(',')
  const teacherOf = (cls) => `t${(moved && cls % 50 === 0 ? cls + 1 : cls) % TEACHERS}`
  const rows = []
  for (let cls = 0; cls < COUNT; cls += 1) rows.push(seat(cls, teacherOf(cls), 'teacher'))
  // from one sync to the next, one student in fifty changes one class
  for (let s = 0; s < STUDENTS; s += 1) for (let i = 0; i < EACH; i += 1) rows.push(seat((s + i * 7 + (moved && i === 0 && s % 50 === 0 ? 3 : 0)) % COUNT, `u${s}`, 'student'))
  return sampleZip({ overrides: {
    'users.csv': csv([['sourcedId', 'status', 'dateLastModified', 'enabledUser', 'orgSourcedIds', 'role', 'username', 'userIds', 'givenName', 'familyName', 'middleName', 'identifier', 'email', 'sms', 'phone', 'agentSourcedIds', 'grades', 'password'],
      ...Array.from({ length: TEACHERS }, (_, i) => user(`t${i}`, 'teacher', '', `t${i}@mvsd.example`)), ...Array.from({ length: STUDENTS }, (_, i) => user(`u${i}`, 'student', '09', ''))]),
    'classes.csv': csv([header, ...Array.from({ length: COUNT }, (_, i) => [`k${i}`, 'active', at, `Class ${i}`, '09', 'c-bio', `C${i}`, 'scheduled', '', 's2', 'y27,fall', 'science', '', '1'])]),
    'enrollments.csv': csv([['sourcedId', 'status', 'dateLastModified', 'classSourcedId', 'schoolSourcedId', 'userSourcedId', 'role', 'primary', 'beginDate', 'endDate'], ...rows]),
  } })
}

const mongo = await openReplicaSet('SLATEBOX_TEST_WORKSHOP_MONGO_PORT')
const db = mongo.client.db(`roster_large_${randomUUID().slice(0, 8)}`)
try {
  const names = { users: 'users', organizations: 'organizations', permissions: 'permissions', projects: 'projects', projectAccess: 'projectAccess', slates: 'slates', connections: 'rosterConnections', identities: 'rosterIdentities', classes: 'rosterClasses', runs: 'rosterRuns' }
  const stores = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, db.collection(name)]))
  // the indexes the server makes (server/roster/meteor.js, server/projects, server/teams)
  for (const [store, keys, options] of [
    ['users', { 'emails.address': 1 }, { unique: true, sparse: true }], ['users', { 'teams.orgId': 1 }], ['users', { orgId: 1 }], ['permissions', { userId: 1 }], ['permissions', { orgId: 1 }],
    ['identities', { connectionId: 1, externalId: 1 }, { unique: true }], ['identities', { userId: 1 }], ['classes', { connectionId: 1, externalId: 1 }, { unique: true }], ['classes', { teacherUserId: 1 }], ['classes', { 'movedFrom.userId': 1 }, { sparse: true }],
    ['connections', { source: 1, districtId: 1 }], ['runs', { connectionId: 1, startedAt: -1 }], ['organizations', { 'classroom.teacherId': 1 }, { sparse: true }], ['projects', { rootId: 1 }], ['projectAccess', { projectId: 1 }], ['projectAccess', { userId: 1 }], ['slates', { projectId: 1 }], ['slates', { userId: 1 }],
  ]) await stores[store].createIndex(keys, options)
  const newId = () => randomUUID().replaceAll('-', '').slice(0, 17)
  const access = createProjectAccess({ projects: stores.projects, projectAccess: stores.projectAccess, users: stores.users })
  const core = createProjectsCore({ stores, access, newId, withTransaction: (fn) => mongo.client.withSession((session) => session.withTransaction(() => fn(session))) })
  const service = createRosterService({ stores: { collection: (name) => db.collection(name), ...stores }, io: {
    newId, now: () => Date.now(), audit: async () => {}, log, codeKey: 'k', adminClaim: 'admin-claim', origin: () => 'https://app.example.test',
    isServerAdmin: async (userId) => userId === admin.userId, endSessions: async () => {}, endNamedAccess: async () => {}, membershipStarting: async () => {}, sendsMail: () => true,
    async createAccount({ first, last, email, classroom }) {
      const _id = newId()
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, ...(email && { emails: [{ address: email, verified: false }] }), createdByRoster: true, ...(classroom && { classroom }) })
      return _id
    },
    handOverProject: (projectId, to) => core.handOver(projectId, to), readers: { csv: (bytes) => readOneRosterZip(bytes) },
  } })
  await stores.users.insertOne({ _id: admin.userId, profile: {} })

  let connectionId
  const middle = (list, part) => list[Math.min(list.length - 1, Math.floor(list.length * part))]?.toFixed(0) ?? '-'
  const ways = { portal: [], teacher: [], card: [] }
  const failed = {}
  const cards = []
  async function signIn(kind, act) {
    const start = performance.now()
    try { await act(); ways[kind].push(performance.now() - start) } catch (error) { failed[`${kind} ${error.code || error.message}`] = (failed[`${kind} ${error.code || error.message}`] || 0) + 1 }
  }
  /** One sync, with a portal student, a teacher and (once cards are printed) a card every 100 ms until it ends. */
  async function timed(name, bytes) {
    for (const list of Object.values(ways)) list.length = 0
    for (const key of Object.keys(failed)) delete failed[key]
    const delay = monitorEventLoopDelay({ resolution: 10 })
    let running = true
    const people = (async () => {
      for (let i = 0; running; i += 1) {
        const districtId = (await stores.connections.findOne({}))?.districtId
        const who = (externalId, types) => ({ source: 'csv', districtId, externalId, types })
        const s = Math.floor(Math.random() * STUDENTS)
        if (districtId) {
          const card = cards.length && cards[i % cards.length]
          await Promise.all([
            signIn('portal', () => service.signInRostered(who(`u${s}`, ['student']))),
            signIn('teacher', () => service.signInRostered(who(`t${2 + (i % 3)}`, ['teacher']))),
            card && signIn('card', () => service.signInWithCard(card)),
          ])
        }
        await new Promise((resolve) => { setTimeout(resolve, 100) })
      }
    })()
    delay.enable()
    const start = performance.now()
    const out = await service.importCsv(admin, { bytes, ...(connectionId ? { connectionId } : { scope: 'district', name: 'Large district' }) })
    const seconds = (performance.now() - start) / 1000
    running = false
    delay.disable()
    await people
    log(`${name}: ${seconds.toFixed(1)} s, ${out.changes} changes; the server's longest pause ${(delay.max / 1e6).toFixed(0)} ms`)
    for (const [kind, list] of Object.entries(ways)) if (list.length) { list.sort((a, b) => a - b); log(`  ${kind}: ${list.length} sign-ins, median ${middle(list, 0.5)} ms, 95th ${middle(list, 0.95)} ms, slowest ${middle(list, 1)} ms`) }
    if (Object.keys(failed).length) log(`  refused: ${JSON.stringify(failed)}`)
    connectionId = out.connectionId
  }
  const [first, second] = [file(), file({ moved: true })]
  log(`${STUDENTS} students, ${COUNT} classes, ${TEACHERS} teachers, ${STUDENTS * EACH} places; the file is ${(first.length / 1e6).toFixed(1)} MB`)
  await timed('first sync', first)
  // three teachers link, and one of them prints cards
  for (const id of ['t2', 't3', 't4']) {
    const { userId } = await stores.identities.findOne({ externalId: id })
    await stores.users.updateOne({ _id: userId }, { $set: { 'emails.0.verified': true } })
    const { districtId } = await stores.connections.findOne({ _id: connectionId })
    await service.linkAccount({ kind: 'person', userId }, { source: 'csv', districtId, externalId: id, types: ['teacher'] })
  }
  const cls = await stores.classes.findOne({ primaryTeacherId: 't2' })
  const printed = await service.cards({ kind: 'person', userId: cls.teacherUserId }, cls._id)
  for (const { link } of printed.cards) { const [, cardId, secret] = link.match(/\/c\/card\/([^#]+)#s=(.+)$/); cards.push({ cardId, secret }) }
  await timed('a sync with nothing new', first)
  await timed('a sync where 1 student in 50 changed a class and 1 class in 50 its teacher', second)
} finally {
  await db.dropDatabase()
  await mongo.close()
}
