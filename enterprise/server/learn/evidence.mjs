// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Training and exercise evidence: what a team's security training and its tabletop exercises leave for an auditor, sent
// through the same Send to compliance tool path as a signed-off diagram (enterprise/server/evidence). Free on Slatebox
// Cloud and on every self-hosted install, as the rest of that path is.
//   training   a team course and a period: who completed it (when, score, certificate id, its /verify address, the
//              signed Open Badges 3.0 credential) and who has not yet. Generated, and signed, by a team admin (madeBy
//              says when their agent or a recurring send made it). Each person's standing is read from all their
//              certificates for the course, so a past period stays right after a renewal; a revoked one never counts.
//   exercise   an after-action report of a group exercise run (a tabletop, live or in people's own time): the scenario,
//              date and duration, the facilitator, who took part and who earned credit, what each inject's vote chose,
//              the findings and the action items with owners. Signed off once per run by the facilitator or a team
//              admin who still has access to the course.
// Each report is frozen when signed: record.json is its canonical JSON, and contentHash is that file's SHA-256, so an
// auditor checks it with `shasum -a 256 record.json`. That hash is also in the team's hash-chained activity log
// (learn.evidence_made and export.training_evidence carry it), so a report changed in the database no longer matches
// the log. It goes out as a PDF report or a ZIP (the PDF, record.json, CSV
// files and, for training, each signed credential), through addEvidenceSource (web/app/server/evidence/bundles.mjs):
// any connected tool (Drata, Sprinto, Vanta, …) takes it as it takes a signed-off version, with suggested controls the
// admin can change. Slatebox gives evidence, never an attestation: every report says so.
// Pure: stores and services come in as deps (meteor.js gives the real ones; the tests fakes).
import { createHash, randomBytes } from 'node:crypto'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { canonicalJson } from '/server/attestations/canonical.mjs'
import { needsLetters, paperLetters, pdfSafe, within } from '/server/common/paper-letters.mjs'
import { csvOf } from '/imports/api/common/csv.mjs'
import { TOKEN_NOT_THIS_TEAM, actsForTeam } from '/server/teams/named-team.mjs'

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
// A training report made again for the same course, by the same person, with the default period, within this long is
// the same report (a second press or a retried send never freezes another copy of the roster).
export const REUSE_MS = 10 * 60 * 1000
const DAY = 86_400_000
const YEAR = 365 * DAY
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
const iso = (value) => {
  const at = value ? new Date(value) : null
  return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null
}
const day = (value) => iso(value)?.slice(0, 10) || ''
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
// A name with a letter no font here can draw (it shows as an empty box): the account id goes beside it, so the person is
// still known. So for a name of more than NAME_MOST letters, which is cut. record.json and the CSV files keep the name as it is.
// draws: whether the paper's fonts hold a text (paper-letters.mjs).
const NAME_MOST = 500
export const pdfName = (name, userId, draws = () => false) => {
  const whole = String(name ?? ''), kept = whole.slice(0, NAME_MOST), other = needsLetters(kept)
  const said = other ? kept.toWellFormed() : pdfSafe(kept)
  return (other ? kept !== whole || !draws(kept) : said !== whole) && userId ? `${said} (account ${userId})` : said
}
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
 * members: the team's members [{ userId, name }]; certs: { [userId]: [{ certificateId, issuedAt, expiresAt, revoked,
 * verifyUrl, score }] }, every certificate each person has for the course (without it, each row's newest one);
 * credentials: { [certificateId]: { id, json } } (the signed ones). A person completed it in the period when a
 * certificate that is not revoked was issued in it (or, for a course with no certificate, they finished it in it).
 */
export function trainingRecord({ team, drive, period, rows, members, certs = null, credentials = {}, signedBy, madeBy = { kind: 'person' }, at, truncated = false, membersTotal = null }) {
  const from = new Date(period.from).getTime()
  const to = new Date(period.to).getTime()
  const time = (value) => new Date(value).getTime()
  const inPeriod = (value) => time(value) >= from && time(value) <= to
  const byId = new Map(rows.map((row) => [row.userId, row]))
  const certsOf = (userId) => {
    const row = byId.get(userId)
    let own = certs ? certs[userId] || [] : []
    if (!certs && row?.certificateId) own = [{ certificateId: row.certificateId, issuedAt: row.issuedAt, expiresAt: row.expiresAt, revoked: row.revoked, verifyUrl: row.certificateUrl, score: null }]
    return own.filter((c) => c.issuedAt).sort((a, b) => time(b.issuedAt) - time(a.issuedAt))
  }
  // where one person stands in the period
  const standing = (userId) => {
    const row = byId.get(userId)
    const own = certsOf(userId)
    const valid = own.filter((c) => !c.revoked)
    const inside = valid.find((c) => inPeriod(c.issuedAt))
    if (inside) return { done: true, cert: inside, at: inside.issuedAt }
    const finished = row?.completedAt && ['complete', 'certified', 'lapsed'].includes(row.status)
    if (!own.length && finished && inPeriod(row.completedAt)) return { done: true, cert: null, at: row.completedAt }
    const revoked = own.find((c) => c.revoked && inPeriod(c.issuedAt))
    if (revoked) return { done: false, status: 'revoked', at: revoked.issuedAt }
    // the last one before the period, else the first after it
    const outside = valid.find((c) => time(c.issuedAt) < from) || valid.at(-1)
    if (outside) return { done: false, status: 'completed_outside_period', at: outside.issuedAt }
    if (!own.length && finished) return { done: false, status: 'completed_outside_period', at: row.completedAt }
    if (own.length) return { done: false, status: 'revoked', at: own[0].issuedAt }
    return { done: false, status: ['in_progress', 'invited'].includes(row?.status) ? row.status : 'not_started' }
  }
  const memberIds = new Set(members.map((m) => m.userId))
  const completed = []
  const notCompleted = []
  for (const userId of new Set([...rows.map((row) => row.userId), ...members.map((m) => m.userId)])) {
    const row = byId.get(userId)
    const member = members.find((m) => m.userId === userId)
    const name = row?.name || member?.name || 'A member'
    const s = standing(userId)
    if (s.done) {
      const credential = s.cert?.certificateId ? credentials[s.cert.certificateId] : null
      completed.push({
        userId, name, member: memberIds.has(userId), completedAt: iso(s.at),
        // A participation record stays ungraded even if the course later adds scored checks.
        score: s.cert?.ungraded ? null : Number.isFinite(s.cert?.score) ? s.cert.score : scoreOf(row || {}),
        certificateId: s.cert?.certificateId || null, verifyUrl: s.cert?.verifyUrl || null, expiresAt: iso(s.cert?.expiresAt) || null,
        credentialId: credential?.id || null, credentialSha256: credential?.json ? sha256(canonicalJson(credential.json)) : null,
      })
    } else if (memberIds.has(userId)) {
      notCompleted.push({
        userId, name, status: s.status, ...(s.at && { completedAt: iso(s.at) }),
        dueAt: row?.dueAt || null, overdue: Boolean(row?.overdue), assigned: Boolean(row?.assigned),
      })
    }
  }
  return {
    format: 'slatebox.training-evidence', version: 1, kind: 'training',
    team: { id: team.id, name: team.name || '' },
    course: { projectId: drive._id, title: drive.course.title, version: drive.course.version || 0, library: libraryOf(drive) },
    period: { from: iso(period.from), to: iso(period.to) },
    // members: the team's members in scope; nonMembersCompleted: people outside the team now (former members, or
    // people the course was shared with) who completed it in the period, listed under completed too
    summary: {
      members: members.length, completed: completed.length, notCompleted: notCompleted.length, nonMembersCompleted: completed.filter((row) => !row.member).length,
      ...(truncated && { truncated: true, membersTotal, listedAtMost: LIMITS.people }),
    },
    completed: completed.sort((a, b) => a.name.localeCompare(b.name)),
    notCompleted: notCompleted.sort((a, b) => a.name.localeCompare(b.name)),
    suggestedControls: TRAINING_CONTROLS.map((c) => ({ ...c })),
    signedBy, madeBy, signedAt: iso(at), note: EVIDENCE_NOTE,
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
  const injects = (session.injects || []).filter(i => i.revealedAt).map((inject, index) => {
    const decision = session.resolutions?.[inject.id]
    return {
      n: index + 1, text: inject.text, revealedAt: iso(inject.revealedAt), decisions: decisions[inject.id] || [],
      ...(decision && { resolution: { text: words(decision.text), recordedAt: iso(decision.at),
        recordedBy: { userId: decision.by, name: names[decision.by] || 'Facilitator', ...(decision.agent && { via: 'agent' }) } } }),
    }
  })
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
      ...(session.teamDrill && { rehearsal: {
        planned: session.injects.length,
        voted: injects.filter(i => i.decisions.length).length,
        recorded: injects.filter(i => i.resolution).length,
        completed: people.filter(p => p.credited).length >= 2 && injects.length === session.injects.length && injects.every(i => i.decisions.length),
      } }),
      scenario: words(session.prompt || step.goal || step.title || session.title, 2000),
    },
    startedAt: iso(start), endedAt: iso(end), durationMinutes: start && end ? Math.max(0, Math.round((new Date(end) - new Date(start)) / 60000)) : null,
    facilitator: { userId: session.facilitatorId, name: names[session.facilitatorId] || 'The facilitator' },
    participants: people.sort((a, b) => a.name.localeCompare(b.name)),
    injects,
    ...(decisions.round && { decisions: decisions.round }),
    findings: findings.map((text) => words(text)).filter(Boolean).slice(0, LIMITS.findings),
    actionItems: actions.map((a) => ({ text: words(a?.text), owner: words(a?.owner, 120), dueAt: iso(a?.dueAt) ? day(a.dueAt) : null })).filter((a) => a.text).slice(0, LIMITS.actions),
    summary: words(summary, 2000),
    suggestedControls: EXERCISE_CONTROLS.map((c) => ({ ...c })),
    signedBy, madeBy: { kind: 'person' }, signedAt: iso(at), note: EVIDENCE_NOTE,
  }
}

/** The record frozen: its canonical JSON and that JSON's SHA-256. */
export function seal(record) {
  const json = canonicalJson(record)
  return { json, contentHash: sha256(json) }
}

// ------------------------------------------------------------------ files

export const csv = (header, rows) => csvOf([header, ...rows], '\n')

export function recordCsvFiles(record) {
  if (record.kind === 'training') {
    return {
      'completions.csv': csv(['name', 'completed_at', 'score', 'certificate_id', 'verify_url', 'expires_at', 'team_member', 'credential_id'],
        record.completed.map((r) => [r.name, r.completedAt, r.score, r.certificateId, r.verifyUrl, r.expiresAt, r.member, r.credentialId])),
      'not-completed.csv': csv(['name', 'status', 'due_at', 'overdue', 'completed_at'], record.notCompleted.map((r) => [r.name, r.status, r.dueAt, r.overdue, r.completedAt || ''])),
    }
  }
  return {
    ...(record.exercise?.rehearsal && {
      'decisions.csv': csv(['update', 'revealed_at', 'scenario', 'votes', 'decision_and_reason', 'recorded_by', 'recorded_at', 'recorded_via'],
        record.injects.map(i => [i.n, i.revealedAt, i.text, i.decisions.map(d => d.dots + ' × ' + d.text).join(' | '),
          i.resolution?.text, i.resolution?.recordedBy.name, i.resolution?.recordedAt, i.resolution ? i.resolution.recordedBy.via || 'app' : ''])),
    }),
    'participants.csv': csv(['name', 'role', 'guest', 'credited', 'ideas', 'votes', 'cards_moved'], record.participants.map((p) => [p.name, p.role, p.guest, p.credited, p.contributions.ideas, p.contributions.votes, p.contributions.moves])),
    'action-items.csv': csv(['action', 'owner', 'due'], record.actionItems.map((a) => [a.text, a.owner, a.dueAt])),
  }
}

// (a report of thousands of names lets the server answer others in between)
const breath = () => new Promise((resolve) => { setImmediate(resolve) })

/** The PDF report of a sealed record. */
export async function recordPdf(record, contentHash) {
  const pdf = await PDFDocument.create()
  const letters = await paperLetters(pdf, record)
  const nameOf = (name, userId) => within(pdfName(name, userId, letters.draws))
  const at = new Date(record.signedAt)
  const training = record.kind === 'training'
  const title = training ? `Training evidence: ${record.course.title}` : `After-action report: ${record.exercise.title}`
  pdf.setTitle(letters.title(title))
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
  const run = record.exercise?.rehearsal
  const accent = run ? rgb(0.09, 0.31, 0.25) : ink
  const reserve = height => {
    if (y < margin + height && height <= 792 - margin * 2) {
      page = pdf.addPage([612, 792])
      y = 792 - margin
    }
  }
  // Wrap once with the same limits as the sign-off PDF. Keep a decision, its author
  // and the vote together. An unusually long group still flows across as many pages as needed.
  // ours: a line of the report's own that only begins with a name or a text somebody wrote.
  const group = rows => {
    const lines = rows.flatMap(([text, { size = 10.5, f = font, color = ink, gap = 3.5, indent = 0, ours = false } = {}]) =>
      letters.lines(text, { font: f, size, width: 612 - margin * 2 - indent, role: f === bold ? 'strong' : 'text', ours }).map(line => ({ line, size, f, color, gap, indent, above: line.above ?? 0, below: line.below ?? 0 })))
    if (run) reserve(lines.reduce((sum, line) => sum + line.above + line.size + line.gap + line.below, 0))
    for (const { line, size, f, color, gap, indent, above, below } of lines) {
      reserve(size + above)
      y -= above
      letters.put(page, line, { x: margin + indent, y: y - size, size, font: f, color })
      y -= size + gap + below
    }
  }
  const write = (text, options) => group([[text, options]])
  const heading = (text) => {
    if (run) reserve(62)
    y -= run ? 10 : 6
    write(text, { size: 12.5, f: bold, gap: 5, color: accent })
  }
  const field = (label, value, f = font, ours = false) => {
    write(label, { size: 8.5, f: bold, color: quiet, gap: 2 })
    write(value || '-', { f, ours })
    y -= 4
  }
  if (run) {
    write('Slatebox   /   Team tabletop   /   After-action report', { size: 10, f: bold, color: accent, gap: 9 })
    write(record.exercise.title, { f: bold, size: 19, gap: 12 })
  } else {
    write(training ? 'Training evidence' : 'Exercise after-action report', { size: 19, f: bold, gap: 8 })
    write(training ? record.course.title : record.exercise.title, { size: 13.5, gap: 12 })
  }
  if (record.team) field('Team', record.team.name || record.team.id)
  if (training) {
    field('Course', `${within(record.course.title)} (version ${record.course.version})`, font, true)
    field('Period', `${day(record.period.from)} to ${day(record.period.to)}`)
    field('Summary', `${record.summary.completed} completed in this period; ${record.summary.notCompleted} not yet.${record.summary.nonMembersCompleted ? ` ${record.summary.nonMembersCompleted} of those who completed it are not on the team now.` : ''}`)
    if (record.summary.truncated) field('Not everyone is listed', `The team has ${record.summary.membersTotal} members; this report lists at most ${record.summary.listedAtMost} people.`)
    heading(`Completed (${record.completed.length})`)
    if (!record.completed.length) write('Nobody completed this course in the period.', { color: quiet })
    for (const [i, r] of record.completed.entries()) {
      if (i % 100 === 99) await breath()
      write(`${nameOf(r.name, r.userId)}: ${day(r.completedAt)}${r.score !== null ? `, score ${r.score}%` : ''}${r.expiresAt ? `, valid until ${day(r.expiresAt)}` : ''}${r.member === false ? ' (not on the team now)' : ''}`, { f: bold, size: 10, ours: true })
      if (r.certificateId) write(`Certificate ${r.certificateId}${r.verifyUrl ? `  ${r.verifyUrl}` : ''}`, { size: 8.5, color: quiet, indent: 12 })
    }
    heading(`Not completed in this period (${record.notCompleted.length})`)
    if (!record.notCompleted.length) write('Everyone completed it.', { color: quiet })
    for (const [i, r] of record.notCompleted.entries()) {
      if (i % 100 === 99) await breath()
      const said = { completed_outside_period: r.completedAt ? `completed ${day(r.completedAt)}, outside this period` : 'completed outside this period', revoked: `certificate revoked${r.completedAt ? ` (issued ${day(r.completedAt)})` : ''}`, not_started: 'not started', in_progress: 'in progress', invited: 'invited' }[r.status] || r.status
      write(`${nameOf(r.name, r.userId)}: ${said}${r.dueAt ? `, due ${day(r.dueAt)}${r.overdue ? ' (overdue)' : ''}` : ''}`, { size: 10, ours: true })
    }
  } else {
    if (run) {
      field('Rehearsal', (run.completed ? 'Participation requirements met' : 'Incomplete') +
        ' · ' + run.voted + ' of ' + run.planned + ' updates voted on · ' + run.recorded + (run.recorded === 1 ? ' decision recorded' : ' decisions recorded'))
      write('Votes show preferences. The facilitator records the team’s decisions. Keep technical test results separately.', { size: 9.5, color: quiet, gap: 9 })
    }
    field('Scenario', record.exercise.scenario)
    const utc = date => date ? date.replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : '-'
    const date = utc(record.startedAt) + (record.durationMinutes !== null ? `, ${record.durationMinutes} minutes` : '')
    const facilitator = nameOf(record.facilitator.name, record.facilitator.userId)
    if (run) {
      field('Live session', date + ' · Facilitated by ' + facilitator)
      if (record.summary) field('Summary', record.summary)
    } else {
      field('Date (UTC)', date)
      field('How it ran', record.exercise.mode === 'async' ? 'In people\'s own time (async)' : 'Live')
      field('Facilitator', facilitator)
    }
    heading(`Participants (${record.participants.length})`)
    const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
    for (const p of record.participants) {
      const name = nameOf(p.name, p.userId) + (p.role ? ` (${p.role})` : '')
      const status = p.credited ? 'credited' : 'no credit'
      const { ideas, votes, moves } = p.contributions
      write(run
        ? [name, status, count(ideas, 'idea'), count(votes, 'vote')].join(' · ')
        : `${name}: ${status}; ${ideas} ideas, ${votes} dots, ${moves} cards moved`, { size: 10, ours: true })
    }
    if (run) write('Only direct responses count toward individual participation. Team vote totals can include votes cast by agents.', { size: 9, color: quiet })
    else heading('Injects and decisions')
    if (!record.injects.length && !record.decisions) write('No injects were revealed.', { color: quiet })
    for (const inject of record.injects) {
      if (run) {
        const entry = inject.resolution
        const sub = { size: 9, indent: 12, color: quiet }
        const rows = [
          ['Update ' + inject.n + ' of ' + run.planned + '   /   Revealed ' + utc(inject.revealedAt), { f: bold, size: 10, color: accent }],
          [inject.text.replace(/^(\d{2}:\d{2}) · /, 'Scenario time $1 · '), { size: 10.5, f: bold }],
          [entry ? 'Decision and reason · ' + entry.text : 'No facilitator decision recorded.', { size: 10, indent: 12 }],
        ]
        if (entry) rows.push(['Recorded by ' + nameOf(entry.recordedBy.name, entry.recordedBy.userId) +
          (entry.recordedBy.via === 'agent' ? ' via agent' : '') + ' · ' + utc(entry.recordedAt), sub])
        if (!inject.decisions.length) rows.push(['No vote was taken.', sub])
        for (const d of inject.decisions) rows.push([count(d.dots, 'vote') + ' · ' + d.text, sub])
        y -= 10
        group(rows)
        continue
      }
      write(`Inject ${inject.n}: ${inject.text}`, { f: bold, size: 10 })
      if (!inject.decisions.length) write('No vote was taken.', { size: 9.5, color: quiet, indent: 12 })
      for (const d of inject.decisions) write(`${within(d.text)} (${d.dots} ${d.dots === 1 ? 'dot' : 'dots'})`, { size: 9.5, indent: 12, ours: true })
    }
    for (const d of record.decisions || []) write(`${within(d.text)} (${d.dots} ${d.dots === 1 ? 'dot' : 'dots'})`, { size: 9.5, indent: 12, ours: true })
    heading('Findings and gaps')
    if (!record.findings.length) write('None recorded.', { color: quiet })
    for (const f of record.findings) write(`- ${f}`, { size: 10 })
    heading('Action items')
    if (!record.actionItems.length) write('None recorded.', { color: quiet })
    for (const a of record.actionItems) {
      if (run) group([
        [a.text, { size: 10, gap: 2 }],
        [[within(a.owner || 'Unassigned'), a.dueAt ? 'Due ' + a.dueAt : 'No due date'].join(' · '), { size: 9, color: quiet, gap: 7, ours: true }],
      ])
      else write(`- ${within(a.text)} (owner: ${within(a.owner || 'unassigned')}${a.dueAt ? `, due ${a.dueAt}` : ''})`, { size: 10, ours: true })
    }
    if (!run && record.summary) field('Summary', record.summary)
  }
  if (run) reserve(132)
  heading('Suggested controls')
  write(record.suggestedControls.map(c => c.framework + ' ' + c.code + (run ? ' · ' : ': ') + c.label).join('\n'), { size: 9.5 })
  write('The admin selects the applicable controls in the team’s compliance tool.', { size: 8.5, color: quiet })
  if (run) reserve(158)
  heading('Sign-off')
  if (record.madeBy?.kind === 'agent') field('Made by', `An agent${record.madeBy.name ? ` (${record.madeBy.name})` : ''}, for the team admin below`)
  if (record.madeBy?.kind === 'schedule') field('Made by', 'A recurring send the team admin below set up')
  field(training ? 'Generated and signed by' : 'Signed off by', `${nameOf(record.signedBy.name, record.signedBy.userId)}${record.signedBy.role ? ` (${record.signedBy.role})` : ''}, ${record.signedAt.replace('T', ' ').replace(/\.\d+Z$/, ' UTC')}`, font, true)
  field('SHA-256 of record.json', contentHash, mono)
  write(`Run shasum -a 256 record.json on the file in the evidence ZIP to verify the hash above.${training ? ' Each certificate\'s address checks it, and its signed Open Badges 3.0 credential is in the ZIP.' : ''}`, { size: 8.5, color: quiet })
  write(EVIDENCE_NOTE, { size: 8.5, color: quiet })
  if (letters.smallPrint()) write(letters.smallPrint(), { size: 8.5, color: quiet })
  await letters.end()
  if (run) pdf.getPages().forEach((sheet, i, pages) => {
    sheet.drawLine({ start: { x: margin, y: 42 }, end: { x: 612 - margin, y: 42 }, color: accent, thickness: 0.6 })
    sheet.drawText('Slatebox  /  After-action report  /  ' + contentHash.slice(0, 12), { x: margin, y: 27, font, size: 8.5, color: quiet })
    sheet.drawText(`Page ${i + 1} of ${pages.length}`, { x: 612 - margin - 68, y: 27, font, size: 8.5, color: quiet })
  })
  return Buffer.from(await pdf.save({ useObjectStreams: false }))
}

// ------------------------------------------------------------------ the service

/**
 * deps:
 *   teamPerson(userId, orgId) → { isAdmin } | null       teamName(orgId) → string
 *   adminTeams(userId) → [orgId]                          the teams the person is an admin of
 *   teamCourses(orgId) → [drive]                          members(orgId) → [{ _id }]
 *   rowsFor(drive, course) → { rows }                     userName(userId) → string
 *   certificates: { store: { byId, forCourse? }, view? }  credentialJson(credentialId) → the signed credential | null
 *   rules(orgId) → { rules } | null                       the team's course rules (assigned courses)
 *   drive(projectId) → drive | null                       roleFor(userId, projectId) → truthy while they have access
 *   closedRun(projectId, stepId, sessionId?) → session | null
 *   reports: { insert(doc), get(id), forOrg(orgId), forUser(userId), forSession?(sessionId) }
 *   schedules: { forOrg(orgId), put(doc), update(id, fields), remove(id), due(now), claim(schedule, nextAt) → boolean }
 *     claim: moves the schedule's nextAt on only if it is still schedule.nextAt (one server process sends it)
 *   evidence() → the compliance tools service (enterprise/server/evidence/service.mjs) | null
 *   audit(entry) → the activity log (for what the hourly sweep makes and sends, which no action call records)
 *   zip(entries, { at }) → Buffer, now(), newId()
 */
export function createTrainingEvidence(deps) {
  const now = () => (deps.now ? deps.now() : Date.now())
  const newId = deps.newId || (() => randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 20).padEnd(20, 'x'))
  const person = (principal) => {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') throw fail(403, 'forbidden', 'Sign in as a team admin to do this.')
  }
  const isTeamAdmin = async (userId, orgId) => Boolean(orgId && (await deps.teamPerson(userId, orgId))?.isAdmin)
  // the same for a caller: a token has its person's rights only in the team it was made in
  const isAdminHere = async (principal, orgId) => actsForTeam(principal, orgId) && isTeamAdmin(principal.userId, orgId)
  const adminTeamsOf = async (principal) => (deps.adminTeams ? await deps.adminTeams(principal.userId) : []).filter((orgId) => actsForTeam(principal, orgId))
  async function admin(principal, orgId) {
    person(principal)
    if (!ID.test(String(orgId || ''))) throw fail(404, 'not_found', 'There is no such team.')
    const p = await deps.teamPerson(principal.userId, orgId)
    if (!p) throw fail(404, 'not_found', 'There is no such team.')
    if (!actsForTeam(principal, orgId)) throw fail(403, 'forbidden', TOKEN_NOT_THIS_TEAM)
    if (!p.isAdmin) throw fail(403, 'forbidden', 'Only your team\'s owner or admins can do this.')
    return p
  }
  // The team a request is for: the one named, or the caller's only team where they are an admin (a token's: its own).
  async function teamOf(principal, orgId) {
    if (orgId) return orgId
    const mine = await adminTeamsOf(principal)
    if (mine.length === 1) return mine[0]
    if (!mine.length) throw fail(403, 'not_team_admin', 'Training evidence is for a team\'s owner or admins. ' + (principal.tokenId ? 'This token was not made in a team you are an admin of.' : 'You are not an admin of a team.'))
    throw fail(400, 'pick_team', 'You are an admin of more than one team. Say which (orgId).', { teams: mine })
  }
  async function signer(principal, role) {
    return { userId: principal.userId, name: (await deps.userName(principal.userId)) || 'A team admin', role }
  }
  // Who made it: the person, their agent (an auditor tells the two apart), or a recurring send.
  const madeByOf = (principal) => (principal.kind === 'agent'
    ? { kind: 'agent', ...(principal.tokenId && { agentId: String(principal.tokenId) }), ...(principal.tokenName && { name: words(principal.tokenName, 80) }) }
    : { kind: 'person' })
  async function securityCourses(orgId) {
    const drives = await deps.teamCourses(orgId)
    const assigned = new Set(((await deps.rules?.(orgId))?.rules || []).map((rule) => rule.projectId))
    return drives.filter((drive) => libraryOf(drive) || assigned.has(drive._id))
  }
  // The activity log, for what no action call records (the hourly sweep). Never stops the work.
  const log = async (entry) => {
    try {
      if (deps.audit) await deps.audit(entry)
    } catch {
      // the log's own writer reports its failures
    }
  }
  const madeEntry = (report, userId, source) => ({
    action: 'learn.evidence_made', actor: { kind: 'person', userId }, via: 'system', ...(report.orgId && { orgId: report.orgId }),
    target: { type: 'project', id: report.projectId }, details: { kind: report.kind, attestationId: report.reportId, hash: report.contentHash, projectId: report.projectId, source },
  })

  async function keep(kind, fields, record) {
    const { json, contentHash } = seal(record)
    const doc = { _id: `${kind === 'training' ? 'trn' : 'aar'}_${newId()}`, kind, ...fields, json, contentHash, signedBy: record.signedBy, madeBy: record.madeBy, signedAt: new Date(record.signedAt), title: kind === 'training' ? record.course.title : record.exercise.title }
    await deps.reports.insert(doc)
    return doc
  }
  const view = (doc) => {
    const record = JSON.parse(doc.json)
    return {
      reportId: doc._id, kind: doc.kind, title: doc.title, orgId: doc.orgId || null, projectId: doc.projectId, contentHash: doc.contentHash,
      signedBy: doc.signedBy?.name || '', madeBy: record.madeBy?.kind || 'person', signedAt: iso(doc.signedAt), suggestedControls: record.suggestedControls,
      summary: doc.kind === 'training'
        ? { completed: record.summary.completed, notCompleted: record.summary.notCompleted, from: record.period.from, to: record.period.to, ...(record.summary.truncated && { truncated: true }) }
        : { ...(record.exercise.rehearsal && { rehearsal:record.exercise.rehearsal }), participants: record.participants.length, credited: record.participants.filter((p) => p.credited).length, injects: record.injects.length, findings: record.findings.length, actionItems: record.actionItems.length },
    }
  }
  // Who may read a report's files, checked again on every read: the owner or admins of its team, as they are now. A
  // training report holds the team's whole roster, so it is theirs only. An after-action report's signer may read it
  // too while they still have access to its course (or always, for a course outside any team).
  async function mayRead(principal, doc) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') return false
    if (await isAdminHere(principal, doc.orgId)) return true
    if (doc.kind !== 'exercise' || doc.signedBy?.userId !== principal.userId) return false
    if (!doc.orgId) return true
    return Boolean(await deps.roleFor?.(principal.userId, doc.projectId))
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

  // Every certificate each person has for the course ({ [userId]: [...] }), or null where the store cannot list them.
  async function courseCertificates(drive) {
    if (!deps.certificates?.store?.forCourse) return null
    const out = {}
    for (const row of (await deps.certificates.store.forCourse(drive._id)) || []) {
      const userId = row.learner?.userId
      if (!userId) continue
      const seen = deps.certificates.view ? deps.certificates.view(row) : null
      ;(out[userId] ||= []).push({
        certificateId: row._id, issuedAt: iso(row.issuedAt), expiresAt: iso(row.expiresAt), revoked: Boolean(row.revokedAt),
        verifyUrl: seen?.verifyUrl || null, score: Number.isFinite(row.score?.percent) ? row.score.percent : null,
        ungraded: row.score?.max === 0, credentialRef: row.credential?.id || null,
      })
    }
    return out
  }

  /**
   * The training report: a team course over a period, generated and signed by a team admin. The same person asking
   * again for the same course and the default period within REUSE_MS gets the same report (reused: true).
   */
  async function training(principal, input = {}, { madeBy = null } = {}) {
    person(principal)
    const orgId = await teamOf(principal, input.orgId)
    await admin(principal, orgId)
    const at = now()
    const defaultPeriod = !input.from && !input.to
    const to = input.to ? new Date(input.to) : new Date(at)
    const from = input.from ? new Date(input.from) : new Date(to.getTime() - YEAR)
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
    const made = madeBy || madeByOf(principal)
    if (defaultPeriod && made.kind !== 'schedule') {
      const recent = ((await deps.reports.forOrg(orgId)) || []).find((doc) => doc.kind === 'training' && doc.projectId === drive._id && doc.defaultPeriod
        && doc.signedBy?.userId === principal.userId && (doc.madeBy?.kind || 'person') === made.kind && at - new Date(doc.signedAt).getTime() < REUSE_MS)
      if (recent) return { report: view(recent), reused: true }
    }
    const { rows } = await deps.rowsFor(drive, drive.course)
    const all = (await deps.members(orgId)) || []
    // everyone on the team, the course's owner too (often the admin who copied it in): they are in scope like anyone
    const members = []
    for (const m of all.slice(0, LIMITS.people)) members.push({ userId: m._id, name: (await deps.userName(m._id)) || 'A member' })
    const truncated = all.length > LIMITS.people || rows.length >= LIMITS.people
    const certs = await courseCertificates(drive)
    // the signed credential of each certificate that can count in the period
    const credentials = {}
    const credentialOf = async (certificateId, ref) => {
      let id = ref
      if (!id) id = (await deps.certificates.store.byId(certificateId))?.credential?.id
      const json = id && deps.credentialJson ? await deps.credentialJson(id) : null
      if (json) credentials[certificateId] = { id, json }
    }
    const fromMs = from.getTime()
    const toMs = to.getTime()
    if (certs) {
      for (const held of Object.values(certs)) {
        for (const c of held) {
          const t = new Date(c.issuedAt).getTime()
          if (!c.revoked && t >= fromMs && t <= toMs) await credentialOf(c.certificateId, c.credentialRef)
        }
      }
    } else for (const row of rows) if (row.certificateId && !row.revoked) await credentialOf(row.certificateId, null)
    const record = trainingRecord({
      team: { id: orgId, name: (await deps.teamName?.(orgId)) || '' }, drive, period: { from, to }, rows, members, certs, credentials,
      signedBy: await signer(principal, 'team admin'), madeBy: made, at, truncated, membersTotal: all.length,
    })
    const used = new Set(record.completed.map((r) => r.certificateId).filter(Boolean))
    const doc = await keep('training', {
      orgId, projectId: drive._id, ...(defaultPeriod && { defaultPeriod: true }),
      credentials: Object.entries(credentials).filter(([certificateId]) => used.has(certificateId)).map(([, c]) => ({ id: c.id, json: canonicalJson(c.json) })),
    }, record)
    return { report: view(doc) }
  }

  /**
   * The after-action report of an exercise's last closed run, signed off once by its facilitator or a team admin. Who
   * may sign is checked before anything about the course is said (someone without access hears only "no such course").
   */
  async function exercise(principal, input = {}) {
    person(principal)
    const drive = ID.test(String(input.projectId || '')) ? await deps.drive(input.projectId) : null
    if (!drive?.course) throw fail(404, 'not_found', 'There is no such course, or you cannot see it.')
    const isAdmin = await isAdminHere(principal, drive.orgId)
    if (!isAdmin && !(await deps.roleFor?.(principal.userId, drive._id))) throw fail(404, 'not_found', 'There is no such course, or you cannot see it.')
    const step = (drive.course.path || []).find((s) => s.stepId === input.stepId)
    if (!step || step.kind !== 'exercise') throw fail(400, 'not_an_exercise', 'That step is not a group exercise.')
    const session = await deps.closedRun(drive._id, step.stepId, input.sessionId || null)
    if (!session) throw fail(409, 'not_closed', 'End the exercise first: an after-action report is made from a run that has ended.')
    if (session.facilitatorId !== principal.userId && !isAdmin) throw fail(403, 'facilitator_only', 'Only the exercise\'s facilitator or a team admin signs off its after-action report.')
    const signed = await deps.reports.forSession?.(session._id)
    if (signed) throw fail(409, 'already_signed', 'This run\'s after-action report is signed off already. Send that one, or run the exercise again for a new report.', { reportId: signed._id })
    const findings = Array.isArray(input.findings) ? input.findings : []
    const actions = Array.isArray(input.actions) ? input.actions : []
    if (findings.length > LIMITS.findings || actions.length > LIMITS.actions) throw fail(400, 'invalid_request', `At most ${LIMITS.findings} findings and ${LIMITS.actions} action items.`)
    const names = {}
    for (const userId of [session.facilitatorId, ...Object.keys(session.participants || {}), ...Object.values(session.resolutions || {}).map(r => r.by)]) if (userId && !names[userId]) names[userId] = (await deps.userName(userId)) || ''
    const team = drive.orgId ? { id: drive.orgId, name: (await deps.teamName?.(drive.orgId)) || '' } : null
    const record = exerciseRecord({ team, drive, step, session, names, findings, actions, summary: input.summary || '', signedBy: await signer(principal, session.facilitatorId === principal.userId ? 'facilitator' : 'team admin'), at: now() })
    let doc
    try {
      doc = await keep('exercise', { orgId: drive.orgId || null, projectId: drive._id, stepId: step.stepId, sessionId: session._id }, record)
    } catch (error) {
      // two sign-offs at once: the store keeps one per run (a unique index on sessionId)
      if (error?.code === 11000) throw fail(409, 'already_signed', 'This run\'s after-action report was just signed off.')
      throw error
    }
    const sent = await afterExercise(doc).catch(() => [])
    return { report: view(doc), ...(sent.length && { sent }) }
  }

  /** The reports a person may read: those of every team they are an admin of, and the after-action reports they signed. */
  async function list(principal, input = {}) {
    person(principal)
    let docs
    if (input.orgId) {
      await admin(principal, input.orgId)
      docs = await deps.reports.forOrg(input.orgId)
    } else {
      docs = [...((await deps.reports.forUser(principal.userId)) || [])]
      for (const orgId of await adminTeamsOf(principal)) docs.push(...((await deps.reports.forOrg(orgId)) || []))
    }
    const out = []
    const seen = new Set()
    for (const doc of docs || []) {
      if (seen.has(doc._id)) continue
      seen.add(doc._id)
      if ((!input.kind || doc.kind === input.kind) && (await mayRead(principal, doc))) out.push(view(doc))
    }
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
      : (record.exercise.rehearsal && !record.exercise.rehearsal.completed ? 'Incomplete rehearsal. ' : '') + `After-action report for "${record.exercise.title}" on ${day(record.startedAt)}: ${record.participants.length} took part, ${record.findings.length} findings, ${record.actionItems.length} action items. Signed off by ${record.signedBy.name}. SHA-256 ${doc.contentHash}.`
    if (wanted === 'application/pdf') return { fileName: `${base}.pdf`, mimeType: wanted, bytes: pdf, description, effectiveAt: iso(doc.signedAt) }
    const entries = [{ name: 'report.pdf', data: pdf }, { name: 'record.json', data: doc.json }]
    for (const [name, text] of Object.entries(recordCsvFiles(record))) entries.push({ name, data: text })
    for (const c of doc.credentials || []) entries.push({ name: `credentials/${String(c.id).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)}.json`, data: c.json })
    return { fileName: `${base}.zip`, mimeType: wanted, bytes: deps.zip(entries, { at: new Date(doc.signedAt) }), description, effectiveAt: iso(doc.signedAt) }
  }

  /**
   * The suggested controls for a report (reportId) or a kind of report (kind: before one is made), and the places in
   * a connected tool that name them (where it lists them).
   */
  async function controls(principal, input = {}) {
    person(principal)
    let kind = input.kind
    let doc = null
    if (input.reportId) {
      doc = await readable(principal, input.reportId)
      kind = doc.kind
    } else if (!['training', 'exercise'].includes(kind)) throw fail(400, 'invalid_request', 'Name a report (reportId) or a kind (training or exercise).')
    const out = { ...(doc && { reportId: doc._id }), kind, suggestedControls: controlsFor(kind).map((c) => ({ ...c })), targets: [], list: false }
    if (input.destination && deps.evidence?.()) {
      const found = await deps.evidence().targets(principal, { destination: input.destination })
      out.list = Boolean(found?.list)
      out.targets = suggestTargets(kind, found?.targets || [])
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
    return { ...out, reportId: doc._id, kind: doc.kind, orgId: doc.orgId || null, projectId: doc.projectId, contentHash: doc.contentHash, ...(suggested && { suggested }) }
  }

  // ---- recurring sends: on the team-learning hourly sweep (meteor.js)

  async function getSchedules(principal, input = {}) {
    const orgId = await teamOf(principal, input.orgId)
    await admin(principal, orgId)
    return { orgId, schedules: ((await deps.schedules.forOrg(orgId)) || []).map(scheduleView) }
  }
  const scheduleView = (s) => ({
    scheduleId: s._id, kind: s.kind, projectId: s.projectId, stepId: s.stepId || null, destination: s.destination, target: s.target, format: s.format || 'pdf',
    every: s.kind === 'training' ? 'year' : 'exercise', nextAt: iso(s.nextAt), lastSentAt: iso(s.lastSentAt), lastPeriodTo: iso(s.lastPeriodTo),
    lastError: s.lastError ? { code: s.lastError.code, message: s.lastError.message, at: iso(s.lastError.at) } : null, stopped: Boolean(s.disabled), by: s.by,
  })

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
    const at = now()
    let firstAt = new Date(at)
    if (input.kind === 'training' && input.firstAt !== undefined) {
      firstAt = new Date(input.firstAt)
      if (Number.isNaN(firstAt.getTime()) || firstAt.getTime() > at + YEAR) throw fail(400, 'invalid_request', 'firstAt is a date and time within the next year.')
      if (firstAt.getTime() < at) firstAt = new Date(at)
    }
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
    const doc = {
      _id: `evs_${newId()}`, orgId, kind: input.kind, projectId: drive._id, ...(input.kind === 'exercise' && { stepId: input.stepId }), destination: tool.id, target,
      format: input.format === 'zip' ? 'zip' : 'pdf', by: principal.userId, createdAt: new Date(at),
      ...(input.kind === 'training' && { nextAt: firstAt }),
    }
    await deps.schedules.put(doc)
    return { orgId, schedule: scheduleView(doc), schedules: ((await deps.schedules.forOrg(orgId)) || []).map(scheduleView) }
  }

  // A recurring send whose admin is an admin no more stops for good (stopped: true, with why), until an admin sets a
  // new one.
  async function stop(s, error) {
    await deps.schedules.update(s._id, { disabled: true, lastError: { code: error.code, message: String(error.message).slice(0, 200), at: new Date(now()) } })
    return { scheduleId: s._id, sent: false, code: error.code, stopped: true }
  }
  const noLongerAdmin = () => fail(403, 'forbidden', 'The admin who set this up is no longer an admin of the team, so it stopped.')

  // Each send is made as the admin who set it up (their own connection to the tool), and only while they still are one.
  async function sendFor(s, report) {
    const as = { kind: 'person', userId: s.by }
    try {
      if (!(await isTeamAdmin(s.by, s.orgId))) return await stop(s, noLongerAdmin())
      const out = await deps.evidence().send(as, { destination: s.destination, attestationId: report.reportId, target: s.target, format: s.format || 'pdf' })
      await deps.schedules.update(s._id, { lastSentAt: new Date(now()), lastReportId: report.reportId, lastError: null })
      await log({
        action: 'export.training_evidence', actor: { kind: 'person', userId: s.by }, via: 'system', orgId: s.orgId,
        target: { type: 'integration', name: out?.destinationName || s.destination },
        details: { kind: report.kind, provider: out?.destinationName || s.destination, format: String(out?.format || s.format || 'pdf').toUpperCase(), attestationId: report.reportId, hash: report.contentHash, projectId: report.projectId, evidenceTarget: String(out?.target || s.target || '').slice(0, 120), source: 'schedule' },
      })
      return { scheduleId: s._id, sent: true, destination: out?.destinationName || s.destination }
    } catch (error) {
      await deps.schedules.update(s._id, { lastError: { code: error?.code || 'failed', message: String(error?.message || 'The send failed.').slice(0, 200), at: new Date(now()) } })
      return { scheduleId: s._id, sent: false, code: error?.code || 'failed' }
    }
  }

  async function afterExercise(doc) {
    if (!doc.orgId || !deps.evidence?.()) return []
    const out = []
    for (const s of (await deps.schedules.forOrg(doc.orgId)) || []) {
      if (s.kind === 'exercise' && !s.disabled && s.projectId === doc.projectId && s.stepId === doc.stepId) out.push(await sendFor(s, view(doc)))
    }
    return out
  }

  /**
   * Training sends that are due: a fresh report for the period since the last one (the first: the year before), sent;
   * the next one a year on. Periods follow on from each other, so no day falls between two reports. Each schedule is
   * claimed first (its nextAt moved on only if no other server process did), so it goes out once.
   */
  async function sweep() {
    const out = []
    if (!deps.evidence?.()) return out
    for (const s of (await deps.schedules.due(new Date(now()))) || []) {
      if (s.kind !== 'training' || s.disabled) continue
      let next = new Date(new Date(s.nextAt).getTime() + YEAR)
      if (next.getTime() <= now()) next = new Date(now() + YEAR)
      if (!(await deps.schedules.claim(s, next))) continue
      const claimed = { ...s, nextAt: next }
      if (!(await isTeamAdmin(s.by, s.orgId))) {
        out.push(await stop(claimed, noLongerAdmin()))
        continue
      }
      const to = new Date(now())
      let from = s.lastPeriodTo ? new Date(s.lastPeriodTo) : new Date(to.getTime() - YEAR)
      if (to - from > LIMITS.periodDays * DAY) from = new Date(to.getTime() - LIMITS.periodDays * DAY)
      try {
        const made = await training({ kind: 'person', userId: s.by }, { orgId: s.orgId, projectId: s.projectId, from, to }, { madeBy: { kind: 'schedule', scheduleId: s._id } })
        await deps.schedules.update(s._id, { lastPeriodTo: to })
        await log(madeEntry(made.report, s.by, 'schedule'))
        out.push(await sendFor({ ...claimed, lastPeriodTo: to }, made.report))
      } catch (error) {
        await deps.schedules.update(s._id, { lastError: { code: error?.code || 'failed', message: String(error?.message || '').slice(0, 200), at: new Date(now()) } })
        out.push({ scheduleId: s._id, sent: false, code: error?.code || 'failed' })
      }
    }
    return out
  }

  /**
   * learn.evidence.file: the report's PDF or ZIP, base64. An agent gets the PDF only: the ZIP's CSV files and signed
   * credentials (each with the learner's salted email hash) stay with people.
   */
  async function file(principal, input = {}) {
    const doc = await readable(principal, input.reportId)
    if (input.format === 'zip' && principal.kind === 'agent') throw fail(403, 'person_only', 'The evidence ZIP is for people: download it in Team settings, or ask for the PDF.')
    const bundle = await evidenceFor(principal, doc._id, { accept: [input.format === 'zip' ? 'application/zip' : 'application/pdf'] })
    return { fileName: bundle.fileName, mimeType: bundle.mimeType, base64: Buffer.from(bundle.bytes).toString('base64'), contentHash: doc.contentHash }
  }

  /** What is kept of a team or an account once it is deleted (removal hooks, meteor.js). */
  async function teamRemoved(orgId) {
    if (deps.reports.removeFor) await deps.reports.removeFor({ orgId })
    if (deps.schedules.removeFor) await deps.schedules.removeFor({ orgId })
  }
  async function accountRemoved(userId) {
    // their recurring sends (they would stop anyway) and the after-action reports they signed outside any team
    if (deps.schedules.removeFor) await deps.schedules.removeFor({ by: userId })
    if (deps.reports.removeFor) await deps.reports.removeFor({ orgId: null, 'signedBy.userId': userId })
  }

  return { training, exercise, list, evidenceFor, controls, send, file, getSchedules, setSchedule, sweep, teamRemoved, accountRemoved }
}
