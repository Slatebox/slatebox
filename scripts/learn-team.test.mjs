// Team learning (Slatebox Learn U4's enterprise extras, enterprise/server/learn): the report across a team's courses,
// rules that assign a course to every member (and later joiners) and remind before a certificate lapses, and a member's
// certificate as compliance evidence. Team owners and admins only. Over the MIT learn world (learn-test-world.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
// enterprise/ reads the app's modules by Meteor's root paths ('/server/...'): load the resolver test:enterprise uses
// first, so the file passes run on its own (node --test scripts/learn-*.test.mjs) as well as inside that group.
await import('./enterprise-resolve.mjs')
const { createTeamLearning, cleanRules } = await import('../enterprise/server/learn/service.mjs')
const { teamLearningActions } = await import('../enterprise/server/learn/actions.mjs')
const { addEvidenceSource, evidenceBundleFor, registerEvidenceBundles } = await import('../web/app/server/evidence/bundles.mjs')
const { DAY, world } = await import('./learn-test-world.mjs')
const { courseRows, peopleRows, teamReportCsv, teamReportFileName } = await import('../enterprise/common/learn-report.mjs')

async function team(extra = {}) {
  const t = await world()
  const rules = new Map()
  const reminded = new Map()
  const notes = []
  // t1: ana (owner of the course's drive), ben, cy, dee (dee is a team admin); hal joins later
  const memberIds = ['ana', 'ben', 'cy', 'dee']
  const admins = new Set(['dee', 'ana'])
  const service = createTeamLearning({
    teamPerson: async (userId, orgId) => (orgId === 't1' && (memberIds.includes(userId) || userId === 'hal') ? { isAdmin: admins.has(userId) } : null),
    teamCourses: async (orgId) => (await t.w.projects.find({ orgId }).toArray()).filter((drive) => drive.course && drive.rootId === drive._id),
    members: async () => memberIds.map((_id) => ({ _id, joinedAt: new Date('2026-11-01T00:00:00Z') })),
    rowsFor: (drive, course) => t.learn.report.rowsFor(drive, course),
    assignments: t.learn.assignments,
    certificates: t.learn.certificates,
    rules: { get: async (orgId) => rules.get(orgId) ?? null, save: async (orgId, list, { by, at }) => rules.set(orgId, { rules: list, by, at }) },
    reminders: { sent: async (id) => reminded.has(id), mark: async (id, { at }) => reminded.set(id, at) },
    notify: async (userId, note) => notes.push({ userId, ...note }),
    now: t.clock.now,
    ...extra,
  })
  return { ...t, service, rules, notes, memberIds }
}

test('team report: every course and member for the team\'s admins; members and other teams are refused', async () => {
  const t = await team()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  await t.submit(t.person('ben'), 2)
  const report = await t.service.report(t.person('dee'), { orgId: 't1' })
  assert.deepEqual(report.courses.map((c) => [c.title, c.learners, c.certified]), [['AI 2010-2026', 1, 1]])
  assert.deepEqual(report.people.map((p) => [p.name, p.courses[0].status]), [['Ben', 'certified']])
  await assert.rejects(t.service.report(t.person('ben'), { orgId: 't1' }), { status: 403 })
  await assert.rejects(t.service.report(t.person('eve'), { orgId: 't1' }), { status: 404 })
  await assert.rejects(t.service.report(t.guest('gina'), { orgId: 't1' }), { status: 403 })
})

test('rules: a course assigned to every member on save and to later joiners on the sweep, due dueDays on; reminders once before a certificate lapses', async () => {
  const t = await team()
  // only a team course, only by an admin
  await assert.rejects(t.service.setRules(t.person('ben'), { orgId: 't1', rules: [{ projectId: t.projectId }] }), { status: 403 })
  await assert.rejects(t.service.setRules(t.person('dee'), { orgId: 't1', rules: [{ projectId: 'nope' }] }), { code: 'not_a_team_course' })
  assert.throws(() => cleanRules([{ projectId: 'a' }, { projectId: 'a' }], new Set(['a'])), /another rule names/)
  const set = await t.service.setRules(t.person('dee'), { orgId: 't1', rules: [{ projectId: t.projectId, dueDays: 14, recertMonths: 12, remindDays: 30 }] })
  assert.equal(set.applied.assigned, 3, 'ben, cy and dee; the owner is not assigned their own course')
  const report = await t.run(t.person('ana'), 'learn.report', { projectId: t.projectId })
  assert.deepEqual(report.learners.map((r) => [r.userId, r.assigned, r.dueAt]).sort(), [
    ['ben', true, '2026-12-17T00:00:00.000Z'], ['cy', true, '2026-12-17T00:00:00.000Z'], ['dee', true, '2026-12-17T00:00:00.000Z'],
  ])
  assert.equal(await t.w.access.roleFor({ _id: 'cy' }, t.projectId), 'viewer', 'let in as a viewer')
  // the sweep again: nothing new; then hal joins and gets it
  assert.equal((await t.service.apply('t1')).assigned, 0)
  t.memberIds.push('hal')
  assert.equal((await t.service.apply('t1')).assigned, 1)
  // ben certifies (12 months, the rule's), then 11 months on he is reminded once
  await t.read(t.person('ben'))
  await t.submit(t.person('ben'), 2)
  const [cert] = await t.learn.certificates.store.forCourse(t.projectId)
  assert.ok(cert.expiresAt)
  assert.equal((await t.service.apply('t1')).reminded, 0)
  t.clock.add(340 * DAY)
  assert.equal((await t.service.apply('t1')).reminded, 1)
  assert.equal((await t.service.apply('t1')).reminded, 0, 'once')
  assert.deepEqual([t.notes[0].userId, t.notes[0].url], ['ben', `/projects/${t.projectId}?tab=course`])
  assert.match(t.notes[0].text, /Your certificate for AI 2010-2026 lapses on 2027-12-0\d\. Take its checks again to renew it\./)
  assert.deepEqual((await t.service.getRules(t.person('ana'), { orgId: 't1' })).rules, set.rules)
})

test('a member\'s certificate as compliance evidence: its PDF for the team\'s admins, through the evidence path; nobody else', async () => {
  const t = await team()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  const { credential } = await t.submit(t.person('ben'), 2)
  registerEvidenceBundles(async () => null)
  addEvidenceSource((principal, id, opts) => t.service.evidenceFor(principal, id, opts))
  const bundle = await evidenceBundleFor(t.person('dee'), credential.certificateId, { accept: ['application/pdf'] })
  assert.equal(bundle.mimeType, 'application/pdf')
  assert.match(bundle.fileName, /^certificate-ai-2010-2026-2026-12-0\d\.pdf$/)
  assert.match(bundle.description, /^Ben finished "AI 2010-2026" \(version 1\)/)
  await assert.rejects(evidenceBundleFor(t.person('ben'), credential.certificateId, { accept: ['application/pdf'] }), { status: 404 }, 'the learner is no admin')
  await assert.rejects(evidenceBundleFor(t.person('dee'), credential.certificateId, { accept: ['application/zip'] }), { status: 404 })
  registerEvidenceBundles(null)
})

test('a token reads and changes the learning of the team it was made in, not of another team its person is an admin of', async () => {
  const t = await team()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  const { credential } = await t.submit(t.person('ben'), 2)
  const input = { orgId: 't1', rules: [{ projectId: t.projectId, dueDays: 14 }] }
  const refused = { status: 403, message: /^This token was not made in that team\./ }
  // made in another team, in none, and before tokens kept their team
  for (const made of [{ teamId: 't2' }, { teamId: null }, {}]) {
    const token = { ...t.token('dee'), ...made }
    await assert.rejects(t.service.report(token, { orgId: 't1' }), refused)
    await assert.rejects(t.service.getRules(token, { orgId: 't1' }), refused)
    await assert.rejects(t.service.setRules(token, input), refused)
    assert.equal(await t.service.evidenceFor(token, credential.certificateId, { accept: ['application/pdf'] }), null)
  }
  assert.equal(t.rules.size, 0, 'nothing was kept')
  // someone who is not in the team is not told that it exists
  await assert.rejects(t.service.getRules({ ...t.token('eve'), teamId: 't2' }, { orgId: 't1' }), { status: 404 })
  // the team's own token does it all; so does Ask Slatebox, which the person runs on the page
  for (const principal of [{ ...t.token('dee'), teamId: 't1' }, { ...t.token('dee'), tokenId: 'session:1' }]) {
    assert.equal((await t.service.setRules(principal, input)).rules.length, 1)
    assert.equal((await t.service.getRules(principal, { orgId: 't1' })).rules.length, 1)
    assert.equal((await t.service.report(principal, { orgId: 't1' })).courses.length, 1)
    assert.ok(await t.service.evidenceFor(principal, credential.certificateId, { accept: ['application/pdf'] }))
  }
})

test('the actions: team admins only, in the team toolset; registered from enterprise/ only', () => {
  const actions = teamLearningActions(() => ({}))
  assert.deepEqual(actions.map((a) => [a.id, a.tool.name, a.toolset]), [
    ['learn.teamReport', 'team_learning_report', 'team'],
    ['learn.teamRules.get', 'get_team_course_rules', 'team'],
    ['learn.teamRules.set', 'set_team_course_rules', 'team'],
  ])
})

test('team report screen data: who is assigned, started and finished per course, scores, and the CSV', async () => {
  const t = await team()
  await t.run(t.person('ana'), 'learn.assign', { projectId: t.projectId, userId: 'ben', dueAt: '2026-12-01' })
  await t.run(t.person('ana'), 'learn.assign', { projectId: t.projectId, userId: 'cy' })
  await t.run(t.person('ana'), 'learn.assign', { projectId: t.projectId, email: 'ivy@example.com' })
  await t.read(t.person('ben'))
  await t.submit(t.person('ben'), 2)
  const report = await t.service.report(t.person('dee'), { orgId: 't1' })
  const [course] = report.courses
  assert.deepEqual([course.assigned, course.started, course.certified, course.notStarted], [3, 1, 1, 1], 'ben, cy and the address are assigned; ben started')
  const ben = report.people.find((p) => p.userId === 'ben').courses[0]
  assert.deepEqual([ben.assigned, ben.status, typeof ben.startedAt, ben.checks.length], [true, 'certified', 'string', 1])
  const cy = report.people.find((p) => p.userId === 'cy').courses[0]
  assert.deepEqual([cy.assigned, cy.status, cy.score, cy.startedAt], [true, 'not_started', null, null])
  // the screen's rows and the CSV
  assert.deepEqual(courseRows(report).map((r) => [r.title, r.assigned, r.started, r.finished, r.certified]), [['AI 2010-2026', 3, 1, 1, 1]])
  assert.deepEqual(peopleRows(report).map((r) => [r.name, r.statusText, r.assigned]), [['Ben', 'Certified', true], ['Cy', 'Not started', true]])
  assert.deepEqual(peopleRows(report, 'other'), [])
  const csv = teamReportCsv(report).split('\r\n')
  assert.equal(csv[0], 'Name,Course,Assigned,Status,Progress,Score,Knowledge checks,Due,Overdue,Started,Finished,Certificate,Lapses')
  assert.match(csv[1], /^Ben,AI 2010-2026,Yes,Certified,100%,/)
  assert.match(csv[2], /^Cy,AI 2010-2026,Yes,Not started,0%,,,,,,,,$/)
  assert.equal(teamReportCsv({ people: [{ userId: 'x', name: '=HYPERLINK("x")', courses: [{ projectId: 'p', title: 'T', status: 'not_started' }] }] }).split('\r\n')[1].slice(0, 3), '"\'=')
  assert.match(teamReportFileName(new Date('2026-12-03T00:00:00Z')), /^team-learning-report-2026-12-03\.csv$/)
})

test('a certificate moved to a student\'s own account: the team report and evidence show nothing that leads there', async () => {
  const t = await team()
  // cy is a school's student (13-17, the school allows moves); jo is cy's own account
  await t.w.users.updateOne({ _id: 'cy' }, { $set: { classroom: { student: true, ageBand: '13-17', moves: true } } })
  await t.w.users.insertOne({ _id: 'jo', profile: { firstName: 'Jordan', lastName: 'Park' }, emails: [{ address: 'jordan.park@example.com', verified: true }] })
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'cy', role: 'viewer' })
  await t.read(t.person('cy'))
  const old = (await t.submit(t.person('cy'), 2)).credential.certificateId
  const { token } = await t.learn.certificates.move.request(t.person('jo'), { via: 'app' })
  await t.learn.certificates.move.confirm(t.person('cy'), { token, via: 'app' })
  const copy = t.certCollection.docs().find((row) => row.movedFrom === old)
  assert.ok(copy)
  const report = JSON.stringify(await t.service.report(t.person('dee'), { orgId: 't1' }))
  for (const pattern of [/\bjo\b/, /Jordan/, /Park/, /jordan\.park/, new RegExp(copy._id)]) assert.equal(pattern.test(report), false, `${pattern} in the team report`) // eslint-disable-line no-restricted-syntax
  assert.equal(await t.service.evidenceFor(t.person('dee'), copy._id, { accept: ['application/pdf'] }), null, 'the copy is the student\'s own')
  assert.equal(await t.service.evidenceFor(t.person('dee'), old, { accept: ['application/pdf'] }), null, 'the one that moved away is no evidence')
})
