// What the course page and the review queue show of a public course's moderation (public courses u06): the report
// reasons in words, what a report's answer says, and a course row's chips and buttons in Library review. Pure, so the
// tests read it without a browser (scripts/learn-course-moderation-ui.test.mjs).
import { CHECKING_WORDS, REPORT_NOTE_MAX, REPORT_REASONS, REPORT_REASON_WORDS } from '../../../../api/common/learn/public-course-model.mjs'
import { topicTitle } from '../../../../api/common/learn/course-topics.mjs'

export { CHECKING_WORDS, REPORT_NOTE_MAX }

/** The reasons a person picks from, in words, in this order. */
export const REPORT_CHOICES = Object.freeze(REPORT_REASONS.map((id) => Object.freeze({ id, label: REPORT_REASON_WORDS[id] })))

/** Whether the page offers Report: a person's public course, read by someone other than its author or an administrator. */
export const canReport = (item) => Boolean(item && item.kind === 'course' && item.origin === 'user' && !item.status)

/** What the dialog says once a report is in. */
export function reportResultWords(out) {
  if (out?.checking) return `Thanks. ${CHECKING_WORDS} It is hidden until an administrator looks at it.`
  if (out?.already) return 'Thanks. You already reported this course; an administrator will look at it.'
  return 'Thanks. An administrator will look at it.'
}

/** The note's counter: "120 of 500". */
export const noteCount = (note) => `${String(note || '').length} of ${REPORT_NOTE_MAX}`

/** A course row's chips in Library review: [{ label, color }]. */
export function queueCourseChips(item) {
  // a presentation or infographic published at once carries the same fields as its listing
  const course = item?.course || item?.listing || {}
  const moderation = item?.moderation || {}
  const chips = []
  if (course.topic) chips.push({ label: topicTitle(course.topic) || course.topic, color: 'default' })
  if (moderation.hidden) chips.push({ label: 'Hidden while checked', color: 'warning' })
  if (moderation.openReports > 0) chips.push({ label: moderation.openReports === 1 ? '1 open report' : `${moderation.openReports} open reports`, color: 'error' })
  if (moderation.sourcesFailed > 0) chips.push({ label: moderation.sourcesFailed === 1 ? '1 source to check' : `${moderation.sourcesFailed} sources to check`, color: 'warning' })
  if (moderation.catalogRequest) chips.push({ label: 'Asked for the catalog', color: 'info' })
  else if (course.visibility === 'unlisted') chips.push({ label: 'Link only', color: 'default' })
  if (course.staffPick) chips.push({ label: 'Staff pick', color: 'success' })
  else if (course.indexable) chips.push({ label: moderation.indexedBy === 'rule' ? 'Indexed by the rule' : 'Indexed', color: 'success' })
  if (course.rating?.count > 0) chips.push({ label: `Rated ${course.rating.average} by ${course.rating.count}`, color: 'default' })
  return chips
}

/**
 * The buttons a course row offers (courses.feature actions): every one works for that course as it stands, so
 * none is shown that the server would refuse. [{ action, label, color? }]
 */
export function queueCourseActions(item) {
  const course = item?.course || item?.listing || {}
  const hidden = Boolean(item?.moderation?.hidden || item?.status === 'hidden')
  if (hidden) return [{ action: 'restore', label: 'Restore' }]
  const out = []
  // asked for the catalog while under the quality bar: list it, or keep it link only (its author still shares it)
  if (item?.moderation?.catalogRequest || course.catalog === 'in_review' || course.catalog?.state === 'in_review') out.push({ action: 'list', label: 'List in the catalog' }, { action: 'keep_link_only', label: 'Keep link only' })
  const listed = course.visibility !== 'unlisted'
  if (listed && !course.indexable) out.push({ action: 'index', label: 'Index' })
  if (listed && !course.staffPick) out.push({ action: 'staff_pick', label: 'Staff pick' })
  if (course.indexable || course.staffPick) out.push({ action: 'unindex', label: 'Stop indexing' })
  if (item?.moderation?.openReports > 0 || item?.reviewStatus === 'reported') out.push({ action: 'restore', label: 'Mark as checked' })
  out.push({ action: 'hide', label: 'Hide', color: 'error' })
  return out
}

/** What the queue says after a decision. */
export const FEATURE_DONE = Object.freeze({
  index: 'Indexed: search engines and agents can find it.',
  staff_pick: 'Staff pick: indexed and shown under Staff picks.',
  unindex: 'No longer indexed.',
  hide: 'Hidden. Its page says it is being checked.',
  restore: 'Back in the catalog. Its open reports are closed.',
  list: 'Listed in the public catalog. Its author is told.',
  keep_link_only: 'Kept link only. Its author can still share it and is told.',
})
