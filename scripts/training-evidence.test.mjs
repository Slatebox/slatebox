// Training and exercise evidence (enterprise/server/learn/evidence.mjs): a team course's completions over a period and
// a tabletop's after-action report, each signed and frozen with the SHA-256 of its record, as a PDF or a ZIP (record.json,
// CSV files, the signed credentials) through Send to compliance tool (addEvidenceSource), with suggested SOC 2 and ISO
// 27001 controls, recurring sends, and Ask Slatebox's "send our security training evidence to Sprinto".
// Run with --import ./scripts/enterprise-resolve.mjs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import {
  createTrainingEvidence, suggestTargets, trainingRecord, seal, csv, recordCsvFiles, TRAINING_CONTROLS, EXERCISE_CONTROLS, EVIDENCE_NOTE, REPORT_ID, libraryOf,
} from '../enterprise/server/learn/evidence.mjs'
import { trainingEvidenceActions } from '../enterprise/server/learn/evidence-actions.mjs'
import { addEvidenceSource, evidenceBundleFor, registerEvidenceBundles } from '../web/app/server/evidence/bundles.mjs'
import { voteChoices, decisionKey } from '../web/app/imports/api/common/learn/exercises.mjs'
import { writeZip, readZip } from '../web/app/server/diagram-import/zip.mjs'
import { sprinto } from '../enterprise/server/evidence/connectors/sprinto.mjs'
import { FACILITATION_ROWS, commandWords } from '../web/app/imports/api/common/chat-intents/facilitation.mjs'
import { startIntent, pressCard } from '../web/app/imports/api/common/chat-intents/facilitation-run.mjs'
import { AUDIT_ACTIONS } from '../web/app/server/audit/events.mjs'
import { DAY, world } from './learn-test-world.mjs'
import { learnWorld, toolAnswer, OUTLINE } from './learn-build-world.mjs'
import { readMultipart, reply } from './evidence-rig.mjs'

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const unzip = (bytes) => new Map([...readZip(Buffer.from(bytes))].map(([name, open]) => [name, Buffer.from(open())]))
const memoryReports = () => {
  const rows = new Map()
  return {
    rows,
    insert: async (doc) => rows.set(doc._id, structuredClone(doc)),
    get: async (id) => structuredClone(rows.get(id) || null),
    forOrg: async (orgId) => [...rows.values()].filter((d) => d.orgId === orgId),
    forUser: async (userId) => [...rows.values()].filter((d) => d.signedBy.userId === userId),
  }
}
const memorySchedules = () => {
  const rows = new Map()
  return {
    rows,
    forOrg: async (orgId) => [...rows.values()].filter((d) => d.orgId === orgId).map((d) => structuredClone(d)),
    put: async (doc) => rows.set(doc._id, structuredClone(doc)),
    remove: async (id) => rows.delete(id),
    due: async (at) => [...rows.values()].filter((d) => d.kind === 'training' && new Date(d.nextAt) <= at).map((d) => structuredClone(d)),
  }
}
// A stand-in for the compliance tools service: lists Sprinto connected, lists its controls, records each send.
function fakeTools({ targets = [{ id: 'mon_1', label: 'CC6.1 Logical access' }, { id: 'mon_74', label: 'CC7.4 Incident response tested' }, { id: 'mon_14', label: 'CC1.4 Security awareness training' }] } = {}) {
  const sent = []
  return {
    sent,
    list: async () => ({ enabled: true, destinations: [{ id: 'sprinto', name: 'Sprinto', connected: true }, { id: 'drata', name: 'Drata', connected: false }] }),
    targets: async (_p, { destination }) => ({ destination, list: true, targets }),
    send: async (principal, input) => {
      const bundle = await evidenceBundleFor(principal, input.attestationId, { accept: [input.format === 'zip' ? 'application/zip' : 'application/pdf'] })
      sent.push({ userId: principal.userId, ...input, fileName: bundle.fileName, bytes: bundle.bytes })
      return { sent: true, destination: input.destination, destinationName: 'Sprinto', target: input.target, ref: null, url: null, fileName: bundle.fileName, format: input.format || 'pdf', sentAt: new Date().toISOString() }
    },
  }
}

// ------------------------------------------------------------------ pure parts

test('suggested controls: SOC 2 CC1.4/CC2.2 and ISO A.6.3 for training, CC7.4/CC7.5 and A.5.24-A.5.27 for an exercise; matched in a tool\'s list', () => {
  assert.deepEqual(TRAINING_CONTROLS.map((c) => c.code), ['CC1.4', 'CC2.2', 'A.6.3'])
  assert.deepEqual(EXERCISE_CONTROLS.map((c) => c.code), ['CC7.4', 'CC7.5', 'A.5.24', 'A.5.25', 'A.5.26', 'A.5.27'])
  const targets = [{ id: 'x1', label: 'CC1.41 Something else' }, { id: 'x2', label: 'CC 2.2 Communication' }, { id: 'x3', label: 'ISO A.6.3 Awareness training' }, { id: 'x4', label: 'CC1.4 Competence' }, { id: 'x5', label: 'A.5.24 Incident planning' }, { id: 'x6', label: 'CC7.5 Recovery' }]
  assert.deepEqual(suggestTargets('training', targets).map((t) => [t.id, t.control]), [['x4', 'CC1.4'], ['x2', 'CC2.2'], ['x3', 'A.6.3']], 'CC1.41 is not CC1.4')
  assert.deepEqual(suggestTargets('exercise', targets).map((t) => t.id), ['x6', 'x5'])
  assert.deepEqual(suggestTargets('exercise', []), [])
  assert.ok(REPORT_ID.test('trn_abcdefghij0123456789') && REPORT_ID.test('aar_abcdefghij0123456789') && !REPORT_ID.test('att_abcdefghij0123456789'))
  assert.equal(libraryOf({ libraryCourse: { itemId: 'course-ransomware-tabletop' } }), 'ransomware-tabletop')
  assert.equal(libraryOf({}), null)
})

test('a vote\'s choices are dots per note (never who), kept under the inject it was about', () => {
  const nodes = [{ options: { id: 'n1', text: 'Isolate the hosts\nmore words' } }, { options: { id: 'n2', text: 'Call the insurer' } }, { options: { id: 'n3', text: 'Pay' } }]
  const round = { ballots: { a: { notes: ['n1', 'n2'] }, b: { notes: ['n1'] }, c: { notes: [] } } }
  assert.deepEqual(voteChoices(round, nodes), [{ text: 'Isolate the hosts', dots: 2 }, { text: 'Call the insurer', dots: 1 }])
  assert.deepEqual(voteChoices({}, nodes), [])
  assert.equal(decisionKey({ injects: [{ id: 'i1', revealedAt: new Date() }, { id: 'i2', revealedAt: null }] }), 'i1')
  assert.equal(decisionKey({ injects: [] }), 'round')
})

test('a training record splits the period: completed in it, and everyone else (outside the period, in progress, not started); CSV cells never run as formulas', () => {
  const drive = { _id: 'p1', course: { title: 'Security awareness', version: 3 }, libraryCourse: { itemId: 'course-security-awareness' } }
  const rows = [
    { userId: 'ben', name: 'Ben', status: 'certified', issuedAt: '2026-06-01T00:00:00.000Z', certificateId: 'c1', certificateUrl: 'https://app.example/verify/c1', checks: [{ percent: 80 }, { percent: 100 }] },
    { userId: 'cy', name: 'Cy', status: 'certified', issuedAt: '2025-01-01T00:00:00.000Z', certificateId: 'c0', checks: [] },
    { userId: 'dee', name: 'Dee', status: 'in_progress', dueAt: '2026-12-20T00:00:00.000Z', overdue: false, checks: [] },
  ]
  const members = [{ userId: 'ben', name: 'Ben' }, { userId: 'cy', name: 'Cy' }, { userId: 'dee', name: 'Dee' }, { userId: 'eve', name: '=HYPERLINK("x")' }]
  const record = trainingRecord({ team: { id: 't1', name: 'Team One' }, drive, period: { from: '2026-01-01', to: '2026-12-31' }, rows, members, credentials: { c1: { id: 'urn:vc:1', json: { b: 1, a: 2 } } }, signedBy: { userId: 'dee', name: 'Dee' }, at: Date.parse('2026-12-06T00:00:00Z') })
  assert.deepEqual(record.completed.map((r) => [r.name, r.score, r.certificateId, r.verifyUrl, r.credentialId]), [['Ben', 90, 'c1', 'https://app.example/verify/c1', 'urn:vc:1']])
  assert.equal(record.completed[0].credentialSha256, sha('{"a":2,"b":1}'), 'the signed credential is pinned by its hash')
  assert.deepEqual(record.notCompleted.map((r) => [r.name, r.status]), [['=HYPERLINK("x")', 'not_started'], ['Cy', 'completed_outside_period'], ['Dee', 'in_progress']])
  assert.deepEqual(record.summary, { members: 4, completed: 1, notCompleted: 3 })
  assert.equal(record.course.library, 'security-awareness')
  assert.equal(record.note, EVIDENCE_NOTE)
  assert.match(EVIDENCE_NOTE, /not a SOC 2 report/)
  const { json, contentHash } = seal(record)
  assert.equal(contentHash, sha(json))
  const files = recordCsvFiles(record)
  assert.match(files['not-completed.csv'], /^name,status/)
  assert.ok(files['not-completed.csv'].includes(`"'=HYPERLINK(""x"")"`), 'a formula is written as text')
  assert.equal(csv(['a'], [['x,y']]), 'a\n"x,y"\n')
})

// ------------------------------------------------------------------ training evidence over the learn world

async function trainingTeam() {
  const t = await world()
  const reports = memoryReports()
  const schedules = memorySchedules()
  const tools = fakeTools()
  const admins = new Set(['dee', 'ana'])
  const memberIds = ['ana', 'ben', 'cy', 'dee']
  const names = { ana: 'Ana', ben: 'Ben', cy: 'Cy', dee: 'Dee' }
  let n = 0
  const service = createTrainingEvidence({
    teamPerson: async (userId, orgId) => (orgId === 't1' && memberIds.includes(userId) ? { isAdmin: admins.has(userId) } : null),
    teamName: async () => 'Team One',
    adminTeams: async (userId) => (admins.has(userId) ? ['t1'] : []),
    teamCourses: async (orgId) => (await t.w.projects.find({ orgId }).toArray()).filter((drive) => drive.course && drive.rootId === drive._id),
    members: async () => memberIds.map((_id) => ({ _id })),
    rowsFor: (drive, course) => t.learn.report.rowsFor(drive, course),
    userName: async (userId) => names[userId] || '',
    certificates: t.learn.certificates,
    credentialJson: (id) => t.credentials.getCredential(id),
    rules: async () => ({ rules: [{ projectId: t.projectId }] }),
    drive: (projectId) => t.w.projects.findOne({ _id: projectId }),
    closedRun: async () => null,
    reports,
    schedules,
    evidence: () => tools,
    zip: writeZip,
    now: t.clock.now,
    newId: () => `id${String((n += 1)).padStart(18, '0')}`,
  })
  return { ...t, service, reports, schedules, tools, admins }
}

test('training evidence: who completed the team\'s security course in the period (score, certificate, verify address, signed credential) and who has not; team admins only', async () => {
  const t = await trainingTeam()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  await t.submit(t.person('ben'), 2)
  // only a team admin; a member or someone outside is refused
  await assert.rejects(t.service.training(t.person('ben'), {}), { status: 403, code: 'not_team_admin' })
  await assert.rejects(t.service.training(t.person('ben'), { orgId: 't1' }), { status: 403 })
  await assert.rejects(t.service.training(t.person('eve'), { orgId: 't1' }), { status: 404 })
  await assert.rejects(t.service.training(t.guest('gina'), { orgId: 't1' }), { status: 403 })
  const { report } = await t.service.training(t.person('dee'), {})
  assert.match(report.reportId, /^trn_/)
  assert.deepEqual([report.kind, report.summary.completed, report.summary.notCompleted], ['training', 1, 2])
  assert.deepEqual(report.suggestedControls.map((c) => c.code), ['CC1.4', 'CC2.2', 'A.6.3'])
  // the PDF and the ZIP, through Send to compliance tool's bundle path, for the team's admins only
  registerEvidenceBundles(async () => null)
  addEvidenceSource((principal, id, opts) => t.service.evidenceFor(principal, id, opts))
  try {
    const pdf = await evidenceBundleFor(t.person('ana'), report.reportId, { accept: ['application/pdf'] })
    assert.equal(pdf.mimeType, 'application/pdf')
    assert.equal(Buffer.from(pdf.bytes).subarray(0, 5).toString(), '%PDF-')
    assert.match(pdf.fileName, /^training-evidence-ai-2010-2026-2026-12-\d\d\.pdf$/)
    assert.match(pdf.description, /1 completed, 2 not yet\. Signed by Dee\. SHA-256 [0-9a-f]{64}\./)
    const zip = await evidenceBundleFor(t.person('dee'), report.reportId, { accept: ['application/zip'] })
    const entries = unzip(zip.bytes)
    const names = [...entries.keys()]
    assert.deepEqual(names.slice(0, 4), ['report.pdf', 'record.json', 'completions.csv', 'not-completed.csv'])
    assert.equal(sha(entries.get('record.json')), report.contentHash, 'shasum -a 256 record.json is the hash in the report')
    const record = JSON.parse(entries.get('record.json').toString())
    assert.deepEqual(record.completed.map((r) => r.name), ['Ben'])
    assert.ok(record.completed[0].certificateId && /\/verify\//.test(record.completed[0].verifyUrl))
    assert.deepEqual(record.notCompleted.map((r) => [r.name, r.status]), [['Cy', 'not_started'], ['Dee', 'not_started']])
    const credentialFile = names.find((name) => name.startsWith('credentials/'))
    assert.ok(credentialFile, 'the signed Open Badges 3.0 credential is in the ZIP')
    const credential = JSON.parse(entries.get(credentialFile).toString())
    assert.ok(credential.proof, 'signed')
    assert.equal(sha(entries.get(credentialFile)), record.completed[0].credentialSha256)
    assert.match(entries.get('completions.csv').toString(), /^name,completed_at,score,certificate_id,verify_url/)
    await assert.rejects(evidenceBundleFor(t.person('ben'), report.reportId, { accept: ['application/pdf'] }), { status: 404 }, 'a member is not an admin')
  } finally {
    registerEvidenceBundles(null)
  }
  // a period with nobody in it
  const empty = await t.service.training(t.person('dee'), { orgId: 't1', from: '2025-01-01T00:00:00Z', to: '2025-06-01T00:00:00Z' })
  assert.deepEqual([empty.report.summary.completed, empty.report.summary.notCompleted], [0, 3])
  await assert.rejects(t.service.training(t.person('dee'), { orgId: 't1', from: '2026-02-01T00:00:00Z', to: '2026-01-01T00:00:00Z' }), { status: 400 })
  await assert.rejects(t.service.training(t.person('dee'), { orgId: 't1', projectId: 'nope' }), { code: 'not_a_team_course' })
  assert.equal((await t.service.list(t.person('ana'), { orgId: 't1' })).reports.length, 2)
  await assert.rejects(t.service.list(t.person('ben'), { orgId: 't1' }), { status: 403 })
})

test('send: through the compliance tools service, to the control the tool lists for a suggested one unless the admin names another', async () => {
  const t = await trainingTeam()
  const { report } = await t.service.training(t.person('dee'), {})
  registerEvidenceBundles(async () => null)
  addEvidenceSource((principal, id, opts) => t.service.evidenceFor(principal, id, opts))
  try {
    const out = await t.service.send(t.person('dee'), { reportId: report.reportId, destination: 'sprinto' })
    assert.deepEqual([out.sent, out.target, out.suggested.control], [true, 'mon_14', 'CC1.4'])
    assert.equal(t.tools.sent[0].attestationId, report.reportId)
    const own = await t.service.send(t.person('dee'), { reportId: report.reportId, destination: 'sprinto', target: 'mon_1', format: 'zip' })
    assert.equal(own.target, 'mon_1', 'the admin\'s pick wins')
    assert.match(t.tools.sent[1].fileName, /\.zip$/)
    const controls = await t.service.controls(t.person('dee'), { reportId: report.reportId, destination: 'sprinto' })
    assert.deepEqual(controls.targets.map((c) => c.id), ['mon_14'])
    await assert.rejects(t.service.send(t.person('ben'), { reportId: report.reportId, destination: 'sprinto' }), { status: 404 })
    // a tool with no matching control: the admin is asked to pick one
    const bare = await trainingTeam()
    bare.tools.targets = async () => ({ list: true, targets: [{ id: 'x', label: 'Other' }] })
    const r2 = (await bare.service.training(bare.person('dee'), {})).report
    await assert.rejects(bare.service.send(bare.person('dee'), { reportId: r2.reportId, destination: 'sprinto' }), { status: 400, code: 'pick_control' })
  } finally {
    registerEvidenceBundles(null)
  }
})

test('Sprinto, through the real compliance tools service: the report\'s PDF goes as multipart files with the monitor_pk (the request shape the TEST walk checks)', async () => {
  const t = await trainingTeam()
  const { report } = await t.service.training(t.person('dee'), {})
  const seen = []
  registerEvidenceBundles(async () => null)
  addEvidenceSource((principal, id, opts) => t.service.evidenceFor(principal, id, opts))
  try {
    const { createEvidenceDestinations } = await import('../enterprise/server/evidence/service.mjs')
    const real = createEvidenceDestinations({
      connectors: [sprinto], vault: { available: () => true, save: async () => {}, tokenFor: async () => JSON.stringify({ apiKey: 'spr_tok' }), remove: async () => ({}) },
      accounts: { get: async () => ({ _id: 'u1:sprinto', ownerId: 'u1', destination: 'sprinto', status: 'active', checked: true, config: {} }), put: async () => {}, remove: async () => {}, forUser: async () => [], removeFor: async () => {} },
      deliveries: { insert: async () => {}, forAttestation: async () => [], removeFor: async () => {} },
      fetch: async (url, init) => { seen.push({ url, init }); return reply(201, { success: true, error: '' }) },
      restrict: (f) => f,
    })
    const sent = await real.send({ kind: 'person', userId: 'dee' }, { destination: 'sprinto', attestationId: report.reportId, target: 'mon_42' })
    assert.equal(sent.sent, true)
    const call = seen.at(-1)
    assert.equal(call.url, 'https://app.sprinto.com/api/v1/uploadEvidence')
    assert.equal(call.init.headers['api-token'], 'spr_tok')
    const parts = readMultipart(call.init)
    assert.deepEqual(parts.map((p) => p.name), ['monitor_pk', 'files'])
    assert.equal(parts[0].text, 'mon_42')
    assert.match(parts[1].fileName, /^training-evidence-.*\.pdf$/)
    assert.equal(parts[1].bytes.subarray(0, 5).toString(), '%PDF-')
  } finally {
    registerEvidenceBundles(null)
  }
})

test('recurring: training evidence each year to a connected tool and control, as the admin who set it; stopped by remove', async () => {
  const t = await trainingTeam()
  await assert.rejects(t.service.setSchedule(t.person('ben'), { orgId: 't1', kind: 'training', projectId: t.projectId, destination: 'sprinto', target: 'mon_14' }), { status: 403 })
  await assert.rejects(t.service.setSchedule(t.person('dee'), { kind: 'training', projectId: t.projectId, destination: 'drata', target: 'c1' }), { status: 409, code: 'not_connected' })
  const set = await t.service.setSchedule(t.person('dee'), { kind: 'training', projectId: t.projectId, destination: 'sprinto', target: 'mon_14' })
  assert.deepEqual([set.schedule.every, set.schedule.destination, set.schedule.target], ['year', 'sprinto', 'mon_14'])
  registerEvidenceBundles(async () => null)
  addEvidenceSource((principal, id, opts) => t.service.evidenceFor(principal, id, opts))
  try {
    const first = await t.service.sweep()
    assert.deepEqual(first.map((s) => s.sent), [true])
    assert.equal(t.tools.sent[0].userId, 'dee')
    assert.match(t.tools.sent[0].attestationId, /^trn_/)
    assert.deepEqual(await t.service.sweep(), [], 'not again until a year on')
    t.clock.add(366 * DAY)
    assert.equal((await t.service.sweep()).length, 1)
    // the admin is an admin no more: the send stops, and says why
    t.clock.add(366 * DAY)
    t.admins.delete('dee')
    const stopped = await t.service.sweep()
    assert.equal(stopped[0].sent, false)
    const kept = (await t.service.getSchedules(t.person('ana'), { orgId: 't1' })).schedules[0]
    assert.equal(kept.lastError.code, 'forbidden')
    await t.service.setSchedule(t.person('ana'), { orgId: 't1', remove: kept.scheduleId })
    assert.equal((await t.service.getSchedules(t.person('ana'), { orgId: 't1' })).schedules.length, 0)
  } finally {
    registerEvidenceBundles(null)
  }
})

// ------------------------------------------------------------------ an async tabletop and its after-action report

const INJECTS = ['Files on the shared drive are encrypted and a ransom note asks for payment.', 'The attackers say they copied customer data.']

async function tabletop() {
  const t = await learnWorld()
  t.answers.push(toolAnswer(OUTLINE))
  const proposed = await t.run(t.person('ana'), 'learn.build.propose', { topic: 'Ransomware tabletop' })
  const kept = await t.run(t.person('ana'), 'learn.build.apply', { suggestionId: proposed.suggestionId })
  const projectId = kept.projectId
  t.answers.push(toolAnswer({ template: 'incident-tabletop', title: 'Ransomware tabletop', prompt: 'A ransomware attack hits the finance team on a Friday.', roles: ['Incident lead', 'Comms'], injects: INJECTS.map((text) => ({ text })) }))
  const draft = await t.run(t.person('ana'), 'learn.build.draftStep', { projectId, stepId: 'tabletop' })
  await t.run(t.person('ana'), 'learn.build.apply', { suggestionId: draft.suggestionId })
  for (const userId of ['ben', 'cy', 'dee']) await t.run(t.person('ana'), 'projects.share', { projectId, userId, role: 'viewer' })
  await t.w.projects.updateOne({ _id: projectId }, { $set: { orgId: 't1' } })
  const at = { projectId, stepId: 'tabletop' }
  const reports = memoryReports()
  const schedules = memorySchedules()
  const tools = fakeTools()
  const admins = new Set(['dee'])
  let n = 0
  const service = createTrainingEvidence({
    teamPerson: async (userId, orgId) => (orgId === 't1' && ['ana', 'ben', 'cy', 'dee'].includes(userId) ? { isAdmin: admins.has(userId) } : null),
    teamName: async () => 'Team One',
    adminTeams: async (userId) => (admins.has(userId) ? ['t1'] : []),
    teamCourses: async (orgId) => (await t.w.projects.find({ orgId }).toArray()).filter((d) => d.course),
    members: async () => [],
    rowsFor: async () => ({ rows: [] }),
    userName: t.deps.userName,
    certificates: { store: { byId: async () => null } },
    drive: (projectId) => t.w.projects.findOne({ _id: projectId }),
    roleFor: async (userId) => ['ana', 'ben', 'cy', 'dee'].includes(userId),
    closedRun: (projectId, stepId, sessionId) => t.learn.sessions.lastClosed(projectId, stepId, sessionId),
    reports,
    schedules,
    evidence: () => tools,
    zip: writeZip,
    now: t.clock.now,
    newId: () => `ex${String((n += 1)).padStart(18, '0')}`,
  })
  return { t, at, projectId, service, reports, tools, schedules }
}

test('an async ransomware tabletop with two people: each inject\'s vote is kept, and the after-action report holds the scenario, timing, facilitator, credit, decisions, findings and owned action items', async () => {
  const { t, at, projectId, service, tools } = await tabletop()
  const shareSlate = async () => {
    const drive = await t.w.projects.findOne({ _id: projectId })
    return t.w.slates.findOne({ shareId: drive.course.path.find((s) => s.stepId === 'tabletop').shareId })
  }
  const closesAt = new Date(t.clock.now() + 2 * DAY).toISOString()
  const started = (await t.run(t.person('ana'), 'learn.exercise.start', { ...at, schedule: 'async', closesAt })).session
  assert.deepEqual([started.mode, started.phase], ['async', 'waiting'])
  for (const who of ['ben', 'cy']) await t.run(t.person(who), 'learn.exercise.join', at)
  // inject 1: both add an idea; reveal; both vote for "Isolate"
  await t.run(t.person('ana'), 'learn.exercise.next', at)
  await t.run(t.person('ben'), 'learn.exercise.idea', { ...at, text: 'Isolate the infected hosts.' })
  await t.run(t.person('cy'), 'learn.exercise.idea', { ...at, text: 'Call the insurer.' })
  t.clock.add(60 * 60 * 1000)
  const vote1 = (await t.run(t.person('ana'), 'learn.exercise.reveal', at)).session
  const isolate = vote1.choices.find((c) => c.text === 'Isolate the infected hosts.')
  await t.run(t.person('ben'), 'learn.exercise.vote', { ...at, noteId: isolate.noteId })
  await t.run(t.person('cy'), 'learn.exercise.vote', { ...at, noteId: isolate.noteId })
  // inject 2: ben's idea, his dot
  await t.run(t.person('ana'), 'learn.exercise.next', at)
  await t.run(t.person('ben'), 'learn.exercise.idea', { ...at, text: 'Tell customers within 72 hours.' })
  const vote2 = (await t.run(t.person('ana'), 'learn.exercise.reveal', at)).session
  await t.run(t.person('ben'), 'learn.exercise.vote', { ...at, noteId: vote2.choices.find((c) => c.text === 'Tell customers within 72 hours.').noteId })
  // no report before it ends
  await assert.rejects(service.exercise(t.person('ana'), { ...at }), { status: 409, code: 'not_closed' })
  // it ends on its own at closesAt, the first time anyone reads it
  t.clock.add(2 * DAY)
  assert.equal((await t.run(t.person('ben'), 'learn.exercise.get', at)).session.state, 'closed')
  const run = await t.learn.sessions.lastClosed(projectId, 'tabletop')
  assert.deepEqual(Object.values(run.decisions), [[{ text: 'Isolate the infected hosts.', dots: 2 }], [{ text: 'Tell customers within 72 hours.', dots: 1 }]], 'each vote under its own inject')
  // only the facilitator or a team admin signs it off
  await assert.rejects(service.exercise(t.person('ben'), { ...at }), { status: 403, code: 'facilitator_only' })
  await assert.rejects(service.exercise(t.person('eve'), { ...at }), { status: 404 })
  const { report } = await service.exercise(t.person('ana'), {
    ...at,
    findings: ['No offline backup of the finance share.', 'Nobody knew who calls the insurer.'],
    actions: [{ text: 'Set up offline backups', owner: 'Cy', dueAt: '2027-01-15' }, { text: 'Add the insurer to the call tree', owner: 'Ben' }],
    summary: 'Good first run.',
  })
  assert.match(report.reportId, /^aar_/)
  assert.deepEqual(report.summary, { participants: 2, credited: 2, injects: 2, findings: 2, actionItems: 2 })
  assert.deepEqual(report.suggestedControls.map((c) => c.code), ['CC7.4', 'CC7.5', 'A.5.24', 'A.5.25', 'A.5.26', 'A.5.27'])
  const file = await service.file(t.person('dee'), { reportId: report.reportId, format: 'zip' })
  const entries = unzip(Buffer.from(file.base64, 'base64'))
  assert.deepEqual([...entries.keys()], ['report.pdf', 'record.json', 'participants.csv', 'action-items.csv'])
  assert.equal(sha(entries.get('record.json')), report.contentHash)
  const record = JSON.parse(entries.get('record.json').toString())
  assert.equal(record.exercise.scenario, 'A ransomware attack hits the finance team on a Friday.')
  assert.equal(record.exercise.mode, 'async')
  assert.equal(record.facilitator.name, 'Ana')
  assert.ok(record.durationMinutes > 60 && record.startedAt && record.endedAt)
  assert.deepEqual(record.participants.map((p) => [p.name, p.role, p.credited]), [['Ben', 'Incident lead', true], ['Cy', 'Comms', true]])
  assert.deepEqual(record.injects.map((i) => [i.n, i.text, i.decisions.map((d) => d.text)]), [[1, INJECTS[0], ['Isolate the infected hosts.']], [2, INJECTS[1], ['Tell customers within 72 hours.']]])
  assert.deepEqual(record.actionItems, [{ text: 'Set up offline backups', owner: 'Cy', dueAt: '2027-01-15' }, { text: 'Add the insurer to the call tree', owner: 'Ben', dueAt: null }])
  assert.deepEqual([record.signedBy.name, record.signedBy.role], ['Ana', 'facilitator'])
  assert.match(entries.get('action-items.csv').toString(), /^action,owner,due\nSet up offline backups,Cy,2027-01-15\n/)
  const pdf = await service.file(t.person('ana'), { reportId: report.reportId })
  assert.equal(Buffer.from(pdf.base64, 'base64').subarray(0, 5).toString(), '%PDF-')
  assert.match(pdf.fileName, /^after-action-ransomware-tabletop-\d{4}-\d\d-\d\d\.pdf$/)
  // a participant who is no admin and did not sign cannot read it
  await assert.rejects(service.file(t.person('ben'), { reportId: report.reportId }), { status: 404 })
  // sent to the suggested incident-response control
  registerEvidenceBundles(async () => null)
  addEvidenceSource((principal, id, opts) => service.evidenceFor(principal, id, opts))
  try {
    const out = await service.send(t.person('dee'), { reportId: report.reportId, destination: 'sprinto' })
    assert.deepEqual([out.target, out.suggested.control], ['mon_74', 'CC7.4'])
    assert.equal(tools.sent.length, 1)
  } finally {
    registerEvidenceBundles(null)
  }
})

test('recurring after each exercise: a signed-off after-action report goes out at once to the control the admin set', async () => {
  const { t, at, projectId, service, tools } = await tabletop()
  await service.setSchedule(t.person('dee'), { orgId: 't1', kind: 'exercise', projectId, stepId: 'tabletop', destination: 'sprinto', target: 'mon_74' })
  await assert.rejects(service.setSchedule(t.person('dee'), { orgId: 't1', kind: 'exercise', projectId, stepId: 'intro', destination: 'sprinto', target: 'mon_74' }), { code: 'not_an_exercise' })
  await t.run(t.person('ana'), 'learn.exercise.start', at)
  await t.run(t.person('ben'), 'learn.exercise.join', at)
  await t.run(t.person('ana'), 'learn.exercise.next', at)
  await t.run(t.person('ben'), 'learn.exercise.idea', { ...at, text: 'Isolate.' })
  await t.run(t.person('ana'), 'learn.exercise.close', at)
  registerEvidenceBundles(async () => null)
  addEvidenceSource((principal, id, opts) => service.evidenceFor(principal, id, opts))
  try {
    const out = await service.exercise(t.person('ana'), { ...at, findings: ['x'] })
    assert.deepEqual(out.sent.map((s) => s.sent), [true])
    assert.deepEqual([tools.sent[0].userId, tools.sent[0].target, tools.sent[0].attestationId], ['dee', 'mon_74', out.report.reportId], 'as the admin who set it up')
  } finally {
    registerEvidenceBundles(null)
  }
})

// ------------------------------------------------------------------ the actions and Ask Slatebox

test('the actions: making a report is open to the person\'s agent, sending and signing off an exercise are the person\'s own; audit entries are known', () => {
  const actions = trainingEvidenceActions(() => ({}))
  const byId = new Map(actions.map((a) => [a.id, a]))
  assert.deepEqual([...byId.keys()], ['learn.evidence.training', 'learn.evidence.exercise', 'learn.evidence.list', 'learn.evidence.controls', 'learn.evidence.send', 'learn.evidence.file', 'learn.evidence.schedules', 'learn.evidence.schedule'])
  assert.deepEqual(byId.get('learn.evidence.send').principals, ['person'])
  assert.deepEqual(byId.get('learn.evidence.exercise').principals, ['person'])
  assert.ok(byId.get('learn.evidence.training').principals.includes('agent'))
  assert.equal(byId.get('learn.evidence.training').tool.name, 'make_training_evidence')
  for (const a of actions) if (a.audit?.action) assert.ok(AUDIT_ACTIONS[a.audit.action], `${a.id}: ${a.audit.action}`)
  // the words a person reads: agent, not AI; US spelling; evidence, never a certification
  const words = JSON.stringify(actions.map((a) => [a.title, a.description, a.tool]))
  assert.doesNotMatch(words, /\bAI\b|organis|authoris|colour|certified by Slatebox|SOC 2 compliant/)
})

test('Ask Slatebox: "send our security training evidence to Sprinto" makes the team\'s report and shows the Send card with the suggested control; the click sends it', async () => {
  const row = FACILITATION_ROWS.find((r) => r.intent === 'evidence.training')
  assert.deepEqual(row.match(commandWords('Please send our security training evidence to Sprinto.')), { kind: 'training', destination: 'sprinto' })
  assert.deepEqual(row.match(commandWords('send the tabletop after-action report to Drata')), { kind: 'exercise', destination: 'drata' })
  assert.equal(row.match(commandWords('send this to sprinto')), null, 'the slate\'s own sign-off stays with evidence.send')
  const order = FACILITATION_ROWS.map((r) => r.intent)
  assert.ok(order.indexOf('evidence.training') < order.indexOf('evidence.send'))
  const calls = []
  const report = { reportId: 'trn_000000000000000000a1', kind: 'training', title: 'Security awareness', summary: { completed: 5, notCompleted: 2, from: '2025-12-06T00:00:00Z', to: '2026-12-06T00:00:00Z' }, suggestedControls: TRAINING_CONTROLS }
  const ctx = {
    typed: true,
    call: async (id, input) => {
      calls.push([id, input])
      if (id === 'learn.evidence.training') return { report }
      if (id === 'evidence.destinations') return { enabled: true, destinations: [{ id: 'sprinto', name: 'Sprinto', connected: true }] }
      if (id === 'learn.evidence.controls') return { targets: [{ id: 'mon_14', label: 'CC1.4 Training', control: 'CC1.4' }] }
      if (id === 'evidence.send') return { sent: true, destinationName: 'Sprinto', url: null }
      throw new Error(`unexpected ${id}`)
    },
  }
  const out = await startIntent({ intent: 'evidence.training', params: { kind: 'training', destination: 'sprinto' } }, ctx)
  assert.equal(out.card.kind, 'evidence')
  assert.deepEqual([out.card.attestationId, out.card.destination, out.card.target], [report.reportId, 'sprinto', 'mon_14'])
  assert.deepEqual(out.card.report.controls, ['SOC 2 CC1.4', 'SOC 2 CC2.2', 'ISO 27001 A.6.3'])
  assert.match(out.reply, /Training evidence for Security awareness is signed \(5 completed, 2 not yet/)
  assert.ok(!calls.some(([id]) => id === 'evidence.send'), 'nothing is sent before the click')
  const pressed = await pressCard(out.card, { button: 'send', values: {} }, ctx)
  assert.equal(pressed.reply, 'Sent to Sprinto.')
  assert.deepEqual(calls.find(([id]) => id === 'evidence.send')[1], { destination: 'sprinto', attestationId: report.reportId, target: 'mon_14' })
  // words the person did not type wait for a Confirm card; nothing is made
  const outside = await startIntent({ intent: 'evidence.training', params: { kind: 'training', destination: 'sprinto' } }, { ...ctx, typed: false, call: async () => { throw new Error('nothing runs') } })
  assert.equal(outside.card.kind, 'confirm')
  // an exercise with no signed report yet
  const none = await startIntent({ intent: 'evidence.training', params: { kind: 'exercise', destination: 'sprinto' } }, { typed: true, call: async () => ({ reports: [] }) })
  assert.match(none.reply, /no after-action report to send yet/)
})
