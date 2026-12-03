// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The team learning report screen's data (Team settings › Data › Team learning report, enterprise/client/
// TeamLearningReport.jsx), from learn.teamReport: the rows a course filter shows, and the whole report as a CSV file.
// Pure: no Meteor, no React.
import { STATUS_WORDS } from '/imports/api/common/learn/report.mjs'

export const REPORT_WORDS = Object.freeze({
  title: 'Team learning report',
  intro: 'Every course of the team: who is assigned, who started and finished, and their scores.',
  allCourses: 'All courses',
  course: 'Course',
  csv: 'Download CSV',
  loading: 'Reading the report…',
  none: 'No courses yet. Make a project a course from its Course tab, then assign it.',
  nobody: 'Nobody has this course yet. Assign it from the course\'s Course tab.',
  failed: 'The report could not be read. Try again.',
  retry: 'Try again',
  columns: Object.freeze({ assigned: 'Assigned', started: 'Started', finished: 'Finished', certified: 'Certified', overdue: 'Overdue', score: 'Average score' }),
  people: Object.freeze({ name: 'Name', course: 'Course', status: 'Status', progress: 'Progress', score: 'Score', due: 'Due' }),
})

const day = (iso) => (iso ? String(iso).slice(0, 10) : '')
export const percentText = (value) => (Number.isFinite(value) ? `${value}%` : '')

/** The course table's rows: one per course, with its counts. */
export function courseRows(report) {
  return (report?.courses || []).map((course) => ({
    projectId: course.projectId,
    title: course.title,
    assigned: course.assigned ?? 0,
    started: course.started ?? 0,
    finished: (course.complete ?? 0) + (course.certified ?? 0) + (course.lapsed ?? 0),
    certified: course.certified ?? 0,
    overdue: course.overdue ?? 0,
    averageScore: course.averageScore ?? null,
  }))
}

/** The people table's rows for a course filter ('' for every course): one per person and course. */
export function peopleRows(report, projectId = '') {
  const rows = []
  for (const person of report?.people || []) {
    for (const course of person.courses || []) {
      if (projectId && course.projectId !== projectId) continue
      rows.push({
        key: `${person.userId}:${course.projectId}`,
        name: person.name,
        course: course.title,
        projectId: course.projectId,
        assigned: Boolean(course.assigned),
        status: course.status,
        statusText: STATUS_WORDS[course.status] || course.status,
        percent: course.percent ?? 0,
        score: course.score ?? null,
        dueAt: course.dueAt ?? null,
        overdue: Boolean(course.overdue),
        startedAt: course.startedAt ?? null,
        completedAt: course.completedAt ?? null,
        certificateUrl: course.certificateUrl ?? null,
        expiresAt: course.expiresAt ?? null,
        checks: course.checks || [],
      })
    }
  }
  return rows
}

// A cell a spreadsheet would run as a formula (=, +, -, @, a tab or a return first) is written as text.
function cell(value) {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** The whole report as CSV: one row per person and course (every course, whatever the screen's filter). */
export function teamReportCsv(report) {
  const head = ['Name', 'Course', 'Assigned', 'Status', 'Progress', 'Score', 'Knowledge checks', 'Due', 'Overdue', 'Started', 'Finished', 'Certificate', 'Lapses']
  const lines = [head.map(cell).join(',')]
  for (const row of peopleRows(report)) {
    const checks = row.checks.filter((check) => check.max).map((check) => `${check.title || 'Check'}: ${check.score} of ${check.max}`).join('; ')
    lines.push([
      row.name, row.course, row.assigned ? 'Yes' : 'No', row.statusText, percentText(row.percent), percentText(row.score), checks,
      day(row.dueAt), row.overdue ? 'Yes' : '', day(row.startedAt), day(row.completedAt), row.certificateUrl || '', day(row.expiresAt),
    ].map(cell).join(','))
  }
  return lines.join('\r\n') + '\r\n'
}

/** The CSV's file name. */
export const teamReportFileName = (at = new Date()) => `team-learning-report-${new Date(at).toISOString().slice(0, 10)}.csv`
