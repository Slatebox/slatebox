// A course's learners as every surface shows them (Slatebox Learn U4): the words for each learner's status, and the
// Learners table as a CSV file. Pure: no Meteor, no database.

export const LEARNER_STATUSES = Object.freeze(['invited', 'not_started', 'in_progress', 'complete', 'certified', 'lapsed'])
export const STATUS_WORDS = Object.freeze({
  invited: 'Invited',
  not_started: 'Not started',
  in_progress: 'In progress',
  complete: 'Finished',
  certified: 'Certified',
  lapsed: 'Certificate lapsed',
})

/** A learner's status from what the server knows: started, complete, their newest certificate (lapsed or not). */
export function learnerStatus({ started = false, complete = false, certificate = null } = {}) {
  if (certificate) return certificate.expired ? 'lapsed' : 'certified'
  if (complete) return 'complete'
  return started ? 'in_progress' : 'not_started'
}

// A cell a spreadsheet would run as a formula (=, +, -, @, a tab or a return first) is written as text. Also the
// training evidence CSV files' cell (enterprise/server/learn/evidence.mjs).
export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
const cell = csvCell
const day = (iso) => (iso ? String(iso).slice(0, 10) : '')

/** The Learners table as CSV: one row per learner, then one per address invited; a column per knowledge check. */
export function reportCsv(report) {
  const checks = report?.checks || []
  const head = ['Name', 'Status', 'Assigned', 'Due', 'Overdue', 'Steps done', 'Steps', 'Percent', 'Started', 'Finished',
    ...checks.map((c) => `Best: ${c.title || c.stepId}`), 'Certificate', 'Issued', 'Lapses']
  const lines = [head.map(cell).join(',')]
  for (const row of report?.learners || []) {
    const byStep = new Map((row.checks || []).map((c) => [c.stepId, c]))
    lines.push([
      row.name, STATUS_WORDS[row.status] || row.status, row.assigned ? (row.viaTeam ? 'Team' : 'Yes') : 'No', day(row.dueAt), row.overdue ? 'Yes' : '',
      row.done, row.required, row.percent, day(row.startedAt), day(row.completedAt),
      ...checks.map((c) => { const best = byStep.get(c.stepId); return best?.max ? `${best.score} of ${best.max}` : '' }),
      row.certificateUrl || '', day(row.issuedAt), day(row.expiresAt),
    ].map(cell).join(','))
  }
  for (const row of report?.invited || []) {
    lines.push([row.email, STATUS_WORDS.invited, 'Yes', day(row.dueAt), '', '', '', '', '', '', ...checks.map(() => ''), '', '', ''].map(cell).join(','))
  }
  return lines.join('\r\n') + '\r\n'
}

/** The file name of a course's Learners CSV. */
export const reportFileName = (title, at = new Date()) =>
  `${String(title || 'course').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'course'}-learners-${new Date(at).toISOString().slice(0, 10)}.csv`
