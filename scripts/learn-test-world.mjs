// The world the Learn U4 tests share (MIT, test support): a team's course (a lesson and a knowledge check, published)
// over the real registry, projects core and learn stores on in-memory collections, with certificates, assignments and
// the learners report, and the /verify routes.
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildEntry } from '../web/app/server/audit/events.mjs'
import { completeEntry } from '../web/app/server/audit/recorder.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { projectWorld, fakeCollection } from './project-test-stores.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createCourses } from '../web/app/server/learn/courses.mjs'
import { createCertificateStore, createCertificates } from '../web/app/server/learn/certificates.mjs'
import { createMoveStore } from '../web/app/server/learn/certificate-move.mjs'
import { isLibraryCourseDrive } from '../web/app/server/learn/course-pack.mjs'
import { createLearnAssignments } from '../web/app/server/learn/assignments.mjs'
import { createLearnReport } from '../web/app/server/learn/report.mjs'
import { createBudget, mountAttestationRoutes } from '../web/app/server/attestations/routes.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { atLeast } from '../web/app/imports/api/common/project-roles.mjs'
import { createCredentials } from '../web/app/server/credentials/core.mjs'
import { createCredentialStore } from '../web/app/server/credentials/store.mjs'
import { createKeyRing, generateIssuerKey } from '../web/app/server/credentials/keys.mjs'
import { memoryMongo } from './memory-mongo.mjs'

// The issuer the tests sign as (a key made for the tests only; never a real one).
export const TEST_ISSUER = { did: 'did:web:slatebox.test', name: 'Slatebox', url: 'https://slatebox.test' }
export const TEST_KEY = generateIssuerKey({ id: 'key-test', now: new Date('2026-12-01T00:00:00Z') })

const QUESTIONS = [
  { type: 'single', prompt: 'Which lab released AlexNet?', choices: ['Toronto', 'Stanford', 'MIT'], answer: 'Toronto' },
  { type: 'truefalse', prompt: 'ImageNet was released in 2009.', answer: true },
]
export const DAY = 86_400_000

export async function world({ signing = true, key = TEST_KEY, teams = { t1: 'Team One' }, teamDomains = {}, onIssued = null, issuer = TEST_ISSUER, platformIssuer = null, completionRecords = null } = {}) {
  const w = projectWorld({ users: [{ _id: 'gina', isAnonymous: true }, { _id: 'hal', profile: { firstName: 'Hal' }, emails: [{ address: 'hal@example.com', verified: true }] }] })
  let t = Date.parse('2026-12-03T10:00:00Z')
  const clock = { now: () => t, add: (ms) => { t += ms } }
  const keys = createLearnKeys({ collection: fakeCollection(), now: clock.now })
  const attempts = createLearnAttempts({ collection: fakeCollection(), now: clock.now, rate: { count: 10_000, windowMs: 60_000 } })
  const progress = createLearnProgress({ collection: fakeCollection(), now: clock.now, rate: { count: 10_000, windowMs: 60_000 } })
  const assignments = createLearnAssignments({ collection: fakeCollection(), projectsCore: w.core, now: clock.now })
  const certCollection = fakeCollection()
  // the library's items (a Slatebox library course is a drive whose server-side flag names a built-in one)
  const libraryItems = fakeCollection()
  const store = createCertificateStore({ collection: certCollection })
  // moving a class account's certificates to its holder's own account (certificate-move.mjs): who is in which school's roster
  const moveCollection = fakeCollection()
  const moves = createMoveStore({ collection: moveCollection })
  const schools = new Map() // account id → its school roster (a student with none is in 'school-0')
  const closedSchools = new Set() // rosters whose switch is off
  const noRoster = new Set() // students with no roster identity
  const issued = []
  let n = 0
  let vcIds = 0
  const ring = { current: signing ? createKeyRing({ current: key }) : null }
  const vcCollections = { credentials: memoryMongo(), slots: memoryMongo(), lists: memoryMongo() }
  const credentials = createCredentials({
    keyRing: () => ring.current,
    issuer: () => issuer,
    origin: () => 'https://app.example',
    store: createCredentialStore(vcCollections, { newListId: () => 'list' + String(++vcIds).padStart(4, '0'), now: () => new Date(clock.now()) }),
    now: () => new Date(clock.now()),
    newId: () => 'vc' + String(++vcIds).padStart(8, '0'),
  })
  const certificates = Object.assign(createCertificates({
    store,
    users: w.users,
    attempts,
    // every entry as the log takes it (audit/events.mjs buildEntry; with no actor the sink names Slatebox, audit/meteor.js):
    // an action or a detail the log doesn't know fails the test
    record: async (entry) => { const full = completeEntry(entry, null); buildEntry({ scope: entry.orgId || 'server', at: new Date(clock.now()), ...full, actor: full.actor || { kind: 'system' }, via: full.via || 'system' }); issued.push(entry) },
    lastIssued: async ({ projectId }) => {
      // as the server's (certificates.mjs lastIssuedFrom): learn.credential_issued and learn.certificate_moved name a place in the chain
      const entry = issued.filter((e) => ['learn.credential_issued', 'learn.certificate_moved'].includes(e.action) && e.details.projectId === projectId).at(-1)
      return entry ? { seq: entry.details.seq, chain: entry.details.chain, at: new Date(clock.now()) } : null
    },
    recertFor: (projectId, userId) => assignments.recertFor(projectId, userId),
    teamName: async (orgId) => teams[orgId] || '',
    teamDomains: async (orgId) => teamDomains[orgId] || [],
    libraryCourse: (drive) => isLibraryCourseDrive(drive, { items: libraryItems }),
    // a self-hosted server's own name for its library courses (certificates.mjs platformIssuerName), when a test sets one
    ...(platformIssuer && { platformIssuer }),
    ...(completionRecords && { completionRecords }),
    newId: () => 'cert' + String(++n).padStart(20, '0'),
    now: clock.now,
    origin: () => 'https://app.example',
    credentials,
    linkedInOrganizationId: () => '10812745',
    async canRevoke(principal, row) {
      try {
        const { role } = await w.core.withRole(await w.core.caller(principal), row.course.projectId, null)
        return atLeast(role, 'manager')
      } catch {
        return false
      }
    },
    // the growth funnel's certificate-issued hook (learn/meteor.js wires growthStep), when a test listens
    onIssued,
    moves,
    schoolOf: async (classId, targetId) => {
      if (noRoster.has(classId)) return { allows: false, same: false }
      const school = schools.get(classId) ?? 'school-0'
      return { allows: !closedSchools.has(school), same: Boolean(targetId) && schools.get(targetId) === school }
    },
    log: () => {},
  }), { store })
  const courses = createCourses({ projects: w.projects, slates: w.slates, access: w.access, keys, attempts, progress, certificates, now: clock.now, appOrigin: () => 'https://app.example' })
  // a team's members by their current team (the fake store has no $elemMatch for memberSelector)
  const teamMembers = async (teamId) => w.users.find({ orgId: teamId }).toArray()
  const report = createLearnReport({ projectsCore: w.core, progress, assignments, certificates, teamMembers, now: clock.now })
  const learn = { keys, attempts, progress, courses, certificates, assignments, report }
  const deps = { projects: w.core, learn, appOrigin: () => 'https://app.example', loadUser: (userId) => w.users.findOne({ _id: userId }) }
  const built = createAppRegistry({ deps })
  const run = async (principal, id, input) => (await built.run(principal, id, input)).body
  const person = (userId) => ({ kind: 'person', userId, tokenId: null, scopes: [...API_TOKEN_SCOPES] })
  const guest = (userId) => ({ kind: 'guest', userId, tokenId: null, scopes: [...API_TOKEN_SCOPES] })
  const token = (userId, scopes = ['projects:read', 'projects:write', 'slates:read', 'slates:write']) => ({ kind: 'agent', userId, tokenId: 'tok-' + userId, tokenName: 't', scopes })

  // ana's course: a lesson and a knowledge check, published
  const drive = await run(person('ana'), 'projects.create', { name: 'AI 2010-2026' })
  await w.slate('les', 'ana', drive.projectId, { revision: 2 })
  const { workshop, keys: answers } = buildQuizBoard({ title: 'AlexNet check', questions: QUESTIONS })
  await w.slate('chk', 'ana', drive.projectId, { revision: 5, creative: { revision: 1, model: { kind: 'workshop', workshop } } })
  await run(person('ana'), 'learn.setCourse', {
    projectId: drive.projectId,
    course: { title: 'AI 2010-2026', path: [{ stepId: 'lesson', kind: 'read', slateId: 'les' }, { stepId: 'check', kind: 'check', slateId: 'chk', passMark: 50, title: 'AlexNet check' }], badge: { name: 'AI 2010-2026 basics', color: '#7c3aed' } },
  })
  await keys.set('chk', 'main', answers)
  await run(person('ana'), 'learn.publishCourse', { projectId: drive.projectId })
  const projectId = drive.projectId
  const slate = await w.slates.findOne({ _id: 'chk' })

  // a learner's steps: the lesson read, then a check attempt submitted (via 'app' or 'agent') through learn.submit's store
  const read = async (principal) => {
    await run(principal, 'learn.markSeen', { projectId, stepId: 'lesson', event: 'open' })
    clock.add(21_000)
    return run(principal, 'learn.markSeen', { projectId, stepId: 'lesson', event: 'stay' })
  }
  const submit = async (principal, score, via = principal.kind === 'agent' ? 'agent' : 'app') => {
    const learner = principal.kind === 'guest' ? { userId: null, guestId: principal.userId, key: 'guest:' + principal.userId } : { userId: principal.userId, guestId: null, key: 'user:' + principal.userId }
    const a = await attempts.start(slate, 'main', learner, { via })
    await attempts.submit(slate, learner, { attemptId: a._id, boardId: 'main', via }, async () => ({ score, max: 2, perQuestion: [], keyRev: 1 }))
    return courses.afterSubmit(slate, principal)
  }
  return { w, clock, learn, run, person, guest, token, projectId, read, submit, issued, certCollection, store, routes: null, credentials, vcCollections, ring, libraryItems, teams, teamDomains, moves, moveCollection, closedSchools, noRoster, schools }
}

export function routesFor(t, more = {}) {
  const routes = new Map()
  const app = { get: (path, handler) => routes.set(path, handler) }
  const attestations = { get: async () => { throw Object.assign(new Error('nope'), { status: 404 }) } }
  mountAttestationRoutes(app, { attestations, certificates: t.learn.certificates, addressOf: () => '1.2.3.4', budget: createBudget(), nonce: () => 'n0nce', badgePng: async () => Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'), log: () => {}, ...more })
  return async (path, params, { query = {}, headers = {} } = {}) => {
    const res = { headers: {}, statusCode: 0, body: null, kind: null }
    Object.assign(res, {
      setHeader: (k, v) => { res.headers[k] = v },
      set: (h) => Object.assign(res.headers, h),
      status: (code) => { res.statusCode = code; return res },
      json: (body) => { res.body = body; return res },
      send: (body) => { res.body = body; return res },
      type: (kind) => { res.kind = kind; return res },
    })
    await routes.get(path)({ params, query, headers }, res)
    return res
  }
}

