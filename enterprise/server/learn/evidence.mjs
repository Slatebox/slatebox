// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Training and exercise evidence: what a team's security training and its tabletop exercises leave for an auditor, sent
// through the same Send to compliance tool path as a signed-off diagram (enterprise/server/evidence). Free on Slatebox
// Cloud and on every self-hosted install, as the rest of that path is.
//   training   a team course and a period: who completed it (when, score, certificate id, its /verify address, the
//              signed Open Badges 3.0 credential) and who has not yet. Generated, and signed, by a team admin.
//   exercise   an after-action report of a group exercise run (a tabletop, live or in people's own time): the scenario,
//              date and duration, the facilitator, who took part and who earned credit, what each inject's vote chose,
//              the findings and the action items with owners. Signed off by the facilitator or a team admin.
// Each report is frozen when signed: record.json is its canonical JSON, and contentHash is that file's SHA-256, so an
// auditor checks it with `shasum -a 256 record.json`. It goes out as a PDF report or a ZIP (the PDF, record.json, CSV
// files and, for training, each signed credential), through addEvidenceSource (web/app/server/evidence/bundles.mjs):
// any connected tool (Drata, Sprinto, Vanta, …) takes it as it takes a signed-off version, with suggested controls the
// admin can change. Slatebox gives evidence, never an attestation: every report says so.
// Pure: stores and services come in as deps (meteor.js gives the real ones; the tests fakes).
import { createHash, randomBytes } from 'node:crypto'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { canonicalJson } from '/server/attestations/canonical.mjs'
import { pdfSafe } from '/server/attestations/render.mjs'

export const TRAINING_CONTROLS = Object.freeze([
  Object.freeze({ framework: 'SOC 2', code: 'CC1.4', label: 'Commitment to competence: security awareness training' }),
  Object.freeze({ framework: 'SOC 2', code: 'CC2.2', label: 'Internal communication of security responsibilities' }),
  Object.freeze({ framework: 'ISO 27001', code: 'A.6.3', label: 'Information security awareness, education and training' }),
])
export const EXERCISE_CONTROLS = Object.freeze([
  Object.freeze({ framework: 'SOC 2', code: 'CC7.4', label: 'Responding to security incidents (incident response tested)' }),
  Object.freeze({ framework: 'SOC 2', code: 'CC7.5', label: 'Recovering from security incidents' }),
  Object.freeze({ framework: 'ISO 27001', code: 'A.5.24', label: 'Incident management planning and preparation' }),
  Object.freeze({ framework: 'ISO 27001', code: 'A.5.25', label: 'Assessment and decision on information security events' }),
  Object.freeze({ framework: 'ISO 27001', code: 'A.5.26', label: 'Response to information security incidents' }),
  Object.freeze({ framework: 'ISO 27001', code: 'A.5.27', label: 'Learning from information security incidents' }),
])
export const controlsFor = (kind) => (kind === 'exercise' ? EXERCISE_CONTROLS : TRAINING_CONTROLS)
// The library's security courses: "our security training" means a team course copied from one of these (or any course
// the team's rules assign).
export const SECURITY_COURSES = Object.freeze(['security-awareness', 'incident-response', 'ransomware-tabletop', 'threat-modeling-as-a-team', 'personal-data-at-work', 'secure-your-startup'])
export const REPORT_ID = /^(trn|aar)_[A-Za-z0-9]{16,40}$/
export const EVIDENCE_NOTE = 'Evidence recorded in Slatebox. It is not a SOC 2 report, an ISO 27001 certificate or an auditor\'s opinion.'
export const LIMITS = Object.freeze({ findings: 30, actions: 30, text: 500, people: 2000, periodDays: 731, schedules: 20 })
const DAY = 86_400_000
const ID = /^[A-Za-z0-9_-]{1,64}$/

export class TrainingEvidenceError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'LearnError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}
const fail = (status, code, message, details) => new TrainingEvidenceError(status, code, message, details)
const words = (value, max = LIMITS.text) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const iso = (value) => (value ? new Date(value).toISOString() : null)
const day = (value) => (value ? iso(value).slice(0, 10) : '')
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const scoreOf = (row) => {
  const taken = (row.checks || []).filter((check) => Number.isFinite(check.percent))
  return taken.length ? Math.round(taken.reduce((sum, check) => sum + check.percent, 0) / taken.length) : null
}

// ------------------------------------------------------------------ control suggestions

// A control's code as tools write it: "CC1.4", "CC 1.4", "A.6.3", "A 6.3", "A.5.24" (never "CC1.41").
const codeRe = (code) => new RegExp(`(^|[^A-Za-z0-9.])${code.replace(/\./g, '\\.?\\s?').replace(/^([A-Z]+)(?=\d)/, '$1\\s?')}(?![0-9])`, 'i')

/**
 * The places in a tool (its targets list: [{ id, label }]) that name one of the suggested controls, in the order of the
 * suggestions. The admin changes it by sending to another target.
 */
export function suggestTargets(kind, targets = []) {
  const out = []
  for (const control of controlsFor(kind)) {
    const re = codeRe(control.code)
    for (const t of targets || []) {
      if (!t || out.some((o) => o.id === String(t.id))) continue
      if (re.test(String(t.label || '')) || re.test(String(t.id || ''))) out.push({ id: String(t.id), label: String(t.label || t.id), control: control.code })
    }
  }
  return out
}

// ------------------------------------------------------------------ records (pure)

/**
 * The training record: one team course over a period. rows: the course's learners (server/learn/report.mjs rowsFor);
 * members: the team's members [{ userId, name }]; credentials: { [certificateId]: { id, json } } (the signed ones).
 */
export function trainingRecord({ team, drive, period, rows, members, credentials = {}, signedBy, at }) {
  const from = new Date(period.from).getTime()
  const to = new Date(period.to).getTime()
  const done = (row) => ['certified', 'complete', 'lapsed'].includes(row.status) && (row.issuedAt || row.completedAt)
  const inPeriod = (row) => {
    const when = new Date(row.issuedAt || row.completedAt).getTime()
    return when >= from && when <= to
  }
  const completed = rows.filter((row) => done(row) && inPeriod(row)).map((row) => {
    const credential = row.certificateId ? credentials[row.certificateId] : null
    return {
      userId: row.userId, name: row.name, completedAt: iso(row.issuedAt || row.completedAt), score: scoreOf(row),
      certificateId: row.certificateId || null, verifyUrl: row.certificateUrl || null, expiresAt: row.expiresAt || null, revoked: Boolean(row.revoked),
      credentialId: credential?.id || null, credentialSha256: credential?.json ? sha256(canonicalJson(credential.json)) : null,
    }
  })
  const doneIds = new Set(completed.map((row) => row.userId))
  const byId = new Map(rows.map((row) => [row.userId, row]))
  const notCompleted = members.filter((m) => !doneIds.has(m.userId)).map((m) => {
    const row = byId.get(m.userId)
    const earlier = row && done(row) && !inPeriod(row)
    return {
      userId: m.userId, name: row?.name || m.name || 'A member',
      status: earlier ? 'completed_outside_period' : row?.status || 'not_started',
      ...(earlier && { completedAt: iso(row.issuedAt || row.completedAt) }),
      dueAt: row?.dueAt || null, overdue: Boolean(row?.overdue), assigned: Boolean(row?.assigned),
    }
  })
  return {
    format: 'slatebox.training-evidence', version: 1, kind: 'training',
    team: { id: team.id, name: team.name || '' },
    course: { projectId: drive._id, title: drive.course.title, version: drive.course.version || 0, library: libraryOf(drive) },
    period: { from: iso(period.from), to: iso(period.to) },
    summary: { members: members.length + completed.filter((row) => !members.some((m) => m.userId === row.userId)).length, completed: completed.length, notCompleted: notCompleted.length },
    completed: completed.sort((a, b) => a.name.localeCompare(b.name)),
    notCompleted: notCompleted.sort((a, b) => a.name.localeCompare(b.name)),
    suggestedControls: TRAINING_CONTROLS.map((c) => ({ ...c })),
    signedBy, signedAt: iso(at), note: EVIDENCE_NOTE,
  }
}

export const libraryOf = (drive) => {
  const itemId = String(drive?.libraryCourse?.itemId || '')
  return SECURITY_COURSES.find((slug) => itemId.endsWith(slug)) || null
}

/**
 * The after-action record of one closed exercise run (server/learn/sessions.mjs). names: { [userId]: name };
 * findings: [text]; actions: [{ text, owner, dueAt? }]; summary: the facilitator's words.
 */
export function exerciseRecord({ team, drive, step, session, names, findings = [], actions = [], summary = '', signedBy, at }) {
  const start = session.startedAt || session.opensAt
  const end = session.closedAt
  const decisions = session.decisions || {}
  const people = Object.entries(session.participants || {}).filter(([, p]) => p.joinedAt).map(([userId, p]) => ({
    name: p.guest ? 'Guest' : names[userId] || 'A member', ...(p.guest ? {} : { userId }), role: session.roles?.[userId] || null,
    guest: Boolean(p.guest), credited: p.credited === true, contributions: { ideas: p.contributions?.ideas || 0, votes: p.contributions?.votes || 0, moves: p.contributions?.moves || 0 },
  }))
  return {
    format: 'slatebox.exercise-evidence', version: 1, kind: 'exercise',
    team: team ? { id: team.id, name: team.name || '' } : null,
    course: { projectId: drive._id, title: drive.course?.title || '', library: libraryOf(drive) },
    exercise: {
      stepId: step.stepId, sessionId: session._id, title: session.title || step.title || 'Exercise', format: session.format, mode: session.mode,
      scenario: words(session.prompt || step.goal || step.title || session.title, 2000),
    },
    startedAt: iso(start), endedAt: iso(end), durationMinutes: start && end ? Math.max(0, Math.round((new Date(end) - new Date(start)) / 60000)) : null,
    facilitator: { userId: session.facilitatorId, name: names[session.facilitatorId] || 'The facilitator' },
    participants: people.sort((a, b) => a.name.localeCompare(b.name)),
    injects: (session.injects || []).filter((inject) => inject.revealedAt).map((inject, i) => ({ n: i + 1, text: inject.text, revealedAt: iso(inject.revealedAt), decisions: decisions[inject.id] || [] })),
    ...(decisions.round && { decisions: decisions.round }),
    findings: findings.map((text) => words(text)).filter(Boolean).slice(0, LIMITS.findings),
    actionItems: actions.map((a) => ({ text: words(a?.text), owner: words(a?.owner, 120), dueAt: a?.dueAt ? day(a.dueAt) : null })).filter((a) => a.text).slice(0, LIMITS.actions),
    summary: words(summary, 2000),
    suggestedControls: EXERCISE_CONTROLS.map((c) => ({ ...c })),
    signedBy, signedAt: iso(at), note: EVIDENCE_NOTE,
  }
}

/** The record frozen: its canonical JSON and that JSON's SHA-256. */
export function seal(record) {
  const json = canonicalJson(record)
  return { json, contentHash: sha256(json) }
}

// ------------------------------------------------------------------ files

const csvCell = (value) => {
  const text = value === null || value === undefined ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
export const csv = (header, rows) => [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n'

export function recordCsvFiles(record) {
  if (record.kind === 'training') {
    return {
      'completions.csv': csv(['name', 'completed_at', 'score', 'certificate_id', 'verify_url', 'expires_at', 'revoked', 'credential_id'],
        record.completed.map((r) => [r.name, r.completedAt, r.score, r.certificateId, r.verifyUrl, r.expiresAt, r.revoked, r.credentialId])),
      'not-completed.csv': csv(['name', 'status', 'due_at', 'overdue', 'completed_at'], record.notCompleted.map((r) => [r.name, r.status, r.dueAt, r.overdue, r.completedAt || ''])),
    }
  }
  return {
    'participants.csv': csv(['name', 'role', 'guest', 'credited', 'ideas', 'votes', 'cards_moved'], record.participants.map((p) => [p.name, p.role, p.guest, p.credited, p.contributions.ideas, p.contributions.votes, p.contributions.moves])),
    'action-items.csv': csv(['action', 'owner', 'due'], record.actionItems.map((a) => [a.text, a.owner, a.dueAt])),
  }
}

/** The PDF report of a sealed record. */
export async function recordPdf(record, contentHash) {
  const pdf = await PDFDocument.create()
  const at = new Date(record.signedAt)
  const training = record.kind === 'training'
  const title = training ? `Training evidence: ${record.course.title}` : `After-action report: ${record.exercise.title}`
  pdf.setTitle(pdfSafe(title))
  pdf.setSubject(training ? 'Course completion evidence from Slatebox' : 'Exercise after-action report from Slatebox')
  pdf.setProducer('Slatebox')
  pdf.setCreator('Slatebox')
  pdf.setCreationDate(at)
  pdf.setModificationDate(at)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const mono = await pdf.embedFont(StandardFonts.Courier)
  const margin = 54
  let page = pdf.addPage([612, 792])
  let y = 792 - margin
  const ink = rgb(0.12, 0.16, 0.2)
  const quiet = rgb(0.35, 0.4, 0.45)
  const wrap = (text, f, size, width) => {
    const out = []
    for (const para of pdfSafe(text).split('\n')) {
      let line = ''
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word
        if (f.widthOfTextAtSize(next, size) <= width) line = next
        else {
          if (line) out.push(line)
          line = word
          while (f.widthOfTextAtSize(line, size) > width && line.length > 1) {
            let cut = line.length - 1
            while (cut > 1 && f.widthOfTextAtSize(line.slice(0, cut), size) > width) cut -= 1
            out.push(line.slice(0, cut))
            line = line.slice(cut)
          }
        }
      }
      out.push(line)
    }
    return out
  }
  const write = (text, { size = 10.5, f = font, color = ink, gap = 3.5, indent = 0 } = {}) => {
    for (const line of wrap(text, f, size, 612 - margin * 2 - indent)) {
      if (y < margin + size) {
        page = pdf.addPage([612, 792])
        y = 792 - margin
      }
      page.drawText(line, { x: margin + indent, y: y - size, size, font: f, color })
      y -= size + gap
    }
  }
  const heading = (text) => { y -= 6; write(text, { size: 12.5, f: bold, gap: 5 }) }
  const field = (label, value, f = font) => {
    write(label, { size: 8.5, f: bold, color: quiet, gap: 2 })
    write(value || '-', { f })
    y -= 4
  }
  write(training ? 'Training evidence' : 'Exercise after-action report', { size: 19, f: bold, gap: 8 })
  write(training ? record.course.title : record.exercise.title, { size: 13.5, gap: 12 })
  if (record.team) field('Team', record.team.name || record.team.id)
  if (training) {
    field('Course', `${record.course.title} (version ${record.course.version})`)
    field('Period', `${day(record.period.from)} to ${day(record.period.to)}`)
    field('Summary', `${record.summary.completed} completed in this period; ${record.summary.notCompleted} not yet.`)
    heading(`Completed (${record.completed.length})`)
    if (!record.completed.length) write('Nobody completed this course in the period.', { color: quiet })
    for (const r of record.completed) {
      write(`${r.name}: ${day(r.completedAt)}${r.score !== null ? `, score ${r.score}%` : ''}${r.expiresAt ? `, valid until ${day(r.expiresAt)}` : ''}${r.revoked ? ' (revoked)' : ''}`, { f: bold, size: 10 })
      if (r.certificateId) write(`Certificate ${r.certificateId}${r.verifyUrl ? `  ${r.verifyUrl}` : ''}`, { size: 8.5, color: quiet, indent: 12 })
    }
    heading(`Not completed in this period (${record.notCompleted.length})`)
    if (!record.notCompleted.length) write('Everyone completed it.', { color: quiet })
    for (const r of record.notCompleted) {
      const said = { completed_outside_period: `completed ${day(r.completedAt)}, outside this period`, not_started: 'not started', in_progress: 'in progress', lapsed: 'certificate lapsed', complete: 'complete', certified: 'certified' }[r.status] || r.status
      write(`${r.name}: ${said}${r.dueAt ? `, due ${day(r.dueAt)}${r.overdue ? ' (overdue)' : ''}` : ''}`, { size: 10 })
    }
  } else {
    field('Scenario', record.exercise.scenario)
    field('Date (UTC)', `${record.startedAt ? record.startedAt.replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : '-'}${record.durationMinutes !== null ? `, ${record.durationMinutes} minutes` : ''}`)
    field('How it ran', record.exercise.mode === 'async' ? 'In people\'s own time (async)' : 'Live')
    field('Facilitator', record.facilitator.name)
    heading(`Participants (${record.participants.length})`)
    for (const p of record.participants) write(`${p.name}${p.role ? ` (${p.role})` : ''}: ${p.credited ? 'credited' : 'no credit'}; ${p.contributions.ideas} ideas, ${p.contributions.votes} dots, ${p.contributions.moves} cards moved`, { size: 10 })
    heading('Injects and decisions')
    if (!record.injects.length && !record.decisions) write('No injects were revealed.', { color: quiet })
    for (const inject of record.injects) {
      write(`Inject ${inject.n}: ${inject.text}`, { f: bold, size: 10 })
      if (!inject.decisions.length) write('No vote was taken.', { size: 9.5, color: quiet, indent: 12 })
      for (const d of inject.decisions) write(`${d.text} (${d.dots} ${d.dots === 1 ? 'dot' : 'dots'})`, { size: 9.5, indent: 12 })
    }
    for (const d of record.decisions || []) write(`${d.text} (${d.dots} ${d.dots === 1 ? 'dot' : 'dots'})`, { size: 9.5, indent: 12 })
    heading('Findings and gaps')
    if (!record.findings.length) write('None recorded.', { color: quiet })
    for (const f of record.findings) write(`- ${f}`, { size: 10 })
    heading('Action items')
    if (!record.actionItems.length) write('None recorded.', { color: quiet })
    for (const a of record.actionItems) write(`- ${a.text} (owner: ${a.owner || 'unassigned'}${a.dueAt ? `, due ${a.dueAt}` : ''})`, { size: 10 })
    if (record.summary) field('Summary', record.summary)
  }
  heading('Suggested controls')
  write(record.suggestedControls.map((c) => `${c.framework} ${c.code}: ${c.label}`).join('\n'), { size: 9.5 })
  write('Suggestions only: the admin picks the control each file goes to in their compliance tool.', { size: 8.5, color: quiet })
  heading('Sign-off')
  field(training ? 'Generated and signed by' : 'Signed off by', `${record.signedBy.name}${record.signedBy.role ? ` (${record.signedBy.role})` : ''}, ${record.signedAt.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')}`)
  field('SHA-256 of record.json', contentHash, mono)
  write(`The evidence ZIP holds record.json, this report's data as canonical JSON: shasum -a 256 record.json gives the hash above.${training ? ' Each certificate\'s address checks it, and its signed Open Badges 3.0 credential is in the ZIP.' : ''}`, { size: 8.5, color: quiet })
  write(EVIDENCE_NOTE, { size: 8.5, color: quiet })
  return Buffer.from(await pdf.save({ useObjectStreams: false }))
}

// ------------------------------------------------------------------ the service

/**
 * deps:
 *   teamPerson(userId, orgId) → { isAdmin } | null       teamName(orgId) → string
 *   teamCourses(orgId) → [drive]                          members(orgId) → [{ _id }]
 *   rowsFor(drive, course) → { rows }                     userName(userId) → string
 *   certificates: { store: { byId } }                     credentialJson(credentialId) → the signed credential | null
 *   rules(orgId) → { rules } | null                       the team's course rules (assigned courses)
 *   drive(projectId) → drive | null                       roleFor(userId, projectId) → role | null
 *   closedRun(projectId, stepId, sessionId?) → session | null
 *   reports: { insert(doc), get(id), forOrg(orgId), forUser(userId) }
 *   schedules: { forOrg(orgId), put(doc), remove(id), due(now), all() }
 *   evidence() → the compliance tools service (enterprise/server/evidence/service.mjs) | null
 *   zip(entries, { at }) → Buffer, now(), newId()
 */
export function createTrainingEvidence(deps) {
  const now = () => (deps.now ? deps.now() : Date.now())
  const newId = deps.newId || (() => randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 20).padEnd(20, 'x'))
  const person = (principal) => {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') throw fail(403, 'forbidden', 'Sign in as a team admin to do this.')
  }
  async function admin(principal, orgId) {
    person(principal)
    if (!ID.test(String(orgId || ''))) throw fail(404, 'not_found', 'There is no such team.')
    const p = await deps.teamPerson(principal.userId, orgId)
    if (!p) throw fail(404, 'not_found', 'There is no such team.')
    if (!p.isAdmin) throw fail(403, 'forbidden', 'Only your team\'s owner or admins can do this.')
    return p
  }
  // The team a request is for: the one named, or the caller's only team where they are an admin.
  async function teamOf(principal, orgId) {
    if (orgId) return orgId
    const mine = deps.adminTeams ? await deps.adminTeams(principal.userId) : []
    if (mine.length === 1) return mine[0]
    if (!mine.length) throw fail(403, 'not_team_admin', 'Training evidence is for a team\'s owner or admins. You are not an admin of a team.')
    throw fail(400, 'pick_team', 'You are an admin of more than one team. Say which (orgId).', { teams: mine })
  }
  async function signer(principal, role) {
    return { userId: principal.userId, name: (await deps.userName(principal.userId)) || 'A team admin', role }
  }
  async function securityCourses(orgId) {
    const drives = await deps.teamCourses(orgId)
    const assigned = new Set(((await deps.rules?.(orgId))?.rules || []).map((rule) => rule.projectId))
    return drives.filter((drive) => libraryOf(drive) || assigned.has(drive._id))
  }

  async function keep(kind, fields, record) {
    const { json, contentHash } = seal(record)
    const doc = { _id: `${kind === 'training' ? 'trn' : 'aar'}_${newId()}`, kind, ...fields, json, contentHash, signedBy: record.signedBy, signedAt: new Date(record.signedAt), title: kind === 'training' ? record.course.title : record.exercise.title }
    await deps.reports.insert(doc)
    return doc
  }
  const view = (doc) => {
    const record = JSON.parse(doc.json)
    return {
      reportId: doc._id, kind: doc.kind, title: doc.title, orgId: doc.orgId || null, projectId: doc.projectId, contentHash: doc.contentHash,
      signedBy: doc.signedBy?.name || '', signedAt: iso(doc.signedAt), suggestedControls: record.suggestedControls,
      summary: doc.kind === 'training'
        ? { completed: record.summary.completed, notCompleted: record.summary.notCompleted, from: record.period.from, to: record.period.to }
        : { participants: record.participants.length, credited: record.participants.filter((p) => p.credited).length, injects: record.injects.length, findings: record.findings.length, actionItems: record.actionItems.length },
    }
  }
  // Who may read a report's files: its signer, and the owner or admins of its team.
  async function mayRead(principal, doc) {
    if (!principal?.userId || principal.kind === 'guest') return false
    if (doc.signedBy?.userId === principal.userId) return true
    if (!doc.orgId) return false
    return Boolean((await deps.teamPerson(principal.userId, doc.orgId))?.isAdmin)
  }
  async function readable(principal, reportId) {
    if (!REPORT_ID.test(String(reportId || ''))) throw fail(404, 'not_found', 'There is no such report, or you cannot see it.')
    const doc = await deps.reports.get(reportId)
    if (!doc || !(await mayRead(principal, doc))) throw fail(404, 'not_found', 'There is no such report, or you cannot see it.')
    return doc
  }

  async function files(doc) {
    const record = JSON.parse(doc.json)
    const pdf = await recordPdf(record, doc.contentHash)
    const slug = String(doc.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'report'
    const base = `${doc.kind === 'training' ? 'training-evidence' : 'after-action'}-${slug}-${day(doc.signedAt)}`
    return { record, pdf, base }
  }

  /** The training report: a team course over a period, generated and signed by a team admin. */
  async function training(principal, input = {}) {
    person(principal)
    const orgId = await teamOf(principal, input.orgId)
    await admin(principal, orgId)
    const at = now()
    const to = input.to ? new Date(input.to) : new Date(at)
    const from = input.from ? new Date(input.from) : new Date(to.getTime() - 365 * DAY)
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) throw fail(400, 'invalid_request', 'The period runs from an earlier date to a later one.')
    if (to - from > LIMITS.periodDays * DAY) throw fail(400, 'invalid_request', 'A period is at most two years.')
    const drives = await deps.teamCourses(orgId)
    let drive = input.projectId ? drives.find((d) => d._id === input.projectId) : null
    if (input.projectId && !drive) throw fail(400, 'not_a_team_course', 'That project is not one of your team\'s courses.')
    if (!drive) {
      const security = await securityCourses(orgId)
      if (!security.length) throw fail(404, 'no_security_course', 'Your team has no security course yet. Add one from the library (Security awareness, Incident response, Ransomware tabletop and others) to a team project, then try again.')
      if (security.length > 1) throw fail(400, 'pick_course', 'Your team has more than one security course. Say which (projectId).', { courses: security.map((d) => ({ projectId: d._id, title: d.course.title })) })
      drive = security[0]
    }
    const { rows } = await deps.rowsFor(drive, drive.course)
    const members = []
    for (const m of (await deps.members(orgId)).slice(0, LIMITS.people)) {
      if (m._id === drive.ownerId) continue
      members.push({ userId: m._id, name: (await deps.userName(m._id)) || 'A member' })
    }
    const credentials = {}
    for (const row of rows) {
      if (!row.certificateId) continue
      const cert = await deps.certificates.store.byId(row.certificateId)
      const id = cert?.credential?.id
      const json = id && deps.credentialJson ? await deps.credentialJson(id) : null
      if (json) credentials[row.certificateId] = { id, json }
    }
    const record = trainingRecord({ team: { id: orgId, name: (await deps.teamName?.(orgId)) || '' }, drive, period: { from, to }, rows, members, credentials, signedBy: await signer(principal, 'team admin'), at })
    const doc = await keep('training', { orgId, projectId: drive._id, credentials: Object.values(credentials).map((c) => ({ id: c.id, json: canonicalJson(c.json) })) }, record)
    return { report: view(doc) }
  }

  /** The after-action report of an exercise's last closed run, signed off by its facilitator or a team admin. */
  async function exercise(principal, input = {}) {
    person(principal)
    const drive = ID.test(String(input.projectId || '')) ? await deps.drive(input.projectId) : null
    if (!drive?.course) throw fail(404, 'not_found', 'There is no such course, or you cannot see it.')
    const step = (drive.course.path || []).find((s) => s.stepId === input.stepId)
    if (!step || step.kind !== 'exercise') throw fail(400, 'not_an_exercise', 'That step is not a group exercise.')
    const session = await deps.closedRun(drive._id, step.stepId, input.sessionId || null)
    if (!session) throw fail(409, 'not_closed', 'End the exercise first: an after-action report is made from a run that has ended.')
    const isAdmin = drive.orgId ? Boolean((await deps.teamPerson(principal.userId, drive.orgId))?.isAdmin) : false
    if (session.facilitatorId !== principal.userId && !isAdmin) {
      if (!(await deps.roleFor?.(principal.userId, drive._id))) throw fail(404, 'not_found', 'There is no such course, or you cannot see it.')
      throw fail(403, 'facilitator_only', 'Only the exercise\'s facilitator or a team admin signs off its after-action report.')
    }
    const findings = Array.isArray(input.findings) ? input.findings : []
    const actions = Array.isArray(input.actions) ? input.actions : []
    if (findings.length > LIMITS.findings || actions.length > LIMITS.actions) throw fail(400, 'invalid_request', `At most ${LIMITS.findings} findings and ${LIMITS.actions} action items.`)
    const names = {}
    for (const userId of [session.facilitatorId, ...Object.keys(session.participants || {})]) if (userId && !names[userId]) names[userId] = (await deps.userName(userId)) || ''
    const team = drive.orgId ? { id: drive.orgId, name: (await deps.teamName?.(drive.orgId)) || '' } : null
    const record = exerciseRecord({ team, drive, step, session, names, findings, actions, summary: input.summary || '', signedBy: await signer(principal, session.facilitatorId === principal.userId ? 'facilitator' : 'team admin'), at: now() })
    const doc = await keep('exercise', { orgId: drive.orgId || null, projectId: drive._id, stepId: step.stepId, sessionId: session._id }, record)
    const sent = await afterExercise(doc).catch(() => [])
    return { report: view(doc), ...(sent.length && { sent }) }
  }

  /** The reports a person may read: their team's (as an admin), and those they signed. */
  async function list(principal, input = {}) {
    person(principal)
    let docs
    if (input.orgId) {
      await admin(principal, input.orgId)
      docs = await deps.reports.forOrg(input.orgId)
    } else docs = await deps.reports.forUser(principal.userId)
    const out = []
    for (const doc of docs || []) if ((!input.kind || doc.kind === input.kind) && (await mayRead(principal, doc))) out.push(view(doc))
    const reports = out.sort((a, b) => (a.signedAt < b.signedAt ? 1 : -1)).slice(0, 50)
    if (!input.orgId) return { reports }
    // the team's exercise steps, to sign off an after-action report from
    const exercises = []
    for (const drive of await deps.teamCourses(input.orgId)) {
      for (const step of drive.course?.path || []) if (step.kind === 'exercise') exercises.push({ projectId: drive._id, stepId: step.stepId, title: `${drive.course.title}: ${step.title || step.stepId}` })
    }
    return { reports, exercises: exercises.slice(0, 100) }
  }

  /** A report as a bundle for Send to compliance tool (addEvidenceSource): its PDF or ZIP. null when not one of ours. */
  async function evidenceFor(principal, id, { accept = [] } = {}) {
    if (!REPORT_ID.test(String(id || ''))) return null
    const doc = await deps.reports.get(id)
    if (!doc || !(await mayRead(principal, doc))) return null
    const wanted = accept.find((type) => type === 'application/pdf' || type === 'application/zip')
    if (!wanted) return null
    const { record, pdf, base } = await files(doc)
    const description = doc.kind === 'training'
      ? `Training evidence for "${record.course.title}", ${day(record.period.from)} to ${day(record.period.to)}: ${record.summary.completed} completed, ${record.summary.notCompleted} not yet. Signed by ${record.signedBy.name}. SHA-256 ${doc.contentHash}.`
      : `After-action report for "${record.exercise.title}" on ${day(record.startedAt)}: ${record.participants.length} took part, ${record.findings.length} findings, ${record.actionItems.length} action items. Signed off by ${record.signedBy.name}. SHA-256 ${doc.contentHash}.`
    if (wanted === 'application/pdf') return { fileName: `${base}.pdf`, mimeType: wanted, bytes: pdf, description, effectiveAt: iso(doc.signedAt) }
    const entries = [{ name: 'report.pdf', data: pdf }, { name: 'record.json', data: doc.json }]
    for (const [name, text] of Object.entries(recordCsvFiles(record))) entries.push({ name, data: text })
    for (const c of doc.credentials || []) entries.push({ name: `credentials/${String(c.id).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)}.json`, data: c.json })
    return { fileName: `${base}.zip`, mimeType: wanted, bytes: deps.zip(entries, { at: new Date(doc.signedAt) }), description, effectiveAt: iso(doc.signedAt) }
  }

  /** The suggested controls for a report, and the places in a connected tool that name them (where it lists them). */
  async function controls(principal, input = {}) {
    const doc = await readable(principal, input.reportId)
    const out = { reportId: doc._id, kind: doc.kind, suggestedControls: controlsFor(doc.kind).map((c) => ({ ...c })), targets: [], list: false }
    if (input.destination && deps.evidence?.()) {
      const found = await deps.evidence().targets(principal, { destination: input.destination })
      out.list = Boolean(found?.list)
      out.targets = suggestTargets(doc.kind, found?.targets || [])
    }
    return out
  }

  /**
   * Send a report through Send to compliance tool. target: where it goes in the tool; with none, the first place the
   * tool lists that names a suggested control (the admin changes it by naming another).
   */
  async function send(principal, input = {}) {
    const doc = await readable(principal, input.reportId)
    const svc = deps.evidence?.()
    if (!svc) throw fail(503, 'unavailable', 'Compliance tools are not available on this server.')
    let target = words(input.target, 500)
    let suggested = null
    if (!target) {
      const found = await svc.targets(principal, { destination: input.destination })
      suggested = suggestTargets(doc.kind, found?.targets || [])[0] || null
      if (!suggested) throw fail(400, 'pick_control', `Say where it goes in the tool: a control's id or its link (suggested: ${controlsFor(doc.kind).map((c) => c.code).join(', ')}).`, { suggestedControls: controlsFor(doc.kind).map((c) => c.code) })
      target = suggested.id
    }
    const out = await svc.send(principal, { destination: input.destination, attestationId: doc._id, target, ...(input.format && { format: input.format }) })
    return { ...out, reportId: doc._id, ...(suggested && { suggested }) }
  }

  // ---- recurring sends: on the team-learning hourly sweep (meteor.js)

  async function getSchedules(principal, input = {}) {
    const orgId = await teamOf(principal, input.orgId)
    await admin(principal, orgId)
    return { orgId, schedules: ((await deps.schedules.forOrg(orgId)) || []).map(scheduleView) }
  }
  const scheduleView = (s) => ({ scheduleId: s._id, kind: s.kind, projectId: s.projectId, stepId: s.stepId || null, destination: s.destination, target: s.target, format: s.format || 'pdf', every: s.kind === 'training' ? 'year' : 'exercise', nextAt: iso(s.nextAt), lastSentAt: iso(s.lastSentAt), lastError: s.lastError || null, by: s.by })

  async function setSchedule(principal, input = {}) {
    const orgId = await teamOf(principal, input.orgId)
    await admin(principal, orgId)
    if (input.remove) {
      const kept = (await deps.schedules.forOrg(orgId)).find((s) => s._id === input.remove)
      if (!kept) throw fail(404, 'not_found', 'There is no such recurring send.')
      await deps.schedules.remove(kept._id)
      return { orgId, removed: true, schedules: ((await deps.schedules.forOrg(orgId)) || []).map(scheduleView) }
    }
    if (!['training', 'exercise'].includes(input.kind)) throw fail(400, 'invalid_request', 'kind is training (each year) or exercise (after each exercise\'s report is signed off).')
    const drives = await deps.teamCourses(orgId)
    const drive = drives.find((d) => d._id === input.projectId)
    if (!drive) throw fail(400, 'not_a_team_course', 'That project is not one of your team\'s courses.')
    if (input.kind === 'exercise' && !(drive.course.path || []).some((s) => s.stepId === input.stepId && s.kind === 'exercise')) throw fail(400, 'not_an_exercise', 'Name the course\'s exercise step (stepId).')
    const target = words(input.target, 500)
    if (!target) throw fail(400, 'invalid_request', 'Say where it goes in the tool: a control\'s id or its link.')
    const svc = deps.evidence?.()
    if (!svc) throw fail(503, 'unavailable', 'Compliance tools are not available on this server.')
    const tools = (await svc.list(principal))?.destinations || []
    const tool = tools.find((d) => d.id === input.destination)
    if (!tool) throw fail(404, 'no_destination', 'That compliance tool is not available here.')
    if (!tool.connected) throw fail(409, 'not_connected', `Connect ${tool.name} first (Integrations › Compliance tools).`)
    const existing = (await deps.schedules.forOrg(orgId)) || []
    if (existing.length >= LIMITS.schedules) throw fail(400, 'invalid_request', `A team keeps at most ${LIMITS.schedules} recurring sends.`)
    const at = now()
    const doc = {
      _id: `evs_${newId()}`, orgId, kind: input.kind, projectId: drive._id, ...(input.kind === 'exercise' && { stepId: input.stepId }), destination: tool.id, target,
      format: input.format === 'zip' ? 'zip' : 'pdf', by: principal.userId, createdAt: new Date(at),
      ...(input.kind === 'training' && { nextAt: input.firstAt ? new Date(input.firstAt) : new Date(at) }),
    }
    await deps.schedules.put(doc)
    return { orgId, schedule: scheduleView(doc), schedules: ((await deps.schedules.forOrg(orgId)) || []).map(scheduleView) }
  }

  // Each send is made as the admin who set it up (their own connection to the tool), and only while they still are one.
  async function sendFor(s, reportId) {
    const as = { kind: 'person', userId: s.by }
    try {
      if (!(await deps.teamPerson(s.by, s.orgId))?.isAdmin) throw fail(403, 'forbidden', 'The admin who set this up is no longer an admin of the team.')
      const out = await deps.evidence().send(as, { destination: s.destination, attestationId: reportId, target: s.target, format: s.format || 'pdf' })
      await deps.schedules.put({ ...s, lastSentAt: new Date(now()), lastReportId: reportId, lastError: null })
      return { scheduleId: s._id, sent: true, destination: out.destinationName || s.destination }
    } catch (error) {
      await deps.schedules.put({ ...s, lastError: { code: error?.code || 'failed', message: String(error?.message || 'The send failed.').slice(0, 200), at: new Date(now()) } })
      return { scheduleId: s._id, sent: false, code: error?.code || 'failed' }
    }
  }

  async function afterExercise(doc) {
    if (!doc.orgId || !deps.evidence?.()) return []
    const out = []
    for (const s of (await deps.schedules.forOrg(doc.orgId)) || []) {
      if (s.kind === 'exercise' && s.projectId === doc.projectId && s.stepId === doc.stepId) out.push(await sendFor(s, doc._id))
    }
    return out
  }

  /** Training sends that are due: a fresh report for the year to now, sent; the next one a year on. */
  async function sweep() {
    const out = []
    if (!deps.evidence?.()) return out
    for (const s of (await deps.schedules.due(new Date(now()))) || []) {
      if (s.kind !== 'training') continue
      const next = new Date(new Date(s.nextAt).getTime() + 365 * DAY)
      try {
        const made = await training({ kind: 'person', userId: s.by }, { orgId: s.orgId, projectId: s.projectId, from: new Date(now() - 365 * DAY), to: new Date(now()) })
        out.push(await sendFor({ ...s, nextAt: next }, made.report.reportId))
      } catch (error) {
        await deps.schedules.put({ ...s, nextAt: next, lastError: { code: error?.code || 'failed', message: String(error?.message || '').slice(0, 200), at: new Date(now()) } })
        out.push({ scheduleId: s._id, sent: false, code: error?.code || 'failed' })
      }
    }
    return out
  }

  /** learn.evidence.file: the report's PDF or ZIP, base64. */
  async function file(principal, input = {}) {
    const doc = await readable(principal, input.reportId)
    const bundle = await evidenceFor(principal, doc._id, { accept: [input.format === 'zip' ? 'application/zip' : 'application/pdf'] })
    return { fileName: bundle.fileName, mimeType: bundle.mimeType, base64: Buffer.from(bundle.bytes).toString('base64'), contentHash: doc.contentHash }
  }

  return { training, exercise, list, evidenceFor, controls, send, file, getSchedules, setSchedule, sweep }
}
