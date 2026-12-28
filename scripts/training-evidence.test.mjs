// Training and exercise evidence (enterprise/server/learn/evidence.mjs): a team course's completions over a period and
// a tabletop's after-action report, each signed and frozen with the SHA-256 of its record, as a PDF or a ZIP (record.json,
// CSV files, the signed credentials) through Send to compliance tool (addEvidenceSource), with suggested SOC 2 and ISO
// 27001 controls, recurring sends, and Ask Slatebox's "send our security training evidence to Sprinto".
// Run with --import ./scripts/enterprise-resolve.mjs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  createTrainingEvidence, suggestTargets, trainingRecord, seal, csv, recordCsvFiles, recordPdf, pdfName, TRAINING_CONTROLS, EXERCISE_CONTROLS, EVIDENCE_NOTE, REPORT_ID, REUSE_MS, libraryOf,
} from '../enterprise/server/learn/evidence.mjs'
import { actionItem } from '../enterprise/client/action-items.mjs'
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
import { drawnWords } from './certificate-pdf-read.mjs'
import { pdfWords } from './pdf-words.mjs'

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
    forSession: async (sessionId) => [...rows.values()].find((d) => d.kind === 'exercise' && d.sessionId === sessionId) || null,
    removeFor: async (selector) => {
      for (const [id, d] of rows) if (Object.entries(selector).every(([k, v]) => (k === 'signedBy.userId' ? d.signedBy?.userId : d[k] ?? null) === v)) rows.delete(id)
    },
  }
}
const memorySchedules = () => {
  const rows = new Map()
  return {
    rows,
    forOrg: async (orgId) => [...rows.values()].filter((d) => d.orgId === orgId).map((d) => structuredClone(d)),
    put: async (doc) => rows.set(doc._id, structuredClone(doc)),
    update: async (id, fields) => { if (rows.has(id)) rows.set(id, { ...rows.get(id), ...structuredClone(fields) }) },
    remove: async (id) => rows.delete(id),
    removeFor: async (selector) => {
      for (const [id, d] of rows) if (Object.entries(selector).every(([k, v]) => d[k] === v)) rows.delete(id)
    },
    due: async (at) => [...rows.values()].filter((d) => d.kind === 'training' && !d.disabled && new Date(d.nextAt) <= at).map((d) => structuredClone(d)),
    // as Mongo's updateOne({ _id, nextAt }) does: only the first of two racing sweeps moves it on
    claim: async (s, nextAt) => {
      const row = rows.get(s._id)
      if (!row || new Date(row.nextAt).getTime() !== new Date(s.nextAt).getTime()) return false
      rows.set(s._id, { ...row, nextAt })
      return true
    },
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
  assert.deepEqual(record.summary, { members: 4, completed: 1, notCompleted: 3, nonMembersCompleted: 0 })
  assert.deepEqual(record.madeBy, { kind: 'person' })
  assert.equal(record.course.library, 'security-awareness')
  assert.equal(record.note, EVIDENCE_NOTE)
  assert.match(EVIDENCE_NOTE, /not a SOC 2 report/)
  const { json, contentHash } = seal(record)
  assert.equal(contentHash, sha(json))
  const files = recordCsvFiles(record)
  assert.match(files['not-completed.csv'], /^name,status/)
  assert.ok(files['not-completed.csv'].includes(`"'=HYPERLINK(""x"")"`), 'a formula is written as text')
  assert.equal(csv(['a'], [['x,y']]), 'a\n"x,y"\n')
  assert.equal(csv(['a'], [['x\ry']]), 'a\n"x\ry"\n', 'a carriage return is quoted too (the shared learners CSV cell)')
})

test('a revoked certificate never counts as completed; a past period reads every certificate, so a renewal after it does not hide a completion in it', () => {
  const drive = { _id: 'p1', course: { title: 'Security awareness', version: 3 } }
  const period = { from: '2025-01-01T00:00:00Z', to: '2025-12-31T23:59:59Z' }
  // ben: completed in 2025, renewed in 2026 (his row shows only the 2026 one); cy: her 2025 certificate was revoked;
  // dee: revoked in 2025, then a valid one in 2025 too; eve: no longer on the team, completed in 2025
  const rows = [
    { userId: 'ben', name: 'Ben', status: 'certified', issuedAt: '2026-03-01T00:00:00Z', certificateId: 'b2', checks: [] },
    { userId: 'cy', name: 'Cy', status: 'certified', issuedAt: '2025-05-01T00:00:00Z', certificateId: 'c1', revoked: true, checks: [] },
    { userId: 'dee', name: 'Dee', status: 'certified', issuedAt: '2025-09-01T00:00:00Z', certificateId: 'd2', checks: [] },
    { userId: 'eve', name: 'Eve', status: 'certified', issuedAt: '2025-02-01T00:00:00Z', certificateId: 'e1', checks: [] },
  ]
  const certs = {
    ben: [{ certificateId: 'b2', issuedAt: '2026-03-01T00:00:00Z', revoked: false, score: 100 }, { certificateId: 'b1', issuedAt: '2025-03-01T00:00:00Z', revoked: false, score: 80, verifyUrl: 'https://app.example/verify/b1' }],
    cy: [{ certificateId: 'c1', issuedAt: '2025-05-01T00:00:00Z', revoked: true, score: 90 }],
    dee: [{ certificateId: 'd1', issuedAt: '2025-04-01T00:00:00Z', revoked: true }, { certificateId: 'd2', issuedAt: '2025-09-01T00:00:00Z', revoked: false, score: 70 }],
    eve: [{ certificateId: 'e1', issuedAt: '2025-02-01T00:00:00Z', revoked: false }],
  }
  const members = ['ben', 'cy', 'dee'].map((userId) => ({ userId, name: userId }))
  const record = trainingRecord({ team: { id: 't1' }, drive, period, rows, members, certs, signedBy: { userId: 'dee', name: 'Dee' }, at: Date.parse('2026-12-06T00:00:00Z') })
  assert.deepEqual(record.completed.map((r) => [r.name, r.certificateId, r.score, r.member]), [['Ben', 'b1', 80, true], ['Dee', 'd2', 70, true], ['Eve', 'e1', null, false]])
  assert.deepEqual(record.notCompleted.map((r) => [r.name, r.status]), [['Cy', 'revoked']])
  assert.deepEqual(record.summary, { members: 3, completed: 3, notCompleted: 1, nonMembersCompleted: 1 })
  // without the full list (each row's newest certificate only), a revoked one still never counts
  const bare = trainingRecord({ team: { id: 't1' }, drive, period, rows, members, signedBy: { userId: 'dee', name: 'Dee' }, at: Date.now() })
  assert.ok(!bare.completed.some((r) => r.name === 'Cy'))
  assert.equal(bare.notCompleted.find((r) => r.name === 'Cy').status, 'revoked')
  // a roster cut at the limit says so
  const cut = trainingRecord({ team: { id: 't1' }, drive, period, rows, members, certs, signedBy: { userId: 'dee', name: 'Dee' }, at: Date.now(), truncated: true, membersTotal: 2500 })
  assert.deepEqual([cut.summary.truncated, cut.summary.membersTotal, cut.summary.listedAtMost], [true, 2500, 2000])
})

test('the PDF keeps who a name is when its font cannot draw it (the account id beside it); action items take an owner and a due date', async () => {
  assert.equal(pdfName('Ana', 'u1'), 'Ana')
  assert.match(pdfName('李雷', 'u2'), /\(account u2\)$/)
  assert.equal(pdfName('a'.repeat(500), 'u3'), 'a'.repeat(500))
  assert.equal(pdfName('a'.repeat(1_000_000), 'u3'), `${'a'.repeat(500)} (account u3)`)
  const drive = { _id: 'p1', course: { title: 'Security awareness', version: 1 } }
  const record = trainingRecord({ team: { id: 't1' }, drive, period: { from: '2026-01-01', to: '2026-12-31' }, rows: [], members: [{ userId: 'u2', name: '李雷' }], signedBy: { userId: 'u1', name: 'Ana' }, madeBy: { kind: 'agent', name: 'CI' }, at: Date.parse('2026-12-06T00:00:00Z') })
  const pdf = await recordPdf(record, 'a'.repeat(64))
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
  assert.deepEqual(actionItem('Set up offline backups - Cy - 2027-01-15'), { text: 'Set up offline backups', owner: 'Cy', dueAt: '2027-01-15' })
  assert.deepEqual(actionItem('Add the insurer to the call tree - Ben'), { text: 'Add the insurer to the call tree', owner: 'Ben' })
  assert.deepEqual(actionItem('Write it down'), { text: 'Write it down', owner: '' })
  assert.deepEqual(actionItem('A - B - C - Dee'), { text: 'A - B - C', owner: 'Dee' })
})

test('an after-action report holds all of its words, thousands of letters without a space among them', async () => {
  const source = readFileSync(new URL('../enterprise/server/learn/evidence.mjs', import.meta.url), 'utf8')
  assert.ok(!source.includes('widthOfTextAtSize'), 'its lines are the sign-off PDF\'s (paper-letters.mjs)')
  const report = (text) => ({
    kind: 'exercise', team: { id: 't1', name: 'Acme' }, exercise: { title: 'Tabletop', scenario: text, mode: 'live' }, startedAt: null, durationMinutes: null, facilitator: { userId: 'u1', name: 'Ana' },
    participants: [], injects: [{ n: 1, text, decisions: [{ text, dots: 1 }] }], findings: [text], actionItems: [{ text, owner: 'Cy', dueAt: null }], summary: text,
    suggestedControls: EXERCISE_CONTROLS, signedBy: { userId: 'u1', name: 'Ana' }, madeBy: { kind: 'person' }, signedAt: '2026-12-06T00:00:00.000Z',
  })
  // (letters the server draws take their time: twice as many as any of these texts may have)
  for (const [letters, length] of [['abcdefghij', 4000], ['abcdefghij', 100_000], ['日本語の記録です。よし', 4000]]) {
    const text = letters.repeat(length / 10 + 1).slice(0, length)
    const drawn = await drawnWords(await recordPdf(report(text), 'a'.repeat(64)))
    assert.equal(drawn.split(text).length - 1, 6, 'the scenario, the inject, its decision, the finding, the action and the summary')
    assert.ok(drawn.includes(EVIDENCE_NOTE.slice(0, 40).replaceAll(' ', '')), 'and what comes after them')
  }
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
  const audited = []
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
    audit: async (entry) => audited.push(entry),
    zip: writeZip,
    now: t.clock.now,
    newId: () => `id${String((n += 1)).padStart(18, '0')}`,
  })
  return { ...t, service, reports, schedules, tools, admins, audited, memberIds }
}

test('a participation certificate has no score in the evidence, even when a later course version has checks', async () => {
  const t = await trainingTeam()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  await t.submit(t.person('ben'), 2)
  // Present an ungraded certificate from the earlier version. The internal completion percentage
  // must not become a quiz grade, or be replaced by this learner's newer attempt.
  const { store } = t.learn.certificates
  const forCourse = store.forCourse.bind(store)
  store.forCourse = async id => (await forCourse(id)).map(row => ({ ...row, score: { score: 0, max: 0, percent: 100 }, checks: [] }))
  const { report } = await t.service.training(t.person('dee'), {})
  const file = await t.service.file(t.person('dee'), { reportId: report.reportId, format: 'zip' })
  const entries = unzip(Buffer.from(file.base64, 'base64'))
  const record = JSON.parse(entries.get('record.json').toString())
  assert.deepEqual(record.completed.map(r => [r.name, r.score]), [['Ben', null]])
  assert.match(entries.get('completions.csv').toString(), /Ben,[^,]+,,/)
})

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
  // the course's owner (ana, who made it) is in scope like everyone else
  assert.deepEqual([report.kind, report.summary.completed, report.summary.notCompleted], ['training', 1, 3])
  assert.deepEqual(report.suggestedControls.map((c) => c.code), ['CC1.4', 'CC2.2', 'A.6.3'])
  // the PDF and the ZIP, through Send to compliance tool's bundle path, for the team's admins only
  registerEvidenceBundles(async () => null)
  addEvidenceSource((principal, id, opts) => t.service.evidenceFor(principal, id, opts))
  try {
    const pdf = await evidenceBundleFor(t.person('ana'), report.reportId, { accept: ['application/pdf'] })
    assert.equal(pdf.mimeType, 'application/pdf')
    assert.equal(Buffer.from(pdf.bytes).subarray(0, 5).toString(), '%PDF-')
    assert.match(pdf.fileName, /^training-evidence-ai-2010-2026-2026-12-\d\d\.pdf$/)
    assert.match(pdf.description, /1 completed, 3 not yet\. Signed by Dee\. SHA-256 [0-9a-f]{64}\./)
    const zip = await evidenceBundleFor(t.person('dee'), report.reportId, { accept: ['application/zip'] })
    const entries = unzip(zip.bytes)
    const names = [...entries.keys()]
    assert.deepEqual(names.slice(0, 4), ['report.pdf', 'record.json', 'completions.csv', 'not-completed.csv'])
    assert.equal(sha(entries.get('record.json')), report.contentHash, 'shasum -a 256 record.json is the hash in the report')
    const record = JSON.parse(entries.get('record.json').toString())
    assert.deepEqual(record.completed.map((r) => r.name), ['Ben'])
    assert.ok(record.completed[0].certificateId && /\/verify\//.test(record.completed[0].verifyUrl))
    assert.deepEqual(record.notCompleted.map((r) => [r.name, r.status]), [['Ana', 'not_started'], ['Cy', 'not_started'], ['Dee', 'not_started']])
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
  assert.deepEqual([empty.report.summary.completed, empty.report.summary.notCompleted], [0, 4])
  await assert.rejects(t.service.training(t.person('dee'), { orgId: 't1', from: '2026-02-01T00:00:00Z', to: '2026-01-01T00:00:00Z' }), { status: 400 })
  await assert.rejects(t.service.training(t.person('dee'), { orgId: 't1', projectId: 'nope' }), { code: 'not_a_team_course' })
  assert.equal((await t.service.list(t.person('ana'), { orgId: 't1' })).reports.length, 2)
  assert.equal((await t.service.list(t.person('ana'), {})).reports.length, 2, 'with no orgId: every team the person is an admin of')
  await assert.rejects(t.service.list(t.person('ben'), { orgId: 't1' }), { status: 403 })
  // asked again for the same course and the default period within minutes: the same report, not another copy
  const again = await t.service.training(t.person('dee'), {})
  assert.deepEqual([again.reused, again.report.reportId], [true, report.reportId])
  t.clock.add(REUSE_MS + 1000)
  assert.notEqual((await t.service.training(t.person('dee'), {})).report.reportId, report.reportId)
})

test('a revoked certificate is listed as revoked, never as completed', async () => {
  const t = await trainingTeam()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  const issued = await t.submit(t.person('ben'), 2)
  const certificateId = issued?.certificate?.certificateId || (await t.learn.certificates.store.forCourse(t.projectId))[0]._id
  await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId, reason: 'Issued by mistake.' })
  const { report } = await t.service.training(t.person('dee'), {})
  const record = JSON.parse((await t.reports.get(report.reportId)).json)
  assert.deepEqual(record.completed, [])
  assert.deepEqual(record.notCompleted.find((r) => r.name === 'Ben').status, 'revoked')
  assert.deepEqual((await t.reports.get(report.reportId)).credentials, [], 'a revoked credential is not in the ZIP')
})

test('a former admin reads, downloads and sends nothing of the team\'s reports, not even the ones they signed; an agent\'s report says so and gets the PDF only', async () => {
  const t = await trainingTeam()
  const { report } = await t.service.training(t.person('dee'), {})
  t.admins.delete('dee')
  assert.deepEqual((await t.service.list(t.person('dee'), {})).reports, [])
  await assert.rejects(t.service.file(t.person('dee'), { reportId: report.reportId, format: 'zip' }), { status: 404 })
  await assert.rejects(t.service.send(t.person('dee'), { reportId: report.reportId, destination: 'sprinto' }), { status: 404 })
  assert.equal(await t.service.evidenceFor(t.person('dee'), report.reportId, { accept: ['application/pdf'] }), null)
  // left the team altogether: the same
  t.memberIds.splice(t.memberIds.indexOf('dee'), 1)
  await assert.rejects(t.service.file(t.person('dee'), { reportId: report.reportId }), { status: 404 })
  // ana (still an admin) through her agent: the record says an agent made it; the ZIP stays with people
  const agent = { ...t.token('ana'), teamId: 't1' }
  const made = await t.service.training(agent, {})
  assert.equal(made.report.madeBy, 'agent')
  const record = JSON.parse((await t.reports.get(made.report.reportId)).json)
  assert.deepEqual(record.madeBy, { kind: 'agent', agentId: 'tok-ana', name: 't' })
  await assert.rejects(t.service.file(agent, { reportId: made.report.reportId, format: 'zip' }), { status: 403, code: 'person_only' })
  assert.match((await t.service.file(agent, { reportId: made.report.reportId })).fileName, /\.pdf$/)
})

test('a token makes, lists, reads, sends and schedules the evidence of the team it was made in only', async () => {
  const t = await trainingTeam()
  const { report } = await t.service.training(t.person('dee'), {})
  const { reportId } = report
  const kept = async () => JSON.stringify([await t.reports.forOrg('t1'), await t.schedules.forOrg('t1')])
  const before = await kept()
  const refused = { status: 403, message: /^This token was not made in that team\./ }
  for (const made of [{ teamId: 't2' }, { teamId: null }, {}]) {
    const token = { ...t.token('ana'), ...made }
    await assert.rejects(t.service.training(token, { orgId: 't1' }), refused)
    await assert.rejects(t.service.training(token, {}), { status: 403, code: 'not_team_admin' }, 'its own team is not taken for another one')
    await assert.rejects(t.service.list(token, { orgId: 't1' }), refused)
    assert.deepEqual((await t.service.list(token, {})).reports, [])
    await assert.rejects(t.service.file(token, { reportId }), { status: 404 })
    assert.equal(await t.service.evidenceFor(token, reportId, { accept: ['application/pdf'] }), null)
    await assert.rejects(t.service.send(token, { reportId, destination: 'sprinto' }), { status: 404 })
    await assert.rejects(t.service.getSchedules(token, { orgId: 't1' }), refused)
    await assert.rejects(t.service.setSchedule(token, { orgId: 't1', kind: 'training', destination: 'sprinto', target: 'mon_42' }), refused)
  }
  assert.equal(await kept(), before)
  const own = { ...t.token('ana'), teamId: 't1' }
  assert.deepEqual((await t.service.list(own, {})).reports.map((r) => r.reportId), [reportId])
  assert.match((await t.service.file(own, { reportId })).fileName, /\.pdf$/)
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
    // two server processes sweep at once: one claims it, so it goes out once
    const [first, other] = await Promise.all([t.service.sweep(), t.service.sweep()])
    assert.deepEqual([...first, ...other].map((s) => s.sent), [true])
    assert.equal(t.tools.sent.length, 1)
    assert.equal(t.tools.sent[0].userId, 'dee')
    assert.match(t.tools.sent[0].attestationId, /^trn_/)
    // the sweep's report and send are in the activity log, as the admin, with the report's hash
    const firstReport = await t.reports.get(t.tools.sent[0].attestationId)
    assert.deepEqual(t.audited.map((e) => [e.action, e.actor.userId, e.via, e.orgId, e.details.hash, e.details.source]), [
      ['learn.evidence_made', 'dee', 'system', 't1', firstReport.contentHash, 'schedule'],
      ['export.training_evidence', 'dee', 'system', 't1', firstReport.contentHash, 'schedule'],
    ])
    assert.deepEqual(JSON.parse(firstReport.json).madeBy, { kind: 'schedule', scheduleId: set.schedule.scheduleId })
    assert.deepEqual(await t.service.sweep(), [], 'not again until a year on')
    t.clock.add(366 * DAY)
    assert.equal((await t.service.sweep()).length, 1)
    // periods follow on from each other: no day falls between two reports
    const second = JSON.parse((await t.reports.get(t.tools.sent[1].attestationId)).json)
    assert.equal(second.period.from, JSON.parse(firstReport.json).period.to)
    // the admin is an admin no more: the send stops for good, and says why
    t.clock.add(366 * DAY)
    t.admins.delete('dee')
    const stopped = await t.service.sweep()
    assert.deepEqual([stopped[0].sent, stopped[0].stopped], [false, true])
    const kept = (await t.service.getSchedules(t.person('ana'), { orgId: 't1' })).schedules[0]
    assert.deepEqual([kept.lastError.code, kept.stopped], ['forbidden', true])
    t.clock.add(366 * DAY)
    t.admins.add('dee')
    assert.deepEqual(await t.service.sweep(), [], 'a stopped send never comes back on its own')
    assert.equal(t.tools.sent.length, 2)
    // firstAt: a date within the next year
    await assert.rejects(t.service.setSchedule(t.person('ana'), { orgId: 't1', kind: 'training', projectId: t.projectId, destination: 'sprinto', target: 'mon_14', firstAt: 'soon' }), { status: 400 })
    await assert.rejects(t.service.setSchedule(t.person('ana'), { orgId: 't1', kind: 'training', projectId: t.projectId, destination: 'sprinto', target: 'mon_14', firstAt: new Date(t.clock.now() + 400 * DAY).toISOString() }), { status: 400 })
    await t.service.setSchedule(t.person('ana'), { orgId: 't1', remove: kept.scheduleId })
    assert.equal((await t.service.getSchedules(t.person('ana'), { orgId: 't1' })).schedules.length, 0)
    // a deleted team takes its reports and recurring sends with it
    await t.service.setSchedule(t.person('ana'), { orgId: 't1', kind: 'training', projectId: t.projectId, destination: 'sprinto', target: 'mon_14' })
    assert.ok(t.reports.rows.size > 0)
    await t.service.teamRemoved('t1')
    assert.deepEqual([t.reports.rows.size, t.schedules.rows.size], [0, 0])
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
  const access = new Set(['ana', 'ben', 'cy', 'dee'])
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
    roleFor: async (userId) => access.has(userId),
    closedRun: (projectId, stepId, sessionId) => t.learn.sessions.lastClosed(projectId, stepId, sessionId),
    reports,
    schedules,
    evidence: () => tools,
    zip: writeZip,
    now: t.clock.now,
    newId: () => `ex${String((n += 1)).padStart(18, '0')}`,
  })
  return { t, at, projectId, service, reports, tools, schedules, access, admins }
}

test('an async ransomware tabletop with two people: each inject\'s vote is kept, and the after-action report holds the scenario, timing, facilitator, credit, decisions, findings and owned action items', async () => {
  const { t, at, projectId, service, tools, access } = await tabletop()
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
  // someone without access learns nothing about the course: the same 404 for a step that is no exercise
  await assert.rejects(service.exercise(t.person('eve'), { projectId, stepId: 'intro' }), { status: 404, code: 'not_found' })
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
  // a run is signed off once
  await assert.rejects(service.exercise(t.person('dee'), { ...at, findings: ['again'] }), { status: 409, code: 'already_signed' })
  // a team admin finds the report the facilitator signed, with no team named (Ask Slatebox's "send the tabletop report")
  assert.deepEqual((await service.list(t.person('dee'), { kind: 'exercise' })).reports.map((r) => r.reportId), [report.reportId])
  // the facilitator, once removed from the course, no longer reads it
  access.delete('ana')
  await assert.rejects(service.file(t.person('ana'), { reportId: report.reportId }), { status: 404 })
  access.add('ana')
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
  const { t, at, projectId, service, tools, access } = await tabletop()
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
    // a facilitator removed from the course meanwhile signs nothing (and nothing is sent on their word)
    access.delete('ana')
    await assert.rejects(service.exercise(t.person('ana'), { ...at, findings: ['x'] }), { status: 404 })
    assert.equal(tools.sent.length, 0)
    access.add('ana')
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
  // the activity log anchors each report: its hash and its team, made and sent
  const report = { reportId: 'trn_000000000000000000a1', kind: 'training', orgId: 't1', projectId: 'p1', contentHash: 'f'.repeat(64) }
  const made = byId.get('learn.evidence.training').audit
  assert.deepEqual([made.details({}, { report }), made.orgId({}, { report })], [{ kind: 'training', attestationId: report.reportId, hash: report.contentHash, projectId: 'p1' }, 't1'])
  const sent = byId.get('learn.evidence.send').audit
  const out = { ...report, destinationName: 'Sprinto', target: 'mon_14', format: 'pdf' }
  assert.equal(sent.details({ reportId: report.reportId, destination: 'sprinto' }, out).hash, report.contentHash)
  assert.equal(sent.orgId({}, out), 't1')
  assert.equal(byId.get('learn.evidence.exercise').audit.details({}, { report: { ...report, kind: 'exercise' } }).hash, report.contentHash)
  // the words a person reads: agent, not AI; US spelling; evidence, never a certification
  const words = JSON.stringify(actions.map((a) => [a.title, a.description, a.tool]))
  assert.doesNotMatch(words, /\bAI\b|organis|authoris|colour|certified by Slatebox|SOC 2 compliant/)
})

test('Ask Slatebox: "send our security training evidence to Sprinto" shows the Send card with the suggested control; only the click makes, signs and sends the report', async () => {
  const row = FACILITATION_ROWS.find((r) => r.intent === 'evidence.training')
  assert.deepEqual(row.match(commandWords('Please send our security training evidence to Sprinto.')), { kind: 'training', destination: 'sprinto' })
  assert.deepEqual(row.match(commandWords('send the tabletop after-action report to Drata')), { kind: 'exercise', destination: 'drata' })
  assert.equal(row.match(commandWords('send this to sprinto')), null, 'the slate\'s own sign-off stays with evidence.send')
  const order = FACILITATION_ROWS.map((r) => r.intent)
  assert.ok(order.indexOf('evidence.training') < order.indexOf('evidence.send'))
  const calls = []
  const report = { reportId: 'trn_000000000000000000a1', kind: 'training', title: 'Security awareness', summary: { completed: 5, notCompleted: 2, from: '2025-12-06T00:00:00Z', to: '2026-12-06T00:00:00Z' }, suggestedControls: TRAINING_CONTROLS }
  const tools = { enabled: true, destinations: [{ id: 'sprinto', name: 'Sprinto', connected: true }, { id: 'drata', name: 'Drata', connected: false }] }
  const ctx = {
    typed: true,
    call: async (id, input) => {
      calls.push([id, input])
      if (id === 'learn.evidence.training') return { report }
      if (id === 'evidence.destinations') return tools
      if (id === 'learn.evidence.controls') return { kind: input.kind, suggestedControls: TRAINING_CONTROLS, targets: [{ id: 'mon_14', label: 'CC1.4 Training', control: 'CC1.4' }] }
      if (id === 'learn.evidence.send') return { sent: true, destinationName: 'Sprinto', url: null, reportId: input.reportId }
      throw new Error(`unexpected ${id}`)
    },
  }
  const out = await startIntent({ intent: 'evidence.training', params: { kind: 'training', destination: 'sprinto' } }, ctx)
  assert.equal(out.card.kind, 'evidence')
  assert.deepEqual([out.card.attestationId, out.card.destination, out.card.target, out.card.report.make], [null, 'sprinto', 'mon_14', 'training'])
  assert.deepEqual(out.card.report.controls, ['SOC 2 CC1.4', 'SOC 2 CC2.2', 'ISO 27001 A.6.3'])
  assert.match(out.reply, /Your click on Send makes the report, signs it as you and sends it\. Nothing is made or sent before that\./)
  assert.deepEqual(calls.find(([id]) => id === 'learn.evidence.controls')[1], { kind: 'training', destination: 'sprinto' })
  assert.ok(!calls.some(([id]) => id === 'learn.evidence.training' || id.endsWith('.send')), 'nothing is made, signed or sent before the click')
  // the click: made, signed and sent, through learn.evidence.send (its log entry keeps the report's hash)
  const pressed = await pressCard(out.card, { button: 'send', values: {} }, ctx)
  assert.equal(pressed.reply, 'Sent to Sprinto.')
  assert.deepEqual(calls.filter(([id]) => id === 'learn.evidence.training' || id.endsWith('.send')), [['learn.evidence.training', {}], ['learn.evidence.send', { reportId: report.reportId, destination: 'sprinto', target: 'mon_14' }]])
  // a tool that is not connected: the connect card, and no report is made
  calls.length = 0
  const notConnected = await pressCard({ ...out.card, destination: 'drata' }, { button: 'send', values: {} }, ctx)
  assert.equal(notConnected.card.kind, 'connect')
  assert.ok(!calls.some(([id]) => id === 'learn.evidence.training'))
  const drata = await startIntent({ intent: 'evidence.training', params: { kind: 'training', destination: 'drata' } }, ctx)
  assert.equal(drata.card.kind, 'connect')
  // words the person did not type: the same Send card, and still nothing made before the click
  calls.length = 0
  const outside = await startIntent({ intent: 'evidence.training', params: { kind: 'training', destination: 'sprinto' } }, { ...ctx, typed: false })
  assert.equal(outside.card.kind, 'evidence')
  assert.ok(!calls.some(([id]) => id === 'learn.evidence.training' || id.endsWith('.send')))
  // an exercise: the newest after-action report the person may read, sent as it was signed
  const aar = { reportId: 'aar_000000000000000000b1', kind: 'exercise', title: 'Ransomware tabletop', signedBy: 'Ana', summary: { participants: 3, findings: 2, actionItems: 1 }, suggestedControls: EXERCISE_CONTROLS }
  calls.length = 0
  const ex = await startIntent({ intent: 'evidence.training', params: { kind: 'exercise', destination: 'sprinto' } }, { ...ctx, call: async (id, input) => (id === 'learn.evidence.list' ? (calls.push([id, input]), { reports: [aar] }) : ctx.call(id, input)) })
  assert.deepEqual(calls[0], ['learn.evidence.list', { kind: 'exercise' }])
  assert.equal(ex.card.attestationId, aar.reportId)
  assert.match(ex.reply, /signed off by Ana \(3 people took part, 2 findings, 1 action item\)/)
  await pressCard(ex.card, { button: 'send', values: {} }, ctx)
  assert.deepEqual(calls.filter(([id]) => id.endsWith('.send')), [['learn.evidence.send', { reportId: aar.reportId, destination: 'sprinto', target: 'mon_14' }]])
  // an exercise with no signed report yet
  const none = await startIntent({ intent: 'evidence.training', params: { kind: 'exercise', destination: 'sprinto' } }, { typed: true, call: async () => ({ reports: [] }) })
  assert.match(none.reply, /no after-action report to send yet/)
})

test('a rehearsal report distinguishes decisions from votes and an early stop from completion', async () => {
  const { t, at, projectId, service } = await tabletop()
  const { tabletopEntry } = await import('../web/app/server/learn/team-tabletops.mjs')
  const { exercise } = tabletopEntry({ _id:'builtin-course-ransomware-tabletop', origin:'builtin' }, 'supplier').steps[1]
  const scripted = { ...exercise, injects:exercise.injects.map((text,i) => ({ id:'i'+(i+1), text })) }
  await t.buildStore.updateOne({ _id:projectId }, { $set:{ 'steps.tabletop.exercise':scripted } })
  const run = async (who, action, args = {}) => (await t.run(t.person(who), 'learn.exercise.'+action, { ...at, ...args })).session
  for (const n of [1,4]) {
    const {sessionId} = await run('ana','start')
    await run('ben','join')
    await run('cy','join')
    let decision = {}
    for (let i=1;i<=n;i++) {
      await run('ana','next',decision)
      await run('ben','idea',{text:'Wait for the vendor '+i})
      const vote = await run('ana','reveal')
      await run('cy','vote',{noteId:vote.choices[0].noteId})
      decision = {resolution:{sessionId,injectId:'i'+i,text:'Pause the sync for review '+i}}
    }
    if (n === 1) await t.run(t.token('ana'), 'learn.exercise.close', { ...at, ...decision })
    else await run('ana','close',decision)
    const { report } = await service.exercise(t.person('dee'), { ...at, sessionId, summary:'Supplier review under plan revision 3',
      findings:['Escalation contacts were missing'], actions:[{ text:'Update the call tree',owner:'Cy',dueAt:'2027-01-15' }] })
    assert.deepEqual(report.summary.rehearsal, {planned:4,voted:n,recorded:n,completed:n===4})
    const file = await service.file(t.person('dee'), {reportId:report.reportId,format:'zip'})
    const entries = unzip(Buffer.from(file.base64,'base64'))
    const bytes = entries.get('record.json')
    assert.equal(createHash('sha256').update(bytes).digest('hex'),report.contentHash)
    const record = JSON.parse(bytes)
    assert.equal(record.injects.length,n)
    assert.equal(record.injects.at(-1).resolution.text,'Pause the sync for review '+n)
    assert.equal(record.injects.at(-1).resolution.recordedBy.userId,'ana')
    assert.equal(record.injects.at(-1).resolution.recordedBy.via, n === 1 ? 'agent' : undefined)
    assert.match(entries.get('decisions.csv').toString(), n === 1 ? /,agent\s*$/ : /,app\s*$/)
    assert.equal(record.injects.at(-1).decisions[0].text,'Wait for the vendor '+n)
    assert.match(entries.get('decisions.csv').toString(),/Pause the sync for review 1/)
    assert.match(entries.get('action-items.csv').toString(),/Update the call tree,Cy,2027-01-15/)
    const pdf = (await pdfWords(entries.get('report.pdf'))).join(' ')
    assert.match(pdf,n===4 ? /Participation requirements met/ : /Incomplete/)
    assert.equal(pdf.includes('via agent'), n === 1)
    assert.match(pdf,/Pause the sync for review 1/)
    const pages = pdf.split(/Page \d+ of \d+/).slice(0, -1)
    assert.ok(pages.length)
    assert.ok(pages.every(page => page.includes(report.contentHash.slice(0,12))))
    for (let i = 1; i <= n; i++) {
      const page = pages.find(p => p.includes('Update '+i+' of 4'))
      assert.ok(page?.includes('Revealed ') && page.includes('Scenario time '))
      assert.ok(page.includes('Pause the sync for review '+i) && page.includes('Wait for the vendor '+i))
    }
    if (n===1) assert.ok(!bytes.toString().includes(exercise.injects[1]))
  }
})
