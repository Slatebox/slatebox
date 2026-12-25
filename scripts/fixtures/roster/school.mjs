// The sample school (oneroster-sample.mjs) on a OneRoster feed, for the tests that change what the feed answers
// (scripts/roster-safety.test.mjs): server/roster's service on in-memory stores, connected and synced once.
import { buildEntry } from '../../../web/app/server/audit/events.mjs'
import { createRosterService } from '../../../web/app/server/roster/service.mjs'
import { readOneRosterZip } from '../../../web/app/server/roster/oneroster-csv.mjs'
import { memoryCollection } from './memory-store.mjs'
import { sampleZip } from './oneroster-sample.mjs'

export const DAY = 24 * 60 * 60 * 1000
export const HOUR = 60 * 60 * 1000
export const ADMIN = { kind: 'person', userId: 'district-admin' }
const LISTS = ['orgs', 'terms', 'courses', 'classes', 'users', 'enrollments']

/** The sample roster as a reader gives it, each list cut to the rows keep[list](row, index) says yes to. */
export function rosterOf(keep = {}, extra = {}, zip = {}) {
  const { roster } = readOneRosterZip(sampleZip(zip))
  for (const list of LISTS) if (keep[list]) roster[list] = roster[list].filter(keep[list])
  return { ...roster, source: 'oneroster', ...extra }
}

/** A school of n students in one teacher's class each of size, beside the sample one: big(12, 4) is three classes. */
export function big(students, size) {
  const roster = rosterOf()
  for (let i = 0; i < students; i += 1) {
    const at = Math.floor(i / size)
    if (i % size === 0) {
      roster.users.push({ externalId: `bt${at}`, role: 'teacher', first: 'Tess', last: 'Hall', email: null, grades: [], orgIds: ['s2'], status: 'active' })
      roster.classes.push({ externalId: `bk${at}`, title: `History ${at}`, courseId: null, schoolId: 's2', termIds: ['fall'], period: null, status: 'active' })
      roster.enrollments.push({ externalId: `bte${at}`, classId: `bk${at}`, userId: `bt${at}`, role: 'teacher', primary: true, status: 'active' })
    }
    roster.users.push({ externalId: `b${i}`, role: 'student', first: 'Kid', last: 'Zed', email: null, grades: ['09'], orgIds: ['s2'], status: 'active' })
    roster.enrollments.push({ externalId: `be${i}`, classId: `bk${at}`, userId: `b${i}`, role: 'student', primary: false, status: 'active' })
  }
  return roster
}

const NAMES = ['Ada', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jan', 'Kai', 'Lou']
/** Bio aside, one class (bk0) of 12, each under a name of their own; moved: how many of them come under the next one's name. */
export function twelve(moved = 0) {
  const roster = big(12, 12)
  roster.users = roster.users.map((u) => {
    const i = /^b(\d+)$/.test(u.externalId) ? Number(u.externalId.slice(1)) : -1
    return i < 0 ? u : { ...u, first: NAMES[(i + (i < moved ? 1 : 0)) % 12], last: 'Zed' }
  })
  return roster
}

/** A connected school on a feed. first: the roster of its first sync; collection(name): other stores to run on. */
export async function feedWorld({ first = rosterOf(), start = Date.parse('2026-09-01T12:00:00Z'), source = null, collection = () => memoryCollection() } = {}) {
  let clock = start
  let ids = 0
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs', 'held', 'slateTrash', 'slateAccess', 'presentations', 'slateEvents', 'comments'].map((name) => [name, collection(name)]))
  // any other collection by its name, as the database gives it; the ones above by theirs
  const named = { slates: stores.slates, projects: stores.projects, slateTrash: stores.slateTrash, slateAccess: stores.slateAccess, slatePresentations: stores.presentations, comments: stores.comments }
  stores.collection = (name) => (named[name] ||= collection(name))
  const deleted = { accounts: [], projects: [] }
  const audit = []
  const logged = []
  const feed = [first]
  const io = {
    newId: () => `id${(ids += 1)}`,
    now: () => clock,
    // what the log itself would refuse is no entry here either
    audit: async (entry) => { buildEntry({ scope: 'server', via: 'app', at: clock, ...entry }); audit.push(entry) },
    log: (line) => logged.push(line),
    adminClaim: 'admin-claim',
    codeKey: 'test-code-key',
    origin: () => 'https://app.example.test',
    endSessions: async () => {}, endNamedAccess: async () => {}, membershipStarting: async () => {},
    seal: (owner, text) => ({ sealed: String(text) }),
    open: (_owner, cipher) => cipher.sealed,
    async createAccount({ first: firstName, last, email, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName, lastName: last }, emails: email ? [{ address: email, verified: false }] : [], ...(classroom && { classroom }), createdByRoster: true })
      return _id
    },
    readers: {
      csv: (bytes) => readOneRosterZip(bytes),
      oneroster: () => ({ probe: async () => '1.2', read: async () => { if (!feed.length) throw new Error('unreachable'); return structuredClone(feed.shift()) } }),
    },
    isServerAdmin: async (userId) => userId === ADMIN.userId,
    async deleteAccount(userId) {
      deleted.accounts.push(userId)
      await stores.users.deleteOne({ _id: userId })
    },
    async deleteProject(projectId) {
      deleted.projects.push(projectId)
      await stores.projects.deleteMany({ rootId: projectId })
    },
    async handOverProject(projectId, { to, orgId }) {
      await stores.projects.updateMany({ rootId: projectId }, { $set: { ownerId: to, orgId } })
    },
  }
  const service = createRosterService({ stores, io })
  await stores.users.insertOne({ _id: ADMIN.userId, profile: { firstName: 'Pat', lastName: 'Morgan' }, emails: [{ address: 'pat@example.test', verified: true }] })
  const made = source === 'csv' ? await service.importCsv(ADMIN, { bytes: sampleZip(), scope: 'district' }) : await service.connectOneRoster(ADMIN, { baseUrl: 'https://sis.example.org', clientId: 'id', clientSecret: 's' })
  const w = {
    stores, io, service, deleted, audit, logged, feed, connectionId: made.connectionId, made,
    tick: (ms) => { clock += ms },
    at: () => clock,
    connection: () => stores.connections.findOne({ _id: made.connectionId }),
    /** One more sync, an hour later, of this roster (none: the feed cannot be reached). */
    async sync(roster, { after = HOUR } = {}) {
      clock += after
      if (roster) feed.push(roster)
      return service.run(await w.connection(), { trigger: 'schedule' })
    },
    /** A sync that takes people out, confirmed when it stops to ask. */
    async leave(roster) {
      const out = await w.sync(roster)
      const { stopped } = await w.connection()
      return stopped ? service.confirmRemoval(ADMIN, made.connectionId, stopped.key) : out
    },
    /** The app's hourly job, sweep only, for so many hours. */
    async sweeps(hours, step = HOUR) {
      for (let i = 0; i < hours; i += 1) {
        clock += step
        await service.sweep()
      }
    },
    /** Everything a sync may change about who is where, in words. */
    async picture() {
      const classes = (await stores.classes.find({}).toArray()).sort((a, b) => (a.externalId < b.externalId ? -1 : 1))
      const connection = await w.connection()
      const identities = (await stores.identities.find({}).toArray()).map((row) => `${row.externalId} ${row.role} ${row.first} ${row.last} ${row.ageBand} ${row.schoolIds} ${Boolean(row.archivedAt)}`).sort()
      return { identities, classes: classes.map((row) => `${row.externalId} ${row.name} ${row.term?.externalId} ${row.schoolId} ${row.primaryTeacherId} [${row.coTeacherIds}] [${row.studentIds}] ${Boolean(row.archivedAt)}`), schools: connection.schools, terms: connection.terms }
    },
  }
  w.first = new Date(start)
  return w
}

/** What this roster person may do in a class's project now, by the grant and the team: a role, or null. */
export async function has(w, classId, externalId) {
  const row = await w.stores.classes.findOne({ externalId: classId })
  const { userId } = (await w.stores.identities.findOne({ externalId })) || {}
  if (!row || !userId) return null
  const user = await w.stores.users.findOne({ _id: userId })
  const member = user?.teams?.find((team) => team.orgId === row.orgId)
  if (!member || member.disabled || user.classroom?.archivedAt) return null
  if (row.teacherUserId === userId) return 'owner'
  return (await w.stores.projectAccess.findOne({ projectId: row.projectId, userId }))?.role ?? null
}
const HOME = { t1: 'k-bio-3', a1: 'k-bio-3', u1: 'k-bio-3', u2: 'k-bio-3', t2: 'k-sci7-1', u3: 'k-sci7-1', u4: 'k-sci7-1' }
/** Of these sample people, the ones with no way into the class they are in at the start. */
export async function away(w, ids) {
  const out = []
  for (const id of ids) if (!(await has(w, HOME[id], id))) out.push(id)
  return out
}
